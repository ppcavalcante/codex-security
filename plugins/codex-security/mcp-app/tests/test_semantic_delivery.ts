import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { importSource } from "./import-module.ts";

const { semanticMapQueryResponse } = await importSource(
  "src/semantic-maps/presentation.ts",
);
const families = ["go", "javascript", "python", "java", "php"];
const backendLimits = families.map(
  (language) => `${language}: runtime dispatch remains unproven.`,
);
const coverage = {
  mode: "compiler-enriched",
  supportedFiles: 5,
  limitations: [
    "Source review is still required.",
    "Compiler inputs may be incomplete.",
    ...backendLimits,
  ],
  diagnostics: "token_SYNTHETIC_coverage diagnostic",
  compiler: {
    limitations: ["Compiler inputs may be incomplete.", ...backendLimits],
    diagnostics: "token_SYNTHETIC_compiler diagnostic",
    ...Object.fromEntries(
      families.map((language, index) => [
        language,
        {
          limitations: [backendLimits[index]],
          checkedFiles: [`${language}/entry`],
          diagnostics: `token_SYNTHETIC_${language} diagnostic`,
        },
      ]),
    ),
  },
};

test("coverage removes inherited warning copies while retaining every text and full saved details", () => {
  const saved = structuredClone(coverage);
  const result = semanticMapQueryResponse(
    { inventoryId: "inventory", coverage, results: [] },
    "/synthetic/source",
  );
  assert.deepEqual(result.coverage.limitations, [
    "Source review is still required.",
  ]);
  assert.deepEqual(result.coverage.compiler.limitations, [
    "Compiler inputs may be incomplete.",
  ]);
  for (const [index, language] of families.entries()) {
    assert.deepEqual(result.coverage.compiler[language].limitations, [
      backendLimits[index],
    ]);
    assert.equal(result.coverage.compiler[language].checkedFileCount, 1);
  }
  assert.deepEqual(coverage, saved);
  assert.ok(
    JSON.stringify(coverage).includes("token_SYNTHETIC_python diagnostic"),
  );
  assert.equal(result.details.tool, "get_codex_security_semantic_map_status");
  assert.equal(result.details.arguments.inventoryId, "inventory");
});

const guide = await readFile(
  new URL("../../references/semantic-maps.md", import.meta.url),
  "utf8",
);
const delivery = guide
  .split("## Deliver selected evidence\n")[1]
  .split("## Record investigated leads")[0];
const recipes = [...delivery.matchAll(/```js\n([\s\S]*?)```/g)].map(
  (match) => match[1],
);
assert.equal(recipes.length, 3);
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
async function emit(recipe: string, values: Record<string, unknown>) {
  await new AsyncFunction(...Object.keys(values), recipe)(
    ...Object.values(values),
  );
}

for (const language of families) {
  test(`${language}: shipped emission recipes preserve primary, helper and source-table records`, async () => {
    const source = {
      file: `${language}/helper`,
      function: "transfer",
      startLine: 3,
      startColumn: 1,
      endLine: 7,
      endColumn: 2,
      fileSha256: "a".repeat(64),
      code: "synthetic declaration",
    };
    const frame = {
      id: language + "-binding",
      status: "partial",
      dispatch: "method-declaration-candidate",
      call: { ...source, start: 10, end: 20 },
      receiver: "instance",
      receiverSource: source,
      arguments: [{ source }],
      target: {
        name: "transfer",
        source,
        parameters: [{ name: "value", source }],
      },
      bindings: [],
      gaps: ["runtime-receiver-identity-unproven"],
    };
    const context = {
      source,
      controls: [{ code: "check a different value" }],
      callBindings: [frame],
      valueSites: [{ source, destination: source, value: source, gaps: [] }],
      callerBindingContexts: [
        {
          binding: frame,
          callers: [
            {
              reference: { file: "caller", function: "run" },
              source,
              callBindings: [frame],
            },
          ],
        },
      ],
      bindingValueContexts: [
        {
          bindingId: frame.id,
          reference: { file: source.file, function: source.function },
          valueSites: [],
        },
      ],
    };
    const data = semanticMapQueryResponse(
      {
        inventoryId: "inventory",
        snapshot: "snapshot",
        coverage,
        queryReceipt: {
          id: "query",
          inventoryId: "inventory",
          documentType: "codex-security.semantic-map-query",
        },
        results: [{ ...context, leadId: "primary" }],
        functionContexts: [
          {
            ...context,
            reference: { file: source.file, function: "transfer" },
          },
        ],
        resolutionFunctionContexts: [
          {
            ...Object.fromEntries(
              Object.entries(context).filter(([key]) => key !== "source"),
            ),
            reference: {
              file: source.file,
              function: source.function,
              functionLine: source.startLine,
              functionColumn: source.startColumn,
              test: false,
            },
            resolutionLeadIds: ["api"],
          },
        ],
        callSources: [source],
        resolutionSources: [source],
        callbackSources: [source],
        bindingDiagnosticContexts: [
          {
            language,
            projectDiagnosticCount: 1,
            records: [
              { file: source.file, message: "token_SYNTHETIC_full diagnostic" },
            ],
          },
        ],
      },
      "/synthetic/source",
    );
    const before = structuredClone(data);
    const reply = {
      structuredContent: data,
      content: [{ type: "text", text: JSON.stringify(data) }],
    };
    const store = new Map<string, unknown>();
    const received: any[] = [];
    const environment = {
      tools: {
        mcp__codex_security__query_codex_security_semantic_map: async () =>
          reply,
      },
      store: (key: string, value: unknown) => store.set(key, value),
      load: (key: string) => store.get(key),
      text: (value: unknown) =>
        received.push(JSON.parse(JSON.stringify(value))),
      targetPath: "/synthetic/source",
      inventoryId: "inventory",
      file: source.file,
      functionName: "transfer",
    };
    await emit(recipes[0], environment);
    assert.equal(received.length, 1);
    const header = received[0];
    assert.equal(header.emission, "metadata-only");
    assert.deepEqual(header.results, []);
    assert.equal(header.bindingDiagnosticContexts, undefined);
    assert.ok(
      header.selections.some(
        (selection: { field: string }) =>
          selection.field === "bindingDiagnosticContexts",
      ),
    );
    const apiSelection = header.selections.find(
      (selection: { field: string }) =>
        selection.field === "resolutionFunctionContexts",
    );
    assert.equal(apiSelection.source.startLine, source.startLine);
    assert.equal(apiSelection.source.startColumn, source.startColumn);
    for (const selection of header.selections) {
      await emit(recipes[1], { ...environment, selection });
      const packet = received.at(-1);
      assert.deepEqual(
        packet[selection.field][0],
        data[selection.field][selection.index],
      );
      assert.deepEqual(packet.queryReceipt, data.queryReceipt);
      assert.equal(packet.snapshot, data.snapshot);
      if (selection.field !== "results") assert.deepEqual(packet.results, []);
    }
    const selection = { field: "functionContexts", index: 0 };
    const componentPaths = [
      ["source"],
      ["controls", 0],
      ["callBindings", 0],
      ["callBindings", 0, "target", "parameters", 0],
      ["valueSites", 0],
      ["callerBindingContexts", 0, "callers", 0, "source"],
      ["callerBindingContexts", 0, "callers", 0, "callBindings", 0],
      ["bindingValueContexts", 0],
    ];
    for (const componentPath of componentPaths) {
      await emit(recipes[2], { ...environment, selection, componentPath });
      const packet = received.at(-1);
      const original = componentPath.reduce(
        (value: any, key) => value[key],
        data.functionContexts[0],
      );
      assert.deepEqual(packet.fragment, original);
      assert.deepEqual(packet.emission, {
        ...selection,
        componentPath,
        partialRecord: true,
      });
      assert.deepEqual(packet.queryReceipt, data.queryReceipt);
      assert.equal(packet.snapshot, data.snapshot);
      assert.deepEqual(packet.results, []);
      assert.equal(packet.functionContexts, undefined);
      assert.equal(packet.selectedRecord.source.fileSha256, source.fileSha256);
    }
    assert.deepEqual(data, before);
  });
}

test("shipped emission recipe returns the complete error instead of previous evidence", async () => {
  const failure = {
    isError: true,
    content: [{ type: "text", text: "token_SYNTHETIC_original failure" }],
  };
  const saved = new Map<string, unknown>([
    ["semanticReview", { structuredContent: { inventoryId: "old" } }],
  ]);
  const received: unknown[] = [];
  await emit(recipes[0], {
    tools: {
      mcp__codex_security__query_codex_security_semantic_map: async () =>
        failure,
    },
    store: (key: string, value: unknown) => saved.set(key, value),
    text: (value: unknown) => received.push(value),
    targetPath: "/synthetic/source",
    inventoryId: "inventory",
    file: "entry",
    functionName: "run",
  });
  assert.deepEqual(received, [failure]);
  assert.equal(saved.get("semanticReview"), failure);
});
