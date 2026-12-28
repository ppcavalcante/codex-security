import assert from "node:assert/strict";
import test from "node:test";
import { observedValueEvidence } from "./evidence.mjs";

test("counts source-bound returned sites once across duplicate envelopes", () => {
  const site = { id: "v1", language: "go", kind: "return",
    source: { file: "source/go/example.go", fileSha256: "captured" }, gaps: [] };
  const reply = { inventoryId: "i", queryReceipt: { documentType: "codex-security.semantic-map-query",
    id: "q", inventoryId: "i" }, results: [], functionContexts: [{ valueSites: [site],
    bindingValueContexts: [{ bindingId: "b", reference: { file: "example.go" }, valueSites: [site] }] }] };
  const summary = observedValueEvidence([{ structuredContent: reply,
    content: [{ type: "text", text: JSON.stringify(reply) }] }]);
  assert.equal(summary.observedQueries, 1);
  assert.equal(summary.uniqueSiteIds, 1);
  assert.equal(summary.distinctSiteObservations, 1);
  assert.equal(summary.bindingValueContexts, 1);
  assert.deepEqual(summary.languages, ["go"]);
});

test("submitted args, model counts and truncated previews are not site delivery", () => {
  const summary = observedValueEvidence([{ valueSites: [{ id: "claimed" }] },
    '{"queryReceipt":{"id":"q"}, …123 chars truncated…']);
  assert.equal(summary.observedQueries, 0);
  assert.equal(summary.uniqueSiteIds, 0);
});

for (const language of ["go", "javascript", "python", "java", "php"]) {
  test(`${language}: staged declarations and later metadata preserve all observed value sites`, () => {
    const receipt = { inventoryId: "i", results: [], queryReceipt: {
      documentType: "codex-security.semantic-map-query", id: "q", inventoryId: "i" } };
    const site = (id) => ({ id, language, kind: "return",
      source: { file: `${language}/${id}`, fileSha256: "captured" }, gaps: [] });
    const first = { ...receipt, functionContexts: [{ valueSites: [site("first")] }] };
    const second = { ...receipt, results: [{ valueSites: [site("second")] }] };
    const result = observedValueEvidence([first, second, first, receipt]);
    assert.equal(result.observedQueries, 1);
    assert.equal(result.uniqueSiteIds, 2);
    assert.equal(result.contextsWithValueFields, 2);
  });
}

test("capture metadata preserves unknown values and survives later projections", async () => {
  const { observedCaptureEvidence } = await import("./evidence.mjs");
  const capture = { file: "source/java/Example.java", fileSha256: "captured", language: "java",
    capturedSourceFileCount: 3, fileListedByCompiler: null, fileBindings: null };
  const receipt = { inventoryId: "i", queryReceipt: { documentType: "codex-security.semantic-map-query",
    id: "q", inventoryId: "i" }, results: [] };
  const result = observedCaptureEvidence([
    { structuredContent: { ...receipt, functionContexts: [{ captureContext: capture }] } },
    { structuredContent: { ...receipt, functionContexts: [{ captureContext: capture }] } },
    { structuredContent: receipt }, { captureContext: capture },
  ]);
  assert.equal(result.distinctObservations, 1);
  assert.deepEqual(result.observations[0], { captureContext: capture, queryReceiptIds: ["q"] });
  assert.deepEqual(result.languages, ["java"]);
});

test("capture metadata is collected from the actual query-reply root", async () => {
  const { observedCaptureEvidence } = await import("./evidence.mjs");
  const capture = { file: "source/go/example.go", fileSha256: "captured", language: "go",
    capturedSourceFileCount: 2, fileListedByCompiler: false, fileBindings: null };
  const reply = { inventoryId: "i", queryReceipt: { documentType: "codex-security.semantic-map-query",
    id: "q", inventoryId: "i" }, results: [], captureContext: capture,
    functionContexts: [{ valueSites: [] }] };
  const result = observedCaptureEvidence([{ structuredContent: reply }]);
  assert.deepEqual(result.observations, [{ captureContext: capture, queryReceiptIds: ["q"] }]);
  assert.deepEqual(result.languages, ["go"]);
});
