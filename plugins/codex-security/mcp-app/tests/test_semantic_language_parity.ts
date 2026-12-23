import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { importSource } from "./import-module.ts";
import type {
  FunctionReference,
  Inventory,
} from "../src/semantic-maps/types.ts";
const { queryInventory } = await importSource("src/semantic-maps/query.ts");
const languages = [
  { language: "go", file: "main.go" },
  { language: "javascript", file: "main.js" },
  { language: "python", file: "main.py" },
  { language: "java", file: "Main.java" },
  { language: "php", file: "main.phtml" },
];
test("every bundled language retains the shared composition, source, control and navigation contract", () => {
  const points = languages.flatMap(({ language, file }) =>
    ["source", "sink", "guard"].map((role, index) => ({
      id: language + role,
      where: {
        file,
        line: index + 2,
        column: 1,
        endLine: index + 2,
        endColumn: 5,
        function: "handler",
        functionLine: 1,
        functionColumn: 1,
        test: false,
      },
      labels: {
        api: language + role,
        role,
        facet:
          role === "source"
            ? "env"
            : role === "sink"
              ? "file-write"
              : "permission-check",
        origin: "map",
      },
      code: "captured point",
    })),
  );
  const functionSources = languages.map(({ language, file }) => ({
    file,
    function: "handler",
    startLine: 1,
    startColumn: 1,
    endLine: 6,
    endColumn: 2,
    fileSha256: language + "hash",
    code: language + " captured body",
  }));
  const inventory = {
    id: "parity",
    snapshot: "shared-snapshot",
    points,
    functionSources,
    bindingDiagnosticContexts: languages.map(({ language, file }) => ({
      language,
      projectDiagnosticCount: 1,
      records: [
        { file, kind: "type-error", message: language + " diagnostic details" },
      ],
    })),
  } as unknown as Inventory;
  for (const { language, file } of languages) {
    const query = {
      kind: "source-sink" as const,
      path: file,
      function: "handler",
      includeControls: true,
    };
    const full = queryInventory(inventory, query);
    assert.equal(full.total, 1, language);
    assert.equal(full.results[0].source.code, language + " captured body");
    assert.equal(full.results[0].controls.length, 1);
    assert.deepEqual(
      full.bindingDiagnosticContexts,
      inventory
        .bindingDiagnosticContexts!.filter(
          (context: any) => context.language === language,
        )
        .map((context: any) => ({
          ...context,
          diagnosticFiles: [{ file, count: 1 }],
        })),
    );
    assert.equal(
      queryInventory(inventory, { ...query, includeControls: false })
        .bindingDiagnosticContexts,
      undefined,
    );
    const nav = queryInventory(inventory, { ...query, view: "navigation" });
    assert.equal(nav.results[0].source, undefined);
    assert.equal(nav.bindingDiagnosticContexts, undefined);
    assert.equal(nav.results[0].leadId, full.results[0].leadId);
    assert.equal(nav.results[0].controlCount, 1);
  }
});
test("resolution language namespaces remain distinct and preserve established Python/Java lead identity", () => {
  const base = {
    api: "synthetic.api",
    form: "ref",
    file: "shared",
    line: 2,
    test: false,
    catalogLabels: [],
    functionCandidates: [],
    source: {
      file: "shared",
      startLine: 2,
      startColumn: 1,
      endLine: 2,
      endColumn: 2,
      fileSha256: "hash",
      code: "x",
    },
  };
  const inventory = {
    id: "parity",
    snapshot: "shared-snapshot",
    points: [],
    pythonResolutions: [base],
    javaResolutions: [
      {
        ...base,
        language: "java",
        shapes: ["method-ref"],
        suppressionContexts: [],
      },
    ],
    phpResolutions: [
      { ...base, language: "php", literalIncludeOperand: false },
    ],
    goResolutions: [{ ...base, language: "go" }],
    javascriptResolutions: [
      {
        ...base,
        language: "javascript",
        literalArgumentIndexes: [],
        dependencyReceiver: false,
      },
    ],
  } as unknown as Inventory;
  const full = queryInventory(inventory, { kind: "resolutions" });
  assert.equal(full.total, 5);
  assert.equal(new Set(full.results.map((row: any) => row.leadId)).size, 5);
  assert.deepEqual(full.resolutionAvailability, {
    python: true,
    java: true,
    php: true,
    go: true,
    javascript: true,
  });
  for (const [index, language] of [
    "python",
    "java",
    "php",
    "go",
    "javascript",
  ].entries()) {
    const expected = createHash("sha256")
      .update(
        JSON.stringify([
          inventory.snapshot,
          language + "-resolution",
          base.file,
          base.line,
          base.api,
          base.form,
        ]),
      )
      .digest("hex");
    assert.equal(full.results[index].leadId, expected);
  }
});

function reviewFixture(language: string, file: string) {
  const reference: FunctionReference = {
    file,
    function: "handler",
    functionLine: 1,
    functionColumn: 1,
    test: false,
  };
  const source = {
    file,
    function: "handler",
    startLine: 1,
    startColumn: 1,
    endLine: 10,
    endColumn: 2,
    fileSha256: "captured-hash",
    code: "sink(input); check(other); // later check is not an enforcement verdict",
  };
  const points = ["sink", "guard", "sanitizer"].map((role, index) => ({
    id: `${language}-${role}`,
    rule: role,
    map: language,
    where: {
      file,
      line: index + 2,
      column: 1,
      endLine: index + 2,
      endColumn: 5,
      function: "handler",
      functionLine: 1,
      functionColumn: 1,
      scope: "function",
      test: false,
    },
    labels: { api: `other.${role}`, role, facet: role, origin: "map" },
    code: `${role}(other)`,
  }));
  const row = {
    api: "candidate.api",
    form: "ref",
    file,
    line: 2,
    test: false,
    catalogLabels: [
      {
        api: "candidate.api",
        role: "sink",
        facet: "file-write",
        origin: "map",
      },
    ],
    source: { ...source, startLine: 2, endLine: 2 },
    functionCandidates: [reference],
    ...(language === "python" ? {} : { language }),
    ...(language === "java"
      ? { shapes: ["method-ref"], suppressionContexts: [] }
      : {}),
    ...(language === "php" ? { literalIncludeOperand: false } : {}),
    ...(language === "javascript"
      ? { form: "read", literalArgumentIndexes: [], dependencyReceiver: false }
      : {}),
  };
  const inventory = {
    id: "review",
    snapshot: "captured",
    points,
    functionSources: [source],
    [`${language}Resolutions`]: [row],
  } as unknown as Inventory;
  return { inventory, reference, row, source };
}

for (const { language, file } of languages)
  test(`${language} API review returns recorded function evidence without promoting catalog roles or checks`, () => {
    const { inventory, row, reference } = reviewFixture(language, file);
    const facts = inventory[
      `${language}Resolutions` as keyof Inventory
    ] as any[];
    facts.push({
      ...row,
      api: "memory.constructor",
      form: language === "javascript" ? "new" : "call",
      line: 5,
      catalogLabels: [],
    });
    facts.push({
      ...row,
      api: "unrelated.constructor",
      catalogLabels: [],
      functionCandidates: [{ ...reference, function: "other" }],
    });
    facts.push({
      ...row,
      api: "test.constructor",
      catalogLabels: [],
      test: true,
    });
    const query = {
      kind: "resolutions" as const,
      path: file,
      function: "handler",
      api: "candidate.api",
      role: "sink" as const,
      includeControls: true,
    };
    const full = queryInventory(inventory, query);
    assert.equal(full.total, 1);
    const [context] = full.resolutionFunctionContexts;
    assert.deepEqual(context.resolutionLeadIds, [full.results[0].leadId]);
    assert.deepEqual(
      context.points.map((p: any) => p.id),
      [`${language}-sink`],
    );
    assert.deepEqual(
      context.controls.map((p: any) => p.id),
      [`${language}-guard`, `${language}-sanitizer`],
    );
    assert.equal(context.callContexts, undefined);
    assert.equal(context.routeContexts, undefined);
    assert.equal(context.source, undefined); // body is delivered once, separately
    assert.equal(full.resolutionSources.length, 1);
    assert.deepEqual(
      context.resolutionContexts.map((fact: any) => fact.api),
      ["candidate.api", "memory.constructor"],
    );
    assert.equal(context.resolutionContexts[1].catalogLabels.length, 0);
    const constructor = queryInventory(inventory, {
      kind: "resolutions",
      path: file,
      function: "handler",
      api: "memory.constructor",
    });
    assert.equal(
      context.resolutionContexts[1].leadId,
      constructor.results[0].leadId,
    );
    assert.equal(
      queryInventory(inventory, { ...query, includeTests: true })
        .resolutionFunctionContexts[0].resolutionContexts.length,
      3,
    );
    assert.equal(
      full.results[0].form,
      language === "javascript" ? "read" : "ref",
    );
    for (const options of [
      { ...query, includeControls: false },
      { ...query, view: "navigation" as const },
      { ...query, function: undefined },
      { ...query, path: undefined },
    ]) {
      const compact = queryInventory(inventory, options);
      assert.equal(compact.resolutionFunctionContexts, undefined);
      assert.equal(compact.results[0].leadId, full.results[0].leadId);
    }
    inventory.points = [];
    const noPoints = queryInventory(inventory, query);
    assert.deepEqual(noPoints.resolutionFunctionContexts[0].points, []);
    assert.deepEqual(noPoints.resolutionFunctionContexts[0].controls, []);
    assert.equal(
      noPoints.resolutionSources[0].code,
      full.resolutionSources[0].code,
    );
    assert.equal(inventory.points.length, 0);
  });

test("API review paginates leads, distinguishes declaration addresses and excludes sibling/test evidence", () => {
  const { inventory, reference, row, source } = reviewFixture("go", "main.go");
  const second = { ...reference, functionLine: 20 };
  inventory.goResolutions = [
    row,
    {
      ...row,
      api: "second.api",
      line: 4,
      functionCandidates: [reference, second],
    },
  ] as any;
  inventory.functionSources!.push({
    ...source,
    startLine: 20,
    endLine: 30,
    code: "second declaration",
  });
  inventory.points.push(
    {
      ...inventory.points[1],
      id: "sibling",
      where: { ...inventory.points[1].where, functionLine: 20 },
    },
    {
      ...inventory.points[1],
      id: "test",
      where: { ...inventory.points[1].where, test: true },
    },
  );
  const query = {
    kind: "resolutions" as const,
    path: "main.go",
    function: "handler",
    includeControls: true,
    limit: 1,
  };
  const first = queryInventory(inventory, query);
  assert.equal(first.resolutionFunctionContexts.length, 1);
  assert.deepEqual(first.resolutionFunctionContexts[0].resolutionLeadIds, [
    first.results[0].leadId,
  ]);
  assert.equal(first.resolutionFunctionContexts[0].controls.length, 2);
  assert.equal(first.nextOffset, 1);
  const next = queryInventory(inventory, { ...query, offset: 1 });
  assert.equal(next.resolutionFunctionContexts.length, 2);
  assert.deepEqual(
    next.resolutionFunctionContexts[1].controls.map((p: any) => p.id),
    ["sibling"],
  );
  const all = queryInventory(inventory, {
    ...query,
    limit: 10,
    includeTests: true,
  });
  assert.equal(all.resolutionFunctionContexts.length, 2);
  assert.equal(all.resolutionFunctionContexts[0].resolutionLeadIds.length, 2);
  assert.equal(all.resolutionFunctionContexts[0].controls.length, 3);
  assert.equal(
    queryInventory(inventory, { ...query, path: "main" })
      .resolutionFunctionContexts,
    undefined,
  );
});

test("API review joins captured Go and Express relationships with stable identities and deduplicated bodies", () => {
  for (const { language, file } of languages.slice(0, 2)) {
    const { inventory, reference, source } = reviewFixture(language, file);
    const other = { ...reference, file: "related" + file, function: "bridge" };
    inventory.functionSources!.push({
      ...source,
      file: other.file,
      function: other.function,
      code: "related captured body",
    });
    if (language === "go")
      inventory.goCalls = [
        {
          caller: { file: other.file, line: 1, reference: other },
          callee: { file, line: 1, reference },
        },
      ];
    else
      inventory.expressRoutes = [
        {
          pointIds: [inventory.points[0].id],
          apis: ["express.get"],
          method: "get",
          path: { expression: '"/fixture"', literal: "/fixture" },
          source: {
            ...source,
            startLine: 40,
            endLine: 40,
            code: "app.get('/fixture', bridge, handler)",
          },
          callbacks: [other, reference].map((ref, index) => ({
            argumentIndex: index + 1,
            arrayPath: [],
            expression: ref.function,
            reference: ref,
          })),
          test: false,
        },
      ];
    const full = queryInventory(inventory, {
      kind: "resolutions",
      path: file,
      function: "handler",
      includeControls: true,
    });
    const context = full.resolutionFunctionContexts[0];
    const relationships =
      language === "go" ? context.callContexts : context.routeContexts;
    const direct = queryInventory(inventory, {
      kind: language === "go" ? "calls" : "routes",
    });
    assert.equal(relationships[0].leadId, direct.results[0].leadId);
    if (language === "javascript")
      assert.equal(relationships[0].callbacks[1].reference.function, "handler");
    const bodies = [
      ...full.resolutionSources,
      ...(full.callSources ?? []),
      ...(full.callbackSources ?? []),
    ];
    assert.equal(bodies.length, 2);
    assert.deepEqual(
      new Set(bodies.map((body) => body.file)),
      new Set([file, other.file]),
    );
    if (language === "go") inventory.goCalls = [];
    else inventory.expressRoutes = [];
    const absent = queryInventory(inventory, {
      kind: "resolutions",
      path: file,
      function: "handler",
      includeControls: true,
    });
    assert.equal(absent.resolutionFunctionContexts[0].callContexts, undefined);
    assert.equal(absent.resolutionFunctionContexts[0].routeContexts, undefined);
    assert.equal(absent.resolutionSources.length, 1);
  }
});
