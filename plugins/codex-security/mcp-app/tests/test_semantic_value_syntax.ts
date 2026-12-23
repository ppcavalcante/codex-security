import assert from "node:assert/strict";
import { test } from "node:test";
import { importSource } from "./import-module.ts";
import type { EngineMatch } from "../src/semantic-maps/normalize.ts";
import type { CapturedSource, Inventory } from "../src/semantic-maps/types.ts";
const { resolveValueSites, valueSyntaxRules } = await importSource(
  "src/semantic-maps/value-syntax.ts",
);
const { queryInventory } = await importSource("src/semantic-maps/query.ts");
const { sha256 } = await importSource("src/semantic-maps/source.ts");

for (const language of ["go", "javascript", "python", "java", "php"]) {
  const file = language + ".txt";
  const text =
    '// é\r\nreview { first = keep("é,input"); box.value = keep(first); return wrap(keep(first)); }\r\n';
  const bytes = Buffer.from(text),
    hash = sha256(bytes);
  const position = (offset: number) => ({
    line: bytes.subarray(0, offset).toString().split("\n").length,
    col: offset - bytes.subarray(0, offset).lastIndexOf(10),
  });
  function span(part: string, from = 0) {
    const start = bytes.indexOf(part, from);
    assert.ok(start >= 0);
    const end = start + Buffer.byteLength(part);
    return { start: position(start), end: position(end) };
  }
  const capture = (part: string, from = 0): CapturedSource => {
    const loc = span(part, from);
    return {
      file,
      fileSha256: hash,
      startLine: loc.start.line,
      startColumn: loc.start.col,
      endLine: loc.end.line,
      endColumn: loc.end.col,
      code: part,
    };
  };
  const body = { ...capture(text.split("\r\n")[1]), function: "review" };
  const raw: EngineMatch[] = [
    ['first = keep("é,input")', "assignment", "first", 'keep("é,input")'],
    ["box.value = keep(first)", "assignment", "box.value", "keep(first)"],
    ["return wrap(keep(first))", "return", "", "wrap(keep(first))"],
  ].map(([statement, kind, dest, value]) => ({
    check_id: `codex-security-value-syntax-${language}-${kind}`,
    path: file,
    ...span(statement),
    extra: {
      metavars: {
        $VALUE: {
          ...span(value, bytes.indexOf(statement)),
          abstract_content: "normalized text must not replace original bytes",
        },
        ...(dest ? { $DEST: span(dest, bytes.indexOf(statement)) } : {}),
      },
    },
  }));
  const calls = [
    { id: "first", source: capture('keep("é,input")') },
    { id: "field", source: capture("keep(first)") },
    { id: "outer", source: capture("wrap(keep(first))") },
    { id: "inner", source: capture("keep(first)", bytes.indexOf("return")) },
    {
      id: "stale",
      source: { ...capture('keep("é,input")'), fileSha256: "old" },
    },
  ];
  const bindings = calls.map((call) => ({
    id: "binding-" + call.id,
    call: call.source,
  }));
  const resolve = () =>
    resolveValueSites(
      raw,
      "/snapshot",
      new Map([[file, bytes]]),
      [body],
      calls,
      bindings,
    );
  test(`${language} value syntax retains original bytes and joins only entire exact call values`, () => {
    const sites = resolve();
    assert.equal(sites.length, 3);
    assert.equal(sites[0].value.code, 'keep("é,input")');
    assert.deepEqual(
      sites.map((site: any) => site.destination?.code ?? null),
      ["first", "box.value", null],
    );
    assert.deepEqual(
      sites.map((site: any) => site.callSiteIds),
      [["first"], ["field"], ["outer"]],
    );
    assert.deepEqual(
      sites.map((site: any) => site.bindingIds),
      [["binding-first"], ["binding-field"], ["binding-outer"]],
    );
    assert.ok(
      sites.every(
        (site: any) =>
          site.source.fileSha256 === hash &&
          site.functionCandidates[0].function === "review",
      ),
    );
    assert.deepEqual(
      resolveValueSites(
        [...raw, ...raw],
        "/snapshot",
        new Map([[file, bytes]]),
        [body],
        calls,
        bindings,
      ),
      sites,
    );
    assert.equal(valueSyntaxRules([language]).length, 2);
    const missing = structuredClone(raw);
    delete missing[0].extra.metavars!.$VALUE;
    const unavailable = resolveValueSites(
      missing,
      "/snapshot",
      new Map([[file, bytes]]),
      [body],
      calls,
      bindings,
    );
    assert.equal(unavailable[0].value, null);
    assert.deepEqual(unavailable[0].bindingIds, []);
    assert.deepEqual(unavailable[0].callSiteIds, []);
    assert.ok(unavailable[0].gaps.includes("value-source-unavailable"));
    const lowered = structuredClone(raw);
    lowered[0].extra.metavars!.$VALUE = {
      start: lowered[0].start,
      end: lowered[0].end,
    };
    const compound = resolveValueSites(
      lowered,
      "/snapshot",
      new Map([[file, bytes]]),
      [body],
      calls,
      bindings,
    )[0];
    assert.equal(compound.value, null);
    assert.ok(
      compound.gaps.includes("assignment-destination-and-value-spans-overlap"),
    );
    assert.deepEqual(compound.callSiteIds, []);
    assert.deepEqual(compound.bindingIds, []);
  });
  test(`${language} selected helper review exposes value syntax without changing navigation or old inventories`, () => {
    const sites = resolve();
    const inventory = {
      id: "inventory",
      snapshot: "snapshot",
      points: [],
      functionSources: [body],
      valueSites: sites,
    } as unknown as Inventory;
    const query = {
      kind: "source-sink" as const,
      path: file,
      function: "review",
      includeControls: true,
    };
    const full = queryInventory(inventory, query);
    assert.equal(full.results.length, 0);
    assert.equal(full.valueSiteAvailability, true);
    assert.deepEqual(full.functionContexts[0].valueSites, sites);
    assert.match(
      full.valueSiteLimitations.join(" "),
      /runtime receiver identity/,
    );
    assert.equal(
      queryInventory(inventory, { ...query, includeControls: false })
        .functionContexts,
      undefined,
    );
    assert.equal(
      queryInventory(inventory, { ...query, view: "navigation" })
        .functionContexts,
      undefined,
    );
    const old = queryInventory({ ...inventory, valueSites: undefined }, query);
    assert.equal(old.valueSiteAvailability, false);
    assert.equal(old.functionContexts[0].valueSites, undefined);
  });
  test(`${language} callee value packets require complete declaration bounds and hash, independently of names`, () => {
    const helper = {
      ...body,
      file: language + "-helper.txt",
      function: "captured-name",
    };
    const local = resolve()[0];
    const calleeSite = {
      ...local,
      source: { ...local.source, file: helper.file },
      functionCandidates: [
        {
          ...local.functionCandidates[0],
          file: helper.file,
          function: helper.function,
        },
      ],
    };
    const binding = {
      id: "exact",
      call: calls[0].source,
      target: { name: "unrelated-display-name", source: helper },
      functionCandidates: local.functionCandidates,
    };
    const variants = [
      binding,
      {
        ...binding,
        id: "wrong-hash",
        target: { ...binding.target, source: { ...helper, fileSha256: "old" } },
      },
      {
        ...binding,
        id: "wrong-end",
        target: {
          ...binding.target,
          source: { ...helper, endColumn: helper.endColumn - 1 },
        },
      },
      { ...binding, id: "unresolved", target: null },
    ];
    const inventory = {
      id: "inventory",
      snapshot: "snapshot",
      points: [],
      functionSources: [body, helper],
      valueSites: [local, calleeSite],
      callBindings: variants,
    } as unknown as Inventory;
    const query = {
      kind: "source-sink" as const,
      path: file,
      function: "review",
      includeControls: true,
    };
    const packets = queryInventory(inventory, query).functionContexts[0]
      .bindingValueContexts;
    assert.equal(packets.length, 1);
    assert.equal(packets[0].bindingId, "exact");
    assert.equal(packets[0].reference.function, helper.function);
    assert.deepEqual(packets[0].valueSites, [calleeSite]);
    const excluded = queryInventory(
      { ...inventory, functionSources: [body], valueSites: [local] },
      query,
    );
    assert.deepEqual(excluded.functionContexts[0].bindingValueContexts, []);
  });
}

test("nested captured declarations keep their own returns separate from outer contexts", () => {
  const file = "scope.txt",
    text = "outer { inner { return first } return second }",
    bytes = Buffer.from(text),
    hash = sha256(bytes);
  const capture = (part: string) => {
    const start = text.indexOf(part);
    return {
      file,
      fileSha256: hash,
      startLine: 1,
      startColumn: start + 1,
      endLine: 1,
      endColumn: start + part.length + 1,
      code: part,
    };
  };
  const matches = ["first", "second"].map((value) => {
    const source = capture("return " + value),
      expression = capture(value);
    return {
      check_id: "codex-security-value-syntax-go-return",
      path: file,
      start: { line: 1, col: source.startColumn },
      end: { line: 1, col: source.endColumn },
      extra: {
        metavars: {
          $VALUE: {
            start: { line: 1, col: expression.startColumn },
            end: { line: 1, col: expression.endColumn },
          },
        },
      },
    };
  });
  const bodies = [
    { ...capture(text), function: "outer" },
    { ...capture("inner { return first }"), function: "inner" },
  ];
  const sites = resolveValueSites(
    matches,
    "/snapshot",
    new Map([[file, bytes]]),
    bodies,
  );
  assert.deepEqual(
    sites.map((site: any) =>
      site.functionCandidates.map((ref: any) => ref.function),
    ),
    [["inner"], ["outer"]],
  );
  const stale = resolveValueSites(
    matches,
    "/snapshot",
    new Map([[file, bytes]]),
    bodies.map((body) => ({ ...body, fileSha256: "old" })),
  );
  assert.ok(stale.every((site: any) => site.functionCandidates.length === 0));
});
