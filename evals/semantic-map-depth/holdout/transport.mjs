import assert from "node:assert/strict";
import { queryReplies, summarizeBindingEvidence } from "./evidence.mjs";

/** Parse complete returned JSON records, never reconstruct a clipped packet. */
function packets(text) {
  try {
    return queryReplies(JSON.parse(text));
  } catch {
    return text.split("\n").flatMap((line) => {
      try {
        return queryReplies(JSON.parse(line));
      } catch {
        return [];
      }
    });
  }
}

/** Native outer replies describe model visibility, separately from MCP execution. */
export function nativeBindingEvidence(events, execution, reviews = []) {
  const owners = events.filter((event) => event.type === "session_meta");
  assert.equal(owners.length, 1);
  assert.equal(owners[0].payload.id, execution.threadId);
  const start = Date.parse(execution.startedUtc);
  const end = Date.parse(execution.completedUtc);
  const outputs = events.filter(
    (event) =>
      event.type === "response_item" &&
      Date.parse(event.timestamp) >= start &&
      Date.parse(event.timestamp) <= end &&
      ["function_call_output", "custom_tool_call_output"].includes(
        event.payload?.type,
      ),
  );
  const records = outputs.map((event) => {
    const output = event.payload.output;
    const texts =
      typeof output === "string"
        ? [output]
        : Array.isArray(output)
          ? output
              .filter((block) => ["text", "input_text"].includes(block?.type))
              .map((block) => block.text)
          : [];
    return {
      callId: event.payload.call_id,
      truncated: texts.some((text) =>
        /^Warning: truncated output \(original token count: \d+\)/m.test(text),
      ),
      replies: texts.flatMap(packets),
    };
  });
  return {
    provenance: "owned native outer tool replies in the task execution window",
    threadId: execution.threadId,
    ...summarizeBindingEvidence(
      records.flatMap((record) => record.replies),
      reviews,
    ),
    observability: {
      outerOutputs: outputs.length,
      truncatedOuterOutputs: records.filter((record) => record.truncated)
        .length,
      outputsWithQueryPackets: records.filter((record) => record.replies.length)
        .length,
      truncatedCallIds: records
        .filter((record) => record.truncated)
        .map((record) => record.callId),
      limitations: [
        "Only complete parseable returned JSON packets count. Clipped JSON, arguments, identifiers in prose and source/terminal output strings are not reconstructed as query replies.",
        "A metadata packet or compact projection does not establish full frame delivery. Later complete packets remain separate observations of the same query.",
        "Outer visibility and direct MCP execution can overlap; do not sum their counts. Neither establishes correct interpretation or analysis quality.",
      ],
    },
  };
}
