import assert from "node:assert/strict";
import { test } from "node:test";
import {
  queryReplies,
  summarizeBindingEvidence,
  cliBindingEvidence,
} from "./evidence.mjs";
const frame = (language) => ({
  schemaVersion: 1,
  id: language + "-call",
  language,
  status: "bound",
  dispatch: "static-declaration",
  receiver: "none",
  call: { file: language + "/entry", start: 12, end: 20, fileSha256: "caller" },
  arguments: [{}],
  target: {
    name: "transfer",
    source: { file: language + "/helper", fileSha256: "callee" },
    parameters: [{}],
  },
  bindings: [{}],
  gaps: [],
});
const reply = (rows, id = "query") => ({
  inventoryId: "inventory",
  results: [],
  resolutionFunctionContexts: [{ callBindings: rows }],
  queryReceipt: {
    documentType: "codex-security.semantic-map-query",
    id,
    inventoryId: "inventory",
  },
});
test("compact binding projections stay unknown and do not replace full observations", () => {
  const compact = { id: "go-call", status: "bound" };
  const review = [{ caseId: "operation", mapEvidence: [{ queryReceiptId: "query", bindingId: "go-call" }] }];
  const projected = summarizeBindingEvidence([reply([compact])], review);
  assert.equal(projected.uniqueBindingIds, 0);
  assert.equal(projected.projectedFrameObservations.length, 1);
  assert.deepEqual(projected.projectedFrameObservations[0].received, compact);
  assert.equal(projected.declaredUse[0].links[0].observation, "binding-projection-observed");
  assert.equal(projected.declaredUse[0].links[0].bindingDeliveredInQuery, false);
  const both = summarizeBindingEvidence([reply([frame("go")]), reply([compact])], review);
  assert.equal(both.queryReceiptCount, 1);
  assert.equal(both.uniqueBindingIds, 1);
  assert.equal(both.recordsWithDeliveredBindingLinks, 1);
  assert.equal(both.frames[0].zeroArityComplete, false);
});
for (const language of ["go", "javascript", "python", "java", "php"]) {
  test(`${language} returned binding delivery deduplicates envelopes and links actual query/frame pairs`, () => {
    const result = reply([frame(language)]);
    const envelopes = {
      structured_content: result,
      content: [{ type: "text", text: JSON.stringify(result) }],
    };
    const found = queryReplies(envelopes);
    assert.equal(found.length, 1);
    const summary = summarizeBindingEvidence(
      [...found, ...found],
      [
        {
          caseId: language + "-operation",
          mapEvidence: [
            { queryReceiptId: "query", bindingId: language + "-call" },
            { queryReceiptId: "missing", bindingId: language + "-call" },
            { queryReceiptId: "query", bindingId: "invented" },
          ],
        },
      ],
    );
    assert.equal(summary.uniqueBindingIds, 1);
    assert.equal(summary.byLanguage[language].associations, 1);
    assert.equal(summary.recordsWithDeliveredBindingLinks, 1);
    assert.deepEqual(
      summary.declaredUse[0].links.map((row) => row.bindingDeliveredInQuery),
      [true, false, false],
    );
    assert.equal(queryReplies({ arguments: JSON.stringify(result) }).length, 0);
    assert.equal(queryReplies({ ...envelopes, isError: true }).length, 0);
    assert.equal(
      queryReplies({ ...result, inventoryId: "different" }).length,
      0,
    );
    assert.equal(
      queryReplies({
        ...result,
        queryReceipt: { ...result.queryReceipt, id: undefined },
      }).length,
      0,
    );
  });
}

for (const language of ["go", "javascript", "python", "java", "php"]) {
  test(`${language} truncated CLI previews leave query links unobserved, without claiming failed runtime delivery`, () => {
    const result = reply([frame(language)]);
    const serialized = JSON.stringify({
      content: [{ type: "text", text: JSON.stringify(result) }],
      structuredContent: result,
    });
    const preview = {
      content: [
        {
          type: "text",
          text:
            serialized.slice(0, 100) +
            "…4096 chars truncated…" +
            serialized.slice(-100),
        },
      ],
      structured_content: null,
    };
    const events = [
      { type: "thread.started", thread_id: "owner" },
      {
        type: "item.completed",
        item: {
          type: "mcp_tool_call",
          tool: "query_codex_security_semantic_map",
          status: "completed",
          arguments: result,
          result: preview,
        },
      },
    ];
    const summary = cliBindingEvidence(events, "owner", [
      {
        caseId: language,
        mapEvidence: [
          { queryReceiptId: "query", bindingId: language + "-call" },
        ],
      },
    ]);
    assert.equal(summary.queryReceiptCount, 0);
    assert.equal(summary.uniqueBindingIds, 0);
    assert.equal(summary.recordsWithDeliveredBindingLinks, 0);
    assert.equal(summary.recordsWithUnobservedQueryLinks, 1);
    assert.equal(
      summary.declaredUse[0].links[0].observation,
      "query-unobserved",
    );
    assert.equal(summary.observability.queryEventsWithTruncatedPreviews, 1);
    assert.equal(summary.observability.queryEventsWithoutReceipts, 1);
    assert.equal(summary.observability.failedQueryEvents, 0);
    assert.equal(summary.observability.receiptCoverage, "incomplete");

    events[1].item.result = { structured_content: result };
    const complete = cliBindingEvidence(events, "owner");
    assert.equal(complete.queryReceiptCount, 1);
    assert.equal(complete.observability.queryEventsWithTruncatedPreviews, 0);
    assert.equal(
      complete.observability.receiptCoverage,
      "complete-for-observed-query-events",
    );
  });
}

test("CLI preview accounting distinguishes query errors, unobservable text and unrelated tools", () => {
  const item = {
    type: "mcp_tool_call",
    tool: "query_codex_security_semantic_map",
    status: "completed",
    result: {
      content: [{ type: "text", text: "ordinary output without a receipt" }],
    },
  };
  const result = reply([frame("go")]);
  const events = [
    { type: "thread.started", thread_id: "owner" },
    { type: "item.completed", item },
    { type: "item.completed", item: { ...item, status: "failed" } },
    {
      type: "item.completed",
      item: { ...item, result: { ...item.result, isError: true } },
    },
    { type: "item.completed", item: { ...item, tool: "unrelated_tool" } },
    {
      type: "item.completed",
      item: {
        ...item,
        result: {
          structured_content: result,
          content: [
            { type: "text", text: '{"content":["…4096 chars truncated…"]}' },
          ],
        },
      },
    },
  ];
  const summary = cliBindingEvidence(events, "owner", [
    {
      caseId: "go",
      mapEvidence: [{ queryReceiptId: "query", bindingId: "absent" }],
    },
  ]);
  assert.equal(summary.observability.completedQueryEvents, 4);
  assert.equal(summary.observability.failedQueryEvents, 2);
  assert.equal(summary.observability.queryEventsWithReceipts, 1);
  assert.equal(summary.observability.queryEventsWithoutReceipts, 1);
  assert.equal(summary.observability.queryEventsWithTruncatedPreviews, 0);
  assert.equal(
    summary.declaredUse[0].links[0].observation,
    "binding-unobserved-in-query",
  );
  assert.equal(summary.recordsWithUnobservedQueryLinks, 0);
});
test("complete zero arity and off-scope partial observations are not collapsed by frame ID", () => {
  const full = frame("go");
  full.arguments = [];
  full.target.parameters = [];
  full.bindings = [];
  const scoped = {
    ...full,
    target: null,
    status: "unresolved",
    receiver: "unresolved",
    dispatch: "unresolved",
    gaps: ["callee-declaration-outside-scope"],
  };
  const summary = summarizeBindingEvidence([
    reply([full]),
    reply([scoped], "scoped"),
  ]);
  assert.equal(summary.uniqueBindingIds, 1);
  assert.equal(summary.distinctFrameObservations, 2);
  assert.equal(summary.byLanguage.go.bound, 1);
  assert.equal(summary.byLanguage.go.unresolved, 1);
  assert.equal(summary.byLanguage.go.zeroArityComplete, 1);
});
test("CLI binding evidence verifies ownership and ignores submitted, failed and unrelated items", () => {
  const result = reply([frame("python")]);
  const item = {
    type: "mcp_tool_call",
    status: "completed",
    result: { structuredContent: result },
  };
  const events = [
    { type: "thread.started", thread_id: "owner" },
    { type: "item.started", item },
    { type: "item.completed", item: { ...item, status: "failed" } },
    { type: "item.completed", item: { type: "command_execution", result } },
    { type: "item.completed", item },
  ];
  assert.equal(cliBindingEvidence(events, "owner").queryReceiptCount, 1);
  assert.throws(() => cliBindingEvidence(events, "other"), /named reviewer/);
});

test("helper-only caller frames and their local substitutions are measured as delivered evidence", () => {
  const incoming = frame("go"),
    local = { ...frame("go"), id: "go-substitution" };
  const result = reply([]);
  result.resolutionFunctionContexts[0].callerBindingContexts = [
    { binding: incoming, callers: [{ callBindings: [incoming, local] }] },
  ];
  const summary = summarizeBindingEvidence(
    [result],
    [
      {
        caseId: "operation",
        mapEvidence: [{ queryReceiptId: "query", bindingId: local.id }],
      },
    ],
  );
  assert.equal(summary.uniqueBindingIds, 2);
  assert.equal(summary.byLanguage.go.associations, 2);
  assert.equal(summary.recordsWithDeliveredBindingLinks, 1);
});

for (const language of ["go", "javascript", "python", "java", "php"]) {
  test(`${language} helper declaration replies count delivered frames without primary API results`, () => {
    const result = reply([]);
    delete result.resolutionFunctionContexts;
    result.functionContexts = [{ callBindings: [frame(language)] }];
    const summary = summarizeBindingEvidence(
      queryReplies({ structuredContent: result }),
      [
        {
          caseId: "helper",
          mapEvidence: [
            { queryReceiptId: "query", bindingId: language + "-call" },
          ],
        },
      ],
    );
    assert.equal(summary.uniqueBindingIds, 1);
    assert.equal(summary.byLanguage[language].bound, 1);
    assert.equal(summary.recordsWithDeliveredBindingLinks, 1);
  });
}
