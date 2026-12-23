import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { importSource } from "./import-module.ts";
import type { EngineMatch } from "../src/semantic-maps/normalize.ts";
import type { Inventory } from "../src/semantic-maps/types.ts";

const { resolveCallSites } = await importSource(
  "src/semantic-maps/call-syntax.ts",
);
const { normalizePoints } = await importSource(
  "src/semantic-maps/normalize.ts",
  {
    define: {
      __filename: JSON.stringify(import.meta.filename),
      __dirname: JSON.stringify(import.meta.dirname),
    },
  },
);
const { resolveApiSources } = await importSource(
  "src/semantic-maps/resolution-source.ts",
);
const { queryInventory } = await importSource("src/semantic-maps/query.ts");

const fixtures = [
  {
    language: "go",
    file: "sample.go",
    text: "package sample\n// é\nfunc review(first string, second string) { transfer(first, rotate(first, second)); zero() }\n",
  },
  {
    language: "javascript",
    file: "sample.ts",
    text: "// é\nfunction review(first: string, second: string) { transfer(first, rotate(first, second)); zero(); }\n",
  },
  {
    language: "python",
    file: "sample.py",
    text: "# é\ndef review(first, second):\n    transfer(first, rotate(first, second))\n    zero()\n",
  },
  {
    language: "java",
    file: "Sample.java",
    text: "// é\nclass Sample { void review(String first, String second) { transfer(first, rotate(first, second)); zero(); } }\n",
  },
  {
    language: "php",
    file: "sample.php",
    text: "<?php // é\nfunction review($first, $second) { transfer($first, rotate($first, $second)); zero(); }\n",
  },
];
function position(text: string, offset: number) {
  const bytes = Buffer.from(text);
  const prefix = bytes.subarray(0, offset);
  return {
    line: prefix.toString().split("\n").length,
    col: offset - prefix.lastIndexOf(10),
  };
}
function matchesFor(fixture: (typeof fixtures)[number], argumentText?: string) {
  const { text, language, file } = fixture,
    bytes = Buffer.from(text);
  const start = bytes.indexOf("transfer("),
    empty = bytes.indexOf("zero()");
  const args =
    argumentText ??
    (language === "php"
      ? "$first, rotate($first, $second)"
      : "first, rotate(first, second)");
  const bodyStart = bytes.indexOf(
    language === "java"
      ? "void review"
      : language === "go"
        ? "func review"
        : language === "python"
          ? "def review"
          : "function review",
  );
  const bodyEnd =
    language === "python"
      ? bytes.length - 1
      : bytes.lastIndexOf(125) + (language === "java" ? -1 : 1);
  const enclosing_context = [
    {
      kind: "function",
      name: "review",
      start: position(text, bodyStart),
      end: position(text, bodyEnd),
    },
  ];
  return [
    {
      check_id: `codex-security-call-syntax-${language}-invocation`,
      path: file,
      start: position(text, start),
      end: position(text, start + 9 + Buffer.byteLength(args) + 1),
      extra: {
        enclosing_context,
        metavars: {
          $CALL: {
            start: position(text, start),
            end: position(text, start + 8),
            abstract_content: "not the original source",
          },
          "$...ARGS": {
            start: position(text, start + 9),
            end: position(text, start + 9 + Buffer.byteLength(args)),
            abstract_content: "normalized; commas lost",
          },
        },
      },
    },
    {
      check_id: `codex-security-call-syntax-${language}-invocation`,
      path: file,
      start: position(text, empty),
      end: position(text, empty + 6),
      extra: {
        enclosing_context,
        metavars: {
          $CALL: {
            start: position(text, empty),
            end: position(text, empty + 4),
          },
          "$...ARGS": {
            start: position(text, empty),
            end: position(text, empty),
          },
        },
      },
    },
  ] as EngineMatch[];
}
for (const fixture of fixtures) {
  test(`${fixture.language} argument spans preserve multiline CRLF, commas and UTF-8 byte columns`, () => {
    const original =
      fixture.language === "php"
        ? "$first, rotate($first, $second)"
        : "first, rotate(first, second)";
    const args = `"é,first",\n ${fixture.language === "php" ? "$second" : "second"}`;
    const text = fixture.text
      .replace(original, args)
      .replace(
        "transfer(",
        fixture.language === "python" ? '"é"; transfer(' : "/* é */ transfer(",
      )
      .replaceAll("\n", "\r\n");
    const changed = { ...fixture, text },
      matches = matchesFor(changed, args.replaceAll("\n", "\r\n"));
    const sources = new Map([[fixture.file, Buffer.from(text)]]);
    const [site] = resolveCallSites(matches, "/captured", sources, []);
    assert.equal(site.callee.code, "transfer");
    assert.equal(site.argumentCapture.span.code, args.replaceAll("\n", "\r\n"));
    assert.equal(
      site.source.code,
      `transfer(${args})`.replaceAll("\n", "\r\n"),
    );
    assert.equal(
      site.source.fileSha256,
      createHash("sha256").update(text).digest("hex"),
    );
  });
  test(`${fixture.language} call captures retain original bytes, empty state and caller source without inventing API POIs`, () => {
    const sources = new Map([[fixture.file, Buffer.from(fixture.text)]]),
      matches = matchesFor(fixture);
    const normalized = normalizePoints(
      [],
      [],
      "/captured",
      sources,
      undefined,
      [],
      [],
      matches,
    );
    assert.equal(normalized.points.length, 0);
    assert.equal(normalized.functionSources.length, 1);
    const calls = resolveCallSites(
      [...matches, matches[0]],
      "/captured",
      sources,
      normalized.functionSources,
    );
    assert.equal(calls.length, 2);
    assert.equal(calls[0].callee.code, "transfer");
    assert.equal(calls[0].argumentCapture.state, "captured");
    assert.equal(
      calls[0].argumentCapture.span.code,
      fixture.language === "php"
        ? "$first, rotate($first, $second)"
        : "first, rotate(first, second)",
    );
    assert.equal(
      calls[0].source.fileSha256,
      createHash("sha256").update(fixture.text).digest("hex"),
    );
    assert.equal(calls[0].functionCandidates[0].function, "review");
    assert.deepEqual(calls[1].argumentCapture, { state: "empty" });
    assert.equal(calls[1].source.code, "zero()");
    assert.equal(calls[0].calleeDeclaration, undefined);
    assert.equal(calls[0].parameterBindings, undefined);
  });
  test(`${fixture.language} selected API review retains local call syntax independently of API filters and default output`, () => {
    const sources = new Map([[fixture.file, Buffer.from(fixture.text)]]),
      matches = matchesFor(fixture);
    const normalized = normalizePoints(
      [],
      [],
      "/captured",
      sources,
      undefined,
      [],
      [],
      matches,
    );
    const calls = resolveCallSites(
      matches,
      "/captured",
      sources,
      normalized.functionSources,
    );
    const rows = resolveApiSources(
      [
        {
          api: "example.write",
          form: "call",
          file: fixture.file,
          line: calls[0].source.startLine,
        },
      ],
      [],
      sources,
      normalized.functionSources,
      fixture.language,
    );
    const key = fixture.language + "Resolutions";
    const inventory = {
      id: "source",
      snapshot: "snapshot",
      points: [],
      functionSources: normalized.functionSources,
      callSites: calls,
      [key]: rows.map((row: any) => ({
        ...row,
        ...(fixture.language === "python"
          ? {}
          : { language: fixture.language }),
      })),
    } as unknown as Inventory;
    const query = {
      kind: "resolutions" as const,
      path: fixture.file,
      function: "review",
      api: "example.write",
    };
    const basic = queryInventory(inventory, query),
      selected = queryInventory(inventory, { ...query, includeControls: true });
    assert.deepEqual(selected.results, basic.results);
    assert.equal(basic.callSiteAvailability, undefined);
    assert.equal(selected.callSiteAvailability, true);
    assert.deepEqual(selected.resolutionFunctionContexts[0].callSites, calls);
    assert.deepEqual(
      selected.resolutionFunctionContexts[0].callSites.map(
        (row: any) => row.callee.code,
      ),
      ["transfer", "zero"],
    );
    const nav = queryInventory(inventory, {
      ...query,
      includeControls: true,
      view: "navigation",
    });
    assert.equal(nav.callSiteAvailability, undefined);
    assert.equal(nav.resolutionFunctionContexts, undefined);
    const broad = queryInventory(inventory, {
      kind: "resolutions",
      includeControls: true,
    });
    assert.equal(broad.callSiteAvailability, undefined);
    assert.equal(broad.resolutionFunctionContexts, undefined);
    const historical = queryInventory(
      { ...inventory, callSites: undefined },
      { ...query, includeControls: true },
    );
    assert.equal(historical.callSiteAvailability, false);
    assert.equal(historical.resolutionFunctionContexts[0].callSites, undefined);
    const persisted = JSON.parse(JSON.stringify(inventory));
    sources.set(fixture.file, Buffer.from("changed live source"));
    assert.deepEqual(
      queryInventory(persisted, { ...query, includeControls: true })
        .resolutionFunctionContexts[0].callSites,
      calls,
    );
  });
}

test("missing/out-of-expression metavariable spans stay unavailable; source outside capture is rejected", () => {
  const fixture = fixtures[0],
    matches = matchesFor(fixture),
    sources = new Map([[fixture.file, Buffer.from(fixture.text)]]);
  const match = structuredClone(matches[0]);
  match.extra.metavars!.$CALL = {
    start: { line: 1, col: 1 },
    end: { line: 1, col: 8 },
  };
  delete match.extra.metavars!["$...ARGS"];
  const [site] = resolveCallSites([match], "/captured", sources, []);
  assert.equal(site.callee, null);
  assert.deepEqual(site.argumentCapture, { state: "unavailable" });
  assert.deepEqual(site.functionCandidates, []);
  assert.throws(
    () =>
      resolveCallSites(
        [{ ...match, path: "../outside.go" }],
        "/captured",
        sources,
        [],
      ),
    /outside/,
  );
});

test("nested/same-line declarations retain structural candidate ambiguity rather than binding by name", () => {
  const fixture = fixtures[0],
    sources = new Map([[fixture.file, Buffer.from(fixture.text)]]),
    matches = matchesFor(fixture);
  const normalized = normalizePoints(
    [],
    [],
    "/captured",
    sources,
    undefined,
    [],
    [],
    matches,
  );
  const outer = {
    ...normalized.functionSources[0],
    function: "outer",
    startLine: 1,
    startColumn: 1,
  };
  const sites = resolveCallSites(matches, "/captured", sources, [
    ...normalized.functionSources,
    outer,
  ]);
  assert.deepEqual(
    sites[0].functionCandidates.map((ref: any) => ref.function),
    ["review", "outer"],
  );
  assert.equal(sites[0].calleeDeclaration, undefined);
});
