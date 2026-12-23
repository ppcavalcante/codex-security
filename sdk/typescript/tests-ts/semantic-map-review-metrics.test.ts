import { expect, test } from "bun:test";
import {
  semanticMapQueryReceipts,
  semanticMapReviewMetrics,
  semanticMapContextTiming,
} from "../scripts/semantic-map-review-metrics.mjs";

test("context timing pairs the pending reply instead of a later ready inventory or another thread", () => {
  const call = {
    threadId: "owner",
    callId: "context",
    time: 1000,
    name: "exec",
    input:
      'text(await tools.mcp__security__get_codex_security_scan_context({scanId:"scan"}));',
  };
  const outputs = [
    {
      threadId: "other",
      callId: "context",
      time: 1100,
      output: "another thread",
    },
    {
      threadId: "owner",
      callId: "context",
      time: 1294,
      output: '{"status":"preparing","preparationId":"prep"}',
    },
    {
      threadId: "owner",
      callId: "status",
      time: 250000,
      output: '{"status":"ready","inventoryId":"saved"}',
    },
  ];
  expect(semanticMapContextTiming([call], outputs)).toEqual({
    seconds: 0.294,
    outputUtf8Bytes: Buffer.byteLength(outputs[1]!.output),
  });
  expect(semanticMapContextTiming([call], [])).toBeNull();
});

test("context timing follows only waits for its yielded exec cell", () => {
  const calls = [
    {
      threadId: "owner",
      callId: "context",
      time: 1000,
      name: "exec",
      input: "text(await tools.get_codex_security_scan_context({}));",
    },
    {
      threadId: "owner",
      callId: "unrelated",
      time: 3000,
      name: "wait",
      input: '{"cell_id":"other"}',
    },
    {
      threadId: "owner",
      callId: "poll",
      time: 4000,
      name: "wait",
      input: '{"cell_id":"cell-1"}',
    },
    {
      threadId: "owner",
      callId: "finish",
      time: 6000,
      name: "wait",
      input: '{"cell_id":"cell-1"}',
    },
  ];
  const outputs = [
    {
      threadId: "owner",
      callId: "context",
      time: 2000,
      output: "Script running with cell ID cell-1",
    },
    {
      threadId: "owner",
      callId: "unrelated",
      time: 3500,
      output: "Script completed",
    },
    {
      threadId: "owner",
      callId: "poll",
      time: 5000,
      output: "Script running with cell ID cell-1",
    },
    {
      threadId: "owner",
      callId: "finish",
      time: 9000,
      output: '{"semanticMap":{"inventoryId":"saved"}}',
    },
  ];
  expect(semanticMapContextTiming(calls, outputs)?.seconds).toBe(8);
  expect(semanticMapContextTiming(calls, outputs.slice(0, -1))).toBeNull();
});

const receipt = {
  documentType: "codex-security.semantic-map-query",
  id: "query-one",
  inventoryId: "inventory-one",
  query: { kind: "source-sink", path: "src/handler.ts", function: "handle" },
  leadIds: ["lead-one"],
};
const result = {
  inventoryId: "inventory-one",
  queryReceipt: receipt,
  results: [],
};
const surface = {
  surfaceId: "surface-one",
  disposition: "reported",
  notes:
    "The request value reaches the command operation without the required check.",
  semanticMap: {
    inventoryId: "inventory-one",
    leadId: "lead-one",
    queryIds: ["query-one"],
    evidence: [
      {
        path: "src/handler.ts",
        startLine: 10,
        role: "sink",
        explanation: "Request value passed to the command operation.",
      },
    ],
    controls:
      "The middleware checks authentication; the command input has no allowlist.",
    findingRuleIds: ["command-input"],
  },
};

test("query receipts survive native envelopes without counting duplicate content or source excerpts", () => {
  const output = [
    {
      type: "text",
      text: JSON.stringify({
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: result,
      }),
    },
  ];
  expect(semanticMapQueryReceipts(output)).toEqual([receipt]);
  expect(
    semanticMapQueryReceipts([
      { type: "input_text", text: "Script completed\nWall time 0.1s\nOutput:" },
      { type: "input_text", text: JSON.stringify(result) },
      ...output,
    ]),
  ).toEqual([receipt]);
  expect(
    semanticMapQueryReceipts({ results: [{ code: JSON.stringify(result) }] }),
  ).toEqual([]);
  expect(
    semanticMapQueryReceipts(JSON.stringify({ arguments: result })),
  ).toEqual([]);
  expect(semanticMapQueryReceipts('{"queryReceipt":')).toEqual([]);
});

test("review metrics distinguish delivered queries, declared evidence, controls, and final findings", () => {
  const metrics = semanticMapReviewMetrics(
    { surfaces: [surface] },
    [receipt, receipt],
    [{ ruleId: "command-input" }],
  );
  expect(metrics.observedQueryReceipts).toBe(1);
  expect(metrics.observedScopedQueryReceipts).toBe(1);
  expect(metrics.selectedLeadReferences).toBe(1);
  expect(metrics.recordsWithObservedQueries).toBe(1);
  expect(metrics.completeRecords).toBe(1);
  expect(metrics.linkedFinalFindingRuleIds).toEqual(["command-input"]);
  const missing = semanticMapReviewMetrics(
    { surfaces: [surface] },
    [{ ...receipt, inventoryId: "different-inventory" }],
    [],
  );
  expect(missing.recordsWithObservedQueries).toBe(0);
  expect(missing.completeRecords).toBe(0);
  expect(missing.records[0]?.missing).toContain("link to a final finding");
  const otherLead = semanticMapReviewMetrics(
    { surfaces: [surface] },
    [{ ...receipt, leadIds: ["other-lead"] }],
    [],
  );
  expect(otherLead.recordsWithObservedQueries).toBe(0);
});

test("unresolved observations and older scans do not become completed map investigations", () => {
  const partial = {
    ...surface,
    disposition: "needs_follow_up",
    semanticMap: { ...surface.semanticMap, evidence: [], controls: "" },
  };
  const metrics = semanticMapReviewMetrics(
    { surfaces: [surface, partial] },
    [receipt],
    [{ ruleId: "command-input" }],
  );
  expect(metrics.selectedLeadReferences).toBe(1);
  expect(metrics.reviewRecords).toBe(2);
  expect(metrics.completeRecords).toBe(1);
  expect(metrics.dispositionRecordCounts["needs_follow_up"]).toBe(1);
  const historical = semanticMapReviewMetrics(undefined, [], []);
  expect(historical.queryReceiptCoverage).toContain("unavailable");
  expect(historical.completeRecords).toBe(0);
});
