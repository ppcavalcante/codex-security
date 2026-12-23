import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { Inventory, MapDefinition } from "../src/semantic-maps/types.ts";
import { importSource } from "./import-module.ts";
const { normalizePoints } = await importSource(
  "src/semantic-maps/normalize.ts",
  {
    define: {
      __filename: JSON.stringify(import.meta.filename),
      __dirname: JSON.stringify(import.meta.dirname),
    },
  },
);
const { queryInventory } = await importSource("src/semantic-maps/query.ts");
const map = {
  id: "synthetic",
  language: "go",
  rules: [],
  coverage: { symbols: 2, mapped: 2, excluded: 0, unreviewed: 0 },
  labels: {
    "poi-source": { role: "source", facet: "env", api: "example.input" },
    "poi-sink": { role: "sink", facet: "filesystem", api: "example.output" },
  },
} as MapDefinition;
function position(text: string, offset: number) {
  const lines = text.slice(0, offset).split("\n");
  return { line: lines.length, col: Buffer.byteLength(lines.at(-1)!) + 1 };
}
function inventory(
  file: string,
  text: string,
  declarations: { name: string; code: string }[],
) {
  const matches = declarations.flatMap(({ name, code }) => {
    const offset = text.indexOf(code);
    assert.ok(offset >= 0);
    const context = {
      name,
      kind: "function",
      start: position(text, offset),
      end: position(text, offset + code.length),
    };
    return ["input", "output"].map((operation, index) => {
      const at = text.indexOf(operation + "()", offset);
      assert.ok(at >= offset && at < offset + code.length);
      return {
        check_id: index === 0 ? "poi-source" : "poi-sink",
        path: file,
        start: position(text, at),
        end: position(text, at + operation.length + 2),
        extra: { lines: operation + "()", enclosing_context: [context] },
      };
    });
  });
  const normalized = normalizePoints(
    matches,
    [map],
    "/snapshot",
    new Map([[file, Buffer.from(text)]]),
  );
  return {
    normalized,
    matches,
    inventory: {
      schemaVersion: 1,
      id: "synthetic",
      snapshot: "captured",
      points: normalized.points,
      functionSources: normalized.functionSources,
    } as Inventory,
  };
}
for (const [file, code] of [
  ["main.go", "func Handle() {\r\n input(); output(); /* é */\r\n}"],
  ["main.py", 'def handle():\n    value = "é"\n    input(); output()'],
  ["Main.java", "void handle() { input(); output(); /* é */ }"],
  ["main.php", "function handle() { input(); output(); /* é */ }"],
])
  test(`captured native function source is exact, deduplicated and queryable for ${file}`, () => {
    const text = "// captured prefix\n" + code + "\n// outside function\n";
    const saved = inventory(file, text, [{ name: "handle", code }]);
    assert.equal(saved.normalized.functionSources.length, 1);
    const source = saved.normalized.functionSources[0];
    assert.equal(source.code, code);
    assert.equal(
      source.fileSha256,
      createHash("sha256").update(text).digest("hex"),
    );
    assert.equal(
      source.startColumn,
      saved.normalized.points[0].where.functionColumn,
    );
    const query = {
      kind: "source-sink" as const,
      path: file,
      function: "handle",
    };
    assert.deepEqual(
      queryInventory(saved.inventory, query).results[0].source,
      source,
    );
    assert.equal(
      queryInventory(saved.inventory, { kind: "source-sink" }).results[0]
        .source,
      undefined,
    );
    assert.equal(
      queryInventory(saved.inventory, { ...query, view: "navigation" })
        .results[0].source,
      undefined,
    );
    assert.equal(saved.normalized.limitations.length, 0);
  });
test("same-line overloaded methods and nested closures retain separate source identities", () => {
  const first = "void handle() { input(); output(); }",
    second = "void handle(int n) { input(); output(); }";
  const saved = inventory("Main.java", `class Example { ${first} ${second} }`, [
    { name: "handle", code: first },
    { name: "handle", code: second },
  ]);
  const rows = queryInventory(saved.inventory, {
    kind: "source-sink",
    path: "Main.java",
    function: "handle",
  }).results;
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].functionColumn, rows[1].functionColumn);
  assert.deepEqual(
    rows.map((row: any) => row.source.code),
    [first, second],
  );
  const declarations = queryInventory(saved.inventory, {
    kind: "resolutions",
    path: "Main.java",
    function: "handle",
    includeControls: true,
  });
  assert.equal(declarations.total, 0);
  assert.deepEqual(
    declarations.functionContexts.map((context: any) => context.source.code),
    [first, second],
  );
  assert.notEqual(
    declarations.functionContexts[0].reference.functionColumn,
    declarations.functionContexts[1].reference.functionColumn,
  );
  const inner = "func() { input(); output(); }";
  const nested = inventory(
    "main.go",
    `package example\nfunc Outer() { callback := ${inner}; _ = callback }`,
    [{ name: "<anonymous>", code: inner }],
  );
  assert.equal(nested.normalized.functionSources[0].code, inner);
});
test("missing or inconsistent native end spans preserve points and expose a coverage limitation", () => {
  const initial = inventory("main.py", "def handle(): input(); output()", [
    { name: "handle", code: "def handle(): input(); output()" },
  ]);
  for (const end of [undefined, { line: 100, col: 1 }, { line: 1, col: 1 }]) {
    const matches = initial.matches.map((match) => ({
      ...match,
      extra: {
        ...match.extra,
        enclosing_context: match.extra.enclosing_context.map((context) => ({
          ...context,
          end,
        })),
      },
    }));
    const result = normalizePoints(
      matches,
      [map],
      "/snapshot",
      new Map([["main.py", Buffer.from("def handle(): input(); output()")]]),
    );
    assert.deepEqual(result.points, initial.normalized.points);
    assert.equal(result.functionSources.length, 0);
    assert.equal(result.limitations.length, 1);
  }
});
test("class and module contexts do not masquerade as captured functions; old inventories stay readable", () => {
  const saved = inventory("Main.java", "void handle() { input(); output(); }", [
    { name: "handle", code: "void handle() { input(); output(); }" },
  ]);
  const result = normalizePoints(
    saved.matches.map((match) => ({
      ...match,
      extra: {
        ...match.extra,
        enclosing_context: match.extra.enclosing_context.map((context) => ({
          ...context,
          kind: "class",
        })),
      },
    })),
    [map],
    "/snapshot",
    new Map([
      ["Main.java", Buffer.from("void handle() { input(); output(); }")],
    ]),
  );
  assert.equal(result.functionSources.length, 0);
  const old = {
    ...saved.inventory,
    points: saved.inventory.points.map((point) => ({
      ...point,
      where: { ...point.where, functionColumn: null },
    })),
    functionSources: undefined,
  };
  assert.equal(
    queryInventory(old, {
      kind: "source-sink",
      path: "Main.java",
      function: "handle",
    }).results.length,
    1,
  );
  assert.equal(
    queryInventory(old, {
      kind: "source-sink",
      path: "Main.java",
      function: "handle",
    }).results[0].source,
    undefined,
  );
});
