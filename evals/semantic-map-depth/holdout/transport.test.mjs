import assert from "node:assert/strict";
import { test } from "node:test";
import { nativeBindingEvidence } from "./transport.mjs";

const execution = {
  threadId: "owner",
  startedUtc: "2026-01-01T00:00:00Z",
  completedUtc: "2026-01-01T00:01:00Z",
};
const owner = { type: "session_meta", payload: { id: "owner" } };
const reply = (frames) => ({
  inventoryId: "inventory",
  results: [{ callBindings: frames }],
  queryReceipt: {
    id: "query",
    inventoryId: "inventory",
    documentType: "codex-security.semantic-map-query",
  },
});
const output = (text, call_id = "call") => ({
  timestamp: "2026-01-01T00:00:30Z",
  type: "response_item",
  payload: {
    type: "custom_tool_call_output",
    call_id,
    output: [
      { type: "input_text", text: "Script completed\nOutput:\n" },
      { type: "input_text", text },
    ],
  },
});

for (const language of ["go", "javascript", "python", "java", "php"]) {
  test(`${language}: complete frame survives metadata, clipping and later projection`, () => {
    const frame = {
      id: language,
      language,
      status: "bound",
      dispatch: "static-declaration",
      receiver: "none",
      call: { file: "entry", start: 0, end: 4, fileSha256: "source" },
      arguments: [{}],
      target: {
        name: "helper",
        source: { file: "helper", fileSha256: "target" },
        parameters: [{}],
      },
      bindings: [{}],
      gaps: [],
    };
    const full = reply([frame]);
    const metadata = { ...full, results: [], emission: "metadata-only" };
    const clipped =
      "Warning: truncated output (original token count: 12000)\n" +
      JSON.stringify(full).slice(0, -20) +
      "…4096 chars truncated…";
    const result = nativeBindingEvidence(
      [
        owner,
        output(JSON.stringify(metadata)),
        output(clipped, "clipped"),
        output(
          JSON.stringify(full) +
            "\n" +
            JSON.stringify(reply([{ id: language, status: "bound" }])),
        ),
      ],
      execution,
      [
        {
          caseId: language,
          mapEvidence: [{ queryReceiptId: "query", bindingId: language }],
        },
      ],
    );
    assert.equal(result.queryReceiptCount, 1);
    assert.equal(result.uniqueBindingIds, 1);
    assert.equal(result.projectedFrameObservations.length, 1);
    assert.equal(result.recordsWithDeliveredBindingLinks, 1);
    assert.equal(result.observability.outerOutputs, 3);
    assert.deepEqual(result.observability.truncatedCallIds, ["clipped"]);
    assert.equal(result.observability.outputsWithQueryPackets, 2);
  });
}

test("visibility excludes call arguments, other execution windows and quoted terminal data", () => {
  const data = reply([]);
  const events = [
    owner,
    {
      timestamp: "2026-01-01T00:00:30Z",
      type: "response_item",
      payload: { type: "function_call", arguments: JSON.stringify(data) },
    },
    { ...output(JSON.stringify(data)), timestamp: "2025-12-31T23:59:59Z" },
    output(
      JSON.stringify({ chunk_id: "terminal", output: JSON.stringify(data) }),
    ),
    output(JSON.stringify({ arguments: data })),
  ];
  const result = nativeBindingEvidence(events, execution);
  assert.equal(result.queryReceiptCount, 0);
  assert.equal(result.observability.outerOutputs, 2);
  assert.throws(() =>
    nativeBindingEvidence(events, { ...execution, threadId: "other" }),
  );
});
