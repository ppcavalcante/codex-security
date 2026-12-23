import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { importSource } from "./import-module.ts";
import type { BindingFrame } from "../src/semantic-maps/bindings.ts";
import type { Inventory } from "../src/semantic-maps/types.ts";
const {
  readBindingFrames,
  captureBindingFunctions,
  resolveBindings,
  scopeBindings,
} = await importSource("src/semantic-maps/bindings.ts");
const { queryInventory } = await importSource("src/semantic-maps/query.ts");
const { resolveApiSources } = await importSource(
  "src/semantic-maps/resolution-source.ts",
);
const provenance = {
  sourceCommit: "source",
  toolchainDigest: "tool",
  snapshot: "snapshot",
};
for (const language of ["go", "javascript", "python", "java", "php"]) {
  const file = language + ".txt",
    callee = language + "-callee.txt";
  const caller =
    "// é\r\nreview { transfer(second, first); transfer(first, second); zero(); }";
  const declaration = "transfer(first, second) { return second; }\nzero() {}";
  const contents = new Map([
    [file, Buffer.from(caller)],
    [callee, Buffer.from(declaration)],
  ]);
  const span = (name: string, text: string, part: string, from = 0) => {
    const bytes = Buffer.from(text),
      start = bytes.indexOf(part, from);
    assert.ok(start >= 0);
    return { file: name, start, end: start + Buffer.byteLength(part) };
  };
  const target = {
    name: "ports.transfer",
    source: span(
      callee,
      declaration,
      "transfer(first, second) { return second; }",
    ),
    parameters: ["first", "second"].map((name) => ({
      name,
      kind: "positional",
      source: span(callee, declaration, name),
    })),
  };
  const frame: BindingFrame = {
    language,
    backend: "native-fixture",
    dispatch: "static-declaration",
    receiver: "none",
    call: span(file, caller, "transfer(second, first)"),
    arguments: ["second", "first"].map((name) => ({
      kind: "positional",
      source: span(file, caller, name),
    })),
    target,
    gaps: [],
  };
  const bodies = [
    {
      file,
      function: "review",
      startLine: 2,
      startColumn: 1,
      endLine: 2,
      endColumn: Buffer.byteLength(caller.split("\r\n")[1]) + 1,
      fileSha256: "hash",
      code: caller.split("\r\n")[1],
    },
  ];
  test(`${language} exact byte frames bind swapped arguments, preserve snapshots and genuine zero arity`, () => {
    const ordinary = {
      ...frame,
      call: span(file, caller, "transfer(first, second)"),
      arguments: ["first", "second"].map((name) => ({
        kind: "positional",
        source: span(file, caller, name, frame.call.end),
      })),
    };
    const zero = {
      ...frame,
      call: span(file, caller, "zero()"),
      arguments: [],
      target: {
        name: "ports.zero",
        source: span(callee, declaration, "zero() {}"),
        parameters: [],
      },
    };
    const records = resolveBindings(
      [frame, ordinary, zero],
      contents,
      bodies,
      provenance,
    );
    assert.deepEqual(
      records.map((row: any) => row.status),
      ["bound", "bound", "bound"],
    );
    assert.deepEqual(
      records[0].bindings.map((pair: any) => [
        pair.argument.code,
        pair.parameterName,
        pair.parameter.code,
      ]),
      [
        ["second", "first", "first"],
        ["first", "second", "second"],
      ],
    );
    assert.equal(records[0].call.startColumn, 10);
    assert.equal(records[0].functionCandidates[0].function, "review");
    assert.notEqual(records[0].id, records[1].id);
    assert.equal(records[2].bindings.length, 0);
    assert.equal(records[2].status, "bound");
    const persisted = JSON.parse(JSON.stringify(records));
    const changed = new Map(contents);
    changed.set(callee, Buffer.from("changed"));
    assert.deepEqual(persisted, records);
    assert.equal(
      persisted[0].target.source.code,
      target.source.file === callee ? declaration.split("\n")[0] : "",
    );
    const scoped = scopeBindings(records, (path: string) => path === file);
    assert.equal(scoped[0].target, null);
    assert.deepEqual(scoped[0].bindings, []);
    assert.equal(scoped[0].status, "unresolved");
    assert.equal(JSON.stringify(scoped).includes("return second"), false);
    assert.equal(records[0].status, "bound");
  });
  test(`${language} unsupported forms and diagnostics never invent positional associations`, () => {
    const variants = [
      {
        ...frame,
        arguments: frame.arguments.map((arg) => ({ ...arg, kind: "named" })),
      },
      {
        ...frame,
        target: {
          ...target,
          parameters: target.parameters.map((param) => ({
            ...param,
            kind: "variadic",
          })),
        },
      },
      { ...frame, arguments: [] },
      { ...frame, gaps: ["compiler-diagnostics-present"] },
      {
        ...frame,
        target: null,
        dispatch: "unresolved",
        receiver: "unresolved",
      },
    ];
    const records = resolveBindings(variants, contents, bodies, provenance);
    assert.deepEqual(
      records.map((row: any) => row.status),
      ["partial", "partial", "partial", "partial", "unresolved"],
    );
    assert.ok(records.every((row: any) => row.bindings.length === 0));
  });
  test(`${language} selected reviews include bindings independently of API filters and historical data stays distinct`, () => {
    const bindings = resolveBindings([frame], contents, bodies, provenance);
    const resolutions = resolveApiSources(
      [{ api: "example.write", form: "call", file, line: 2 }],
      [],
      contents,
      bodies,
      language,
    );
    const inventory = {
      id: "inventory",
      snapshot: "snapshot",
      points: [],
      functionSources: bodies,
      callBindings: bindings,
      coverage: { compiler: { bindingLanguages: [language] } },
      [language + "Resolutions"]: resolutions.map((row: any) => ({
        ...row,
        ...(language === "python" ? {} : { language }),
      })),
    } as unknown as Inventory;
    const query = {
      kind: "resolutions" as const,
      path: file,
      function: "review",
      api: "example.write",
    };
    const basic = queryInventory(inventory, query),
      selected = queryInventory(inventory, { ...query, includeControls: true });
    assert.deepEqual(selected.results, basic.results);
    assert.equal(basic.bindingAvailability, undefined);
    assert.deepEqual(selected.bindingAvailability, [language]);
    assert.deepEqual(
      selected.resolutionFunctionContexts[0].callBindings,
      bindings,
    );
    for (const options of [
      { ...query, includeControls: true, view: "navigation" },
      { kind: "resolutions", includeControls: true },
    ]) {
      const result = queryInventory(inventory, options);
      assert.equal(result.bindingAvailability, undefined);
      assert.equal(result.resolutionFunctionContexts, undefined);
    }
    const old = queryInventory(
      { ...inventory, callBindings: undefined, coverage: {} },
      { ...query, includeControls: true },
    );
    assert.deepEqual(old.bindingAvailability, []);
    assert.equal(old.resolutionFunctionContexts[0].callBindings, undefined);
  });
  test(`${language} selected API reviews expose helper-only callers through exact declaration spans, with scope and historical compatibility`, () => {
    const [original] = resolveBindings([frame], contents, bodies, provenance);
    const calleeBody = { ...original.target.source, function: "transfer" };
    const allBodies = [...bodies, calleeBody];
    const [binding] = resolveBindings([frame], contents, allBodies, provenance);
    const rows = resolveApiSources(
      [{ api: "example.write", form: "call", file: callee, line: 1 }],
      [],
      contents,
      allBodies,
      language,
    );
    const inventory = {
      id: "inventory",
      snapshot: "snapshot",
      points: [],
      functionSources: allBodies,
      callBindings: [binding],
      coverage: { compiler: { bindingLanguages: [language] } },
      [language + "Resolutions"]: rows.map((row: any) => ({
        ...row,
        ...(language === "python" ? {} : { language }),
      })),
    } as unknown as Inventory;
    const query = {
      kind: "resolutions" as const,
      path: callee,
      function: "transfer",
      includeControls: true,
    };
    const selected = queryInventory(inventory, query);
    const incoming =
      selected.resolutionFunctionContexts[0].callerBindingContexts;
    assert.equal(incoming.length, 1);
    assert.equal(incoming[0].binding.id, binding.id);
    assert.equal(incoming[0].callers[0].reference.function, "review");
    assert.equal(incoming[0].callers[0].source.code, bodies[0].code);
    assert.deepEqual(incoming[0].callers[0].callBindings, [binding]);
    assert.deepEqual(selected.resolutionFunctionContexts[0].callBindings, []);
    const renamed = {
      ...binding,
      target: { ...binding.target, name: "sameSourceDifferentDisplayName" },
    };
    assert.equal(
      queryInventory({ ...inventory, callBindings: [renamed] }, query)
        .resolutionFunctionContexts[0].callerBindingContexts.length,
      1,
    );
    for (const source of [
      { ...binding.target.source, fileSha256: "other" },
      {
        ...binding.target.source,
        endColumn: binding.target.source.endColumn + 1,
      },
    ]) {
      const mismatched = { ...binding, target: { ...binding.target, source } };
      assert.deepEqual(
        queryInventory({ ...inventory, callBindings: [mismatched] }, query)
          .resolutionFunctionContexts[0].callerBindingContexts,
        [],
      );
    }
    const scoped = scopeBindings([binding], (path: string) => path === callee);
    assert.deepEqual(
      queryInventory(
        { ...inventory, callBindings: scoped, functionSources: [calleeBody] },
        query,
      ).resolutionFunctionContexts[0].callerBindingContexts,
      [],
    );
    const old = queryInventory(
      { ...inventory, callBindings: undefined },
      query,
    );
    assert.equal(
      old.resolutionFunctionContexts[0].callerBindingContexts,
      undefined,
    );
    assert.equal(
      queryInventory(inventory, { ...query, view: "navigation" })
        .resolutionFunctionContexts,
      undefined,
    );
    assert.equal(
      queryInventory(inventory, { ...query, includeControls: false })
        .resolutionFunctionContexts,
      undefined,
    );
  });
  test(`${language} exact helper selections traverse two incoming declaration steps without API leads`, () => {
    const texts = new Map([
      [file, "top(a,b) { middle(b,a); }"],
      [callee, "middle(x,y) { transfer(y,x); }"],
      [language + "-leaf.txt", "transfer(first,second) { return second; }"],
    ]);
    const captured = [...texts].map(([file, code], index) => ({
      file,
      function: ["top", "middle", "transfer"][index],
      startLine: 1,
      startColumn: 1,
      endLine: 1,
      endColumn: Buffer.byteLength(code) + 1,
      fileSha256: createHash("sha256").update(code).digest("hex"),
      code,
    }));
    const frames = [
      {
        caller: 0,
        target: 1,
        expression: "middle(b,a)",
        actuals: ["b", "a"],
        formals: ["x", "y"],
      },
      {
        caller: 1,
        target: 2,
        expression: "transfer(y,x)",
        actuals: ["y", "x"],
        formals: ["first", "second"],
      },
    ].map(({ caller, target, expression, actuals, formals }) => {
      const from = captured[caller],
        to = captured[target];
      const call = span(from.file, from.code, expression);
      return {
        language,
        backend: "native-fixture",
        dispatch: "static-declaration",
        receiver: "none",
        call,
        arguments: actuals.map((name) => ({
          kind: "positional",
          source: span(from.file, from.code, name, call.start),
        })),
        target: {
          name: to.function,
          source: span(to.file, to.code, to.code),
          parameters: formals.map((name) => ({
            name,
            kind: "positional",
            source: span(to.file, to.code, name),
          })),
        },
        gaps: [],
      };
    });
    const bindings = resolveBindings(
      frames,
      new Map([...texts].map(([file, text]) => [file, Buffer.from(text)])),
      captured,
      provenance,
    );
    const outerBinding = bindings.find(
      (row: any) => row.call.file === captured[0].file,
    );
    const innerBinding = bindings.find(
      (row: any) => row.call.file === captured[1].file,
    );
    const saved = {
      id: "helper-inventory",
      snapshot: "snapshot",
      points: [],
      functionSources: captured,
      callBindings: bindings,
      coverage: { compiler: { bindingLanguages: [language] } },
    } as unknown as Inventory;
    const before = JSON.stringify(saved);
    const select = (index: number) => ({
      kind: "resolutions" as const,
      path: captured[index].file,
      function: captured[index].function,
      includeControls: true,
    });
    const leaf = queryInventory(saved, select(2));
    assert.deepEqual(leaf.results, []);
    assert.equal(leaf.total, 0);
    assert.equal(leaf.functionContexts.length, 1);
    assert.deepEqual(leaf.functionContexts[0].source, captured[2]);
    assert.equal(
      leaf.functionContexts[0].callerBindingContexts[0].binding.id,
      innerBinding.id,
    );
    const reference =
      leaf.functionContexts[0].callerBindingContexts[0].callers[0].reference;
    const middle = queryInventory(saved, {
      ...select(1),
      path: reference.file,
      function: reference.function,
      api: "does-not-match",
    });
    assert.equal(middle.total, 0);
    assert.deepEqual(middle.functionContexts[0].points, []);
    assert.deepEqual(middle.functionContexts[0].controls, []);
    assert.deepEqual(middle.functionContexts[0].callBindings, [innerBinding]);
    assert.deepEqual(
      middle.functionContexts[0].callerBindingContexts[0].binding.bindings.map(
        (pair: any) => [pair.argument.code, pair.parameterName],
      ),
      [
        ["b", "x"],
        ["a", "y"],
      ],
    );
    assert.equal(
      middle.functionContexts[0].callerBindingContexts[0].callers[0].source
        .code,
      captured[0].code,
    );
    for (const options of [
      { ...select(1), view: "navigation" },
      { ...select(1), includeControls: false },
      { ...select(1), path: undefined },
      { ...select(1), function: undefined },
      { ...select(1), path: language },
    ])
      assert.equal(queryInventory(saved, options).functionContexts, undefined);
    const old = queryInventory(
      { ...saved, callBindings: undefined, coverage: {} },
      select(1),
    );
    assert.deepEqual(old.bindingAvailability, []);
    assert.equal(old.functionContexts[0].callBindings, undefined);
    assert.deepEqual(
      queryInventory(JSON.parse(before), select(1)),
      queryInventory(saved, select(1)),
    );
    assert.equal(JSON.stringify(saved), before);
    const testBody = { ...captured[1], file: "tests/helper.py" };
    const testInventory = { ...saved, functionSources: [testBody] };
    const testQuery = { ...select(1), path: testBody.file };
    assert.equal(
      queryInventory(testInventory, testQuery).functionContexts,
      undefined,
    );
    assert.deepEqual(
      queryInventory(testInventory, { ...testQuery, includeTests: true })
        .functionContexts[0].source,
      testBody,
    );
  });
  test(`${language} method candidates preserve receiver and diagnostic source without claiming complete bindings`, async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "method-bindings-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const text = caller.replace(
      "transfer(second, first)",
      "client.transfer(second, first)",
    );
    const call = span(file, text, "client.transfer(second, first)");
    const candidate = {
      ...frame,
      dispatch: "method-declaration-candidate",
      receiver: "explicit",
      receiverSource: span(file, text, "client"),
      call,
      arguments: ["second", "first"].map((name) => ({
        kind: "positional",
        source: span(file, text, name, call.start),
      })),
      gaps: [
        "runtime-receiver-identity-unproven",
        "compiler-diagnostics-present",
      ],
    };
    const messages = [
      {
        file,
        line: 2,
        kind: "type-error",
        message: "Exact local diagnostic details",
      },
      {
        file: callee,
        line: 1,
        kind: "type-error",
        message: "Exact target diagnostic details",
      },
      {
        file: "outside.txt",
        line: 1,
        kind: "type-error",
        message: "Other file diagnostic",
      },
      {
        file: null,
        kind: "project-error",
        message: "Unlocated project diagnostic",
      },
    ];
    const sidecar = join(directory, "bindings.json");
    await writeFile(
      sidecar,
      JSON.stringify({
        schemaVersion: 1,
        language,
        frames: [candidate],
        compilerDiagnostics: messages,
      }),
    );
    const loaded = await readBindingFrames(sidecar, language);
    assert.equal(loaded[0].diagnosticContext.projectDiagnosticCount, 4);
    assert.deepEqual(loaded[0].diagnosticContext.records, messages.slice(0, 2));
    const methodBodies = [
      {
        ...bodies[0],
        code: text.split("\r\n")[1],
        endColumn: Buffer.byteLength(text.split("\r\n")[1]) + 1,
        fileSha256: createHash("sha256").update(text).digest("hex"),
      },
    ];
    const captured = new Map(contents);
    captured.set(file, Buffer.from(text));
    const first = resolveBindings(
      loaded,
      captured,
      methodBodies,
      provenance,
    )[0];
    const completedBodies = captureBindingFunctions(
      loaded,
      captured,
      methodBodies,
    );
    const targetBody = completedBodies.find(
      (body: any) => body.file === callee,
    );
    assert.equal(targetBody.function, target.name);
    assert.equal(targetBody.code, first.target.source.code);
    assert.equal(completedBodies.length, methodBodies.length + 1);
    assert.deepEqual(
      captureBindingFunctions(loaded, captured, completedBodies),
      completedBodies,
    );
    const engineBody = {
      ...targetBody,
      function: "differentEngineDisplayName",
    };
    const deduplicated = captureBindingFunctions(loaded, captured, [
      ...methodBodies,
      engineBody,
    ]);
    assert.equal(deduplicated.length, completedBodies.length);
    assert.equal(deduplicated.at(-1).function, engineBody.function);
    const inventory = {
      id: "method",
      snapshot: "snapshot",
      points: [],
      functionSources: [...methodBodies, targetBody],
      callBindings: [first],
    } as unknown as Inventory;
    const query = {
      kind: "resolutions" as const,
      path: callee,
      function: targetBody.function,
      includeControls: true,
    };
    const result = queryInventory(inventory, query);
    assert.equal(result.total, 0);
    const incoming = result.functionContexts[0].callerBindingContexts;
    assert.equal(incoming.length, 1);
    assert.equal(incoming[0].binding.dispatch, "method-declaration-candidate");
    assert.equal(incoming[0].binding.receiverSource.code, "client");
    assert.equal(
      incoming[0].binding.receiverSource.fileSha256,
      incoming[0].binding.call.fileSha256,
    );
    assert.equal(incoming[0].binding.status, "partial");
    assert.deepEqual(incoming[0].binding.bindings, []);
    assert.deepEqual(
      incoming[0].binding.diagnosticContext.records,
      messages.slice(0, 2),
    );
    const scoped = scopeBindings([first], (path: string) => path === file)[0];
    assert.equal(scoped.target, null);
    assert.equal(scoped.status, "unresolved");
    assert.equal(scoped.receiverSource.code, "client");
    assert.equal(scoped.diagnosticContext.projectDiagnosticCount, 4);
    assert.deepEqual(scoped.diagnosticContext.records, [messages[0]]);
    const unrelated = resolveBindings(
      [
        {
          ...loaded[0],
          diagnosticContext: { projectDiagnosticCount: 4, records: [] },
        },
      ],
      captured,
      methodBodies,
      provenance,
    )[0];
    assert.equal(unrelated.status, "partial");
    assert.ok(unrelated.gaps.includes("compiler-diagnostics-present"));
    assert.throws(
      () =>
        resolveBindings(
          [{ ...candidate, receiverSource: span(file, text, "review") }],
          captured,
          methodBodies,
          provenance,
        ),
      /receiver is outside/,
    );
    assert.deepEqual(
      queryInventory(
        {
          ...inventory,
          callBindings: [
            {
              ...first,
              target: {
                ...first.target,
                source: { ...first.target.source, fileSha256: "wrong" },
              },
            },
          ],
        },
        query,
      ).functionContexts[0].callerBindingContexts,
      [],
    );
    await writeFile(
      sidecar,
      JSON.stringify({ schemaVersion: 1, language, frames: [frame] }),
    );
    assert.equal(
      (await readBindingFrames(sidecar, language))[0].diagnosticContext,
      undefined,
    );
  });
  test(`${language} admission rejects arguments outside exact calls and formals outside declarations`, () => {
    assert.throws(
      () =>
        resolveBindings(
          [
            {
              ...frame,
              arguments: [
                { kind: "positional", source: span(file, caller, "review") },
              ],
            },
          ],
          contents,
          bodies,
          provenance,
        ),
      /outside its exact call/,
    );
    assert.throws(
      () =>
        resolveBindings(
          [
            {
              ...frame,
              target: {
                ...target,
                parameters: [
                  {
                    name: "zero",
                    kind: "positional",
                    source: span(callee, declaration, "zero"),
                  },
                ],
              },
            },
          ],
          contents,
          bodies,
          provenance,
        ),
      /outside its exact declaration/,
    );
    assert.throws(
      () =>
        resolveBindings(
          [{ ...frame, call: { ...frame.call, end: 9999 } }],
          contents,
          bodies,
          provenance,
        ),
      /byte span/,
    );
    assert.throws(
      () =>
        resolveBindings(
          [{ ...frame, call: { ...frame.call, file: "../outside" } }],
          contents,
          bodies,
          provenance,
        ),
      /outside the captured/,
    );
  });
}
