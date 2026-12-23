import { semanticMapQueryReceipts } from "../../sdk/typescript/scripts/semantic-map-review-metrics.mjs";

const fields = [
  "input_tokens",
  "cached_input_tokens",
  "cache_write_input_tokens",
  "output_tokens",
  "reasoning_output_tokens",
  "total_tokens",
];
const sum = (receipts) =>
  Object.fromEntries(
    fields.map((field) => [
      field,
      receipts.length &&
      receipts.every((row) => Number.isSafeInteger(row.usage[field]))
        ? receipts.reduce((total, row) => total + row.usage[field], 0)
        : null,
    ]),
  );

/** Measure only the named new task and its execution window, never other sessions. */
export function measureDepthRun({
  threadId,
  startedAt,
  completedAt,
  events,
  includeToolEvidence = true,
}) {
  const metadata = events.find(
    (event) => event.type === "session_meta",
  )?.payload;
  if (metadata?.id !== threadId)
    throw new Error("Usage session does not match the reviewed task.");
  const start = Date.parse(startedAt),
    end = Date.parse(completedAt);
  const responses = new Map(),
    counters = new Map(),
    queries = new Map();
  const models = new Set(),
    efforts = new Set(),
    calls = new Map();
  let outputBytes = 0;
  for (const event of events) {
    const time = Date.parse(event.timestamp);
    if (!(time >= start && time <= end)) continue;
    const payload = event.payload ?? {};
    if (event.type === "turn_context") {
      if (payload.model) models.add(payload.model);
      const effort =
        payload.effort ??
        payload.model_reasoning_effort ??
        payload.reasoning_effort;
      if (typeof effort === "string") efforts.add(effort);
    }
    if (
      event.type === "token_usage_record" &&
      payload.thread_id === threadId &&
      payload.response_id &&
      !responses.has(payload.response_id)
    ) {
      responses.set(payload.response_id, {
        responseId: payload.response_id,
        turnId: payload.turn_id,
        model: payload.model,
        usage: payload.usage ?? {},
      });
      if (payload.model) models.add(payload.model);
      if (payload.turn_token_usage)
        counters.set(payload.turn_id, payload.turn_token_usage);
    }
    if (!includeToolEvidence || event.type !== "response_item") continue;
    if (["function_call", "custom_tool_call"].includes(payload.type))
      calls.set(payload.call_id, { name: payload.name });
    if (
      ["function_call_output", "custom_tool_call_output"].includes(payload.type)
    ) {
      outputBytes += Buffer.byteLength(
        typeof payload.output === "string"
          ? payload.output
          : JSON.stringify(payload.output ?? ""),
      );
      for (const receipt of semanticMapQueryReceipts(payload.output))
        queries.set(receipt.id, receipt);
    }
  }
  const receipts = [...responses.values()],
    tokens = sum(receipts);
  const uncached = [
    tokens.input_tokens,
    tokens.cached_input_tokens,
    tokens.cache_write_input_tokens,
  ];
  const turnCrossChecks = [...new Set(receipts.map((row) => row.turnId))].map(
    (turnId) => {
      const reported = counters.get(turnId),
        observed = sum(receipts.filter((row) => row.turnId === turnId));
      const comparableFields = fields.filter(
        (field) =>
          observed[field] !== null && Number.isSafeInteger(reported?.[field]),
      );
      return {
        turnId,
        comparableFields,
        matches: comparableFields.length
          ? comparableFields.every(
              (field) => observed[field] === reported[field],
            )
          : null,
      };
    },
  );
  return {
    threadId,
    wallSeconds: (end - start) / 1000,
    models: [...models],
    reasoningEfforts: [...efforts],
    responseCount: receipts.length,
    receipts,
    tokens: {
      ...tokens,
      uncached_input_tokens: uncached.every(Number.isSafeInteger)
        ? uncached[0] - uncached[1] - uncached[2]
        : null,
    },
    turnCrossChecks,
    topLevelToolCalls: includeToolEvidence ? calls.size : null,
    toolOutputUtf8Bytes: includeToolEvidence ? outputBytes : null,
    observedQueryReceipts: includeToolEvidence ? [...queries.values()] : null,
    limitations: [
      "Only this task's execution window is measured. Missing receipt fields stay null; no model dollars are inferred.",
      "Reasoning tokens are a subset of output and are not added again. Input, cached input and cache-write input retain reported accounting.",
      "Tool calls and bytes refer to outer orchestration envelopes; one call may contain several operations. Received queries do not prove review quality.",
      "Turn comparisons cover only comparable reported fields. Provider cache state and review order remain experimental limitations.",
    ],
  };
}
