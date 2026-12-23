import assert from "node:assert/strict";
import { test } from "node:test";
import type { Inventory } from "../src/semantic-maps/types.ts";
import { importSource } from "./import-module.ts";

const { queryInventory } = await importSource("src/semantic-maps/query.ts");
const families = {
  go: "go",
  javascript: "ts",
  python: "py",
  java: "java",
  php: "php",
};

for (const [language, extension] of Object.entries(families)) {
  test(`${language} focused review distinguishes captured context, compiler listing and missing facts`, () => {
    const file = `project/entry.${extension}`;
    const helper = `project/helper.${extension}`;
    const inventory = {
      id: "snapshot",
      snapshot: "hash",
      selection: { paths: ["project"] },
      files: [file, helper].map((path) => ({ path, sha256: "source-hash" })),
      points: [],
      functionSources: [],
      callBindings: [],
      compilerInputLanguages: ["go", "python"],
      compilerInputs: [
        { path: "project/go.mod", sha256: "module" },
        { path: "project/types.pyi", sha256: "stub" },
      ],
      bindingDiagnosticContexts: [
        {
          language,
          projectDiagnosticCount: 2,
          records: [
            {
              file,
              kind: "error",
              message: "Supporting declaration unavailable",
            },
            { file: helper, kind: "error", message: "Project diagnostic" },
          ],
        },
      ],
      coverage: {
        compiler: {
          languages: [language],
          bindingLanguages: [language],
          [language]: { checkedFiles: [file, helper] },
        },
      },
    } as unknown as Inventory;
    const query = { path: file, function: "entry", includeControls: true };
    const before = JSON.stringify(inventory);
    const reply = queryInventory(inventory, query);
    assert.deepEqual(reply.results, []);
    const context = reply.captureContext;
    assert.equal(context.language, language);
    assert.equal(context.capturedSourceFileCount, 2);
    assert.equal(context.fileSha256, "source-hash");
    assert.equal(context.fileListedByCompiler, true);
    assert.equal(context.bindingFactsAvailable, true);
    assert.deepEqual(context.fileBindings, {
      total: 0,
      bound: 0,
      partial: 0,
      unresolved: 0,
    });
    assert.deepEqual(context.diagnostics, {
      projectDiagnosticCount: 2,
      fileDiagnosticCount: 1,
    });
    assert.equal(
      context.capturedCompilerInputCount,
      ["go", "python"].includes(language) ? 1 : null,
    );
    // Narrow capture differs from query focus; a query must not invent omitted context.
    const narrow = queryInventory(
      { ...inventory, files: [inventory.files[0]], compilerInputs: [] },
      query,
    );
    assert.equal(narrow.captureContext.capturedSourceFileCount, 1);
    assert.equal(
      narrow.captureContext.capturedCompilerInputCount,
      ["go", "python"].includes(language) ? 0 : null,
    );
    assert.equal(JSON.stringify(inventory), before);
    assert.equal(
      queryInventory(inventory, { ...query, view: "navigation" })
        .captureContext,
      undefined,
    );
    assert.equal(
      queryInventory(inventory, { ...query, includeControls: false })
        .captureContext,
      undefined,
    );
    assert.equal(
      queryInventory(inventory, { ...query, path: `outside.${extension}` })
        .captureContext,
      undefined,
    );
    const historical = queryInventory(
      {
        ...inventory,
        coverage: {} as Inventory["coverage"],
        callBindings: undefined,
        compilerInputs: undefined,
        compilerInputLanguages: undefined,
        bindingDiagnosticContexts: undefined,
        functionSources: undefined,
      },
      query,
    ).captureContext;
    assert.equal(historical.bindingFactsAvailable, false);
    assert.equal(historical.fileBindings, null);
    assert.equal(historical.fileListedByCompiler, null);
    assert.equal(historical.compilerInputCapture, null);
    assert.equal(historical.capturedFunctionCount, null);
    assert.equal(historical.diagnostics, null);
  });
}
