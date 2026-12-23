import assert from "node:assert/strict";
import { test } from "node:test";
import { measureDepthRun } from "./measure.mjs";

const timestamp = (seconds) =>
  `2026-01-01T00:00:${String(seconds).padStart(2, "0")}.000Z`;
const event = (type, payload, seconds = 5) => ({
  type,
  payload,
  timestamp: timestamp(seconds),
});
const usage = {
  input_tokens: 100,
  cached_input_tokens: 40,
  cache_write_input_tokens: 10,
  output_tokens: 30,
  reasoning_output_tokens: 20,
  total_tokens: 130,
};
const receipt = (id, seconds = 5) =>
  event(
    "token_usage_record",
    {
      thread_id: "owner",
      response_id: id,
      turn_id: "turn",
      model: "selected-model",
      usage: { ...usage },
    },
    seconds,
  );
const measure = (events, options = {}) =>
  measureDepthRun({
    threadId: "owner",
    startedAt: timestamp(1),
    completedAt: timestamp(10),
    events: [event("session_meta", { id: "owner" }), ...events],
    ...options,
  });

test("usage deduplicates responses, excludes unrelated tasks and later turns, and keeps reasoning within output", () => {
  const first = receipt("first");
  const second = receipt("second", 7);
  second.payload.turn_token_usage = Object.fromEntries(
    Object.entries(usage).map(([field, value]) => [field, value * 2]),
  );
  const foreign = receipt("foreign");
  foreign.payload.thread_id = "other";
  const result = measure([
    first,
    first,
    foreign,
    receipt("later", 20),
    second,
    first,
    event("turn_context", {
      model: "selected-model",
      effort: "provider-effort",
    }),
  ]);
  assert.equal(result.responseCount, 2);
  assert.equal(result.tokens.input_tokens, 200);
  assert.equal(result.tokens.uncached_input_tokens, 100);
  assert.equal(result.tokens.output_tokens, 60);
  assert.equal(result.tokens.reasoning_output_tokens, 40);
  assert.equal(result.tokens.total_tokens, 260);
  assert.equal(result.turnCrossChecks[0].matches, true);
  assert.deepEqual(result.reasoningEfforts, ["provider-effort"]);
});

test("unavailable counters remain null and inconsistent turn counters stay visible", () => {
  const missing = measure([]);
  assert.equal(missing.tokens.input_tokens, null);
  assert.equal(missing.tokens.total_tokens, null);
  const partial = receipt("partial");
  delete partial.payload.usage.cached_input_tokens;
  partial.payload.turn_token_usage = { input_tokens: 999 };
  const result = measure([partial]);
  assert.equal(result.tokens.cached_input_tokens, null);
  assert.equal(result.tokens.uncached_input_tokens, null);
  assert.equal(result.turnCrossChecks[0].matches, false);
});

test("map receipts come only from returned tool envelopes and stopped runs can measure metadata without source outputs", () => {
  const queryReceipt = {
    documentType: "codex-security.semantic-map-query",
    id: "query",
    inventoryId: "inventory",
    leadIds: ["lead"],
  };
  const reply = { inventoryId: "inventory", results: [], queryReceipt };
  const call = event("response_item", {
    type: "function_call",
    name: "functions.exec",
    call_id: "call",
    arguments: JSON.stringify(reply),
  });
  const output = event("response_item", {
    type: "function_call_output",
    call_id: "call",
    output: JSON.stringify({
      structuredContent: reply,
      content: [{ type: "text", text: JSON.stringify(reply) }],
    }),
  });
  assert.equal(measure([call]).observedQueryReceipts.length, 0);
  const full = measure([call, output]);
  assert.equal(full.topLevelToolCalls, 1);
  assert.equal(full.observedQueryReceipts.length, 1);
  assert.ok(full.toolOutputUtf8Bytes > 0);
  const metadataOnly = measure([receipt("one"), call, output], {
    includeToolEvidence: false,
  });
  assert.equal(metadataOnly.responseCount, 1);
  assert.equal(metadataOnly.observedQueryReceipts, null);
  assert.equal(metadataOnly.toolOutputUtf8Bytes, null);
  assert.throws(
    () =>
      measureDepthRun({
        threadId: "wrong",
        startedAt: timestamp(1),
        completedAt: timestamp(10),
        events: [event("session_meta", { id: "owner" })],
      }),
    /does not match/,
  );
});
