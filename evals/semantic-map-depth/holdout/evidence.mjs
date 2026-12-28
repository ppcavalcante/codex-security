import { createHash } from "node:crypto";
const hash = (value) => createHash("sha256").update(value).digest("hex");

/** Inspect returned MCP envelopes, never submitted arguments or arbitrary log text. */
export function queryReplies(output) {
  const pending = [output],
    found = new Map();
  while (pending.length) {
    let value = pending.pop();
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        continue;
      }
    }
    if (Array.isArray(value)) {
      pending.push(...value);
      continue;
    }
    if (!value || typeof value !== "object" || value.isError === true) continue;
    if (
      value.queryReceipt?.documentType ===
        "codex-security.semantic-map-query" &&
      typeof value.queryReceipt.id === "string" &&
      value.queryReceipt.id.trim().length > 0 &&
      value.queryReceipt.inventoryId === value.inventoryId &&
      Array.isArray(value.results)
    ) {
      // Metadata and declaration packets can share a query ID. Preserve each
      // distinct packet instead of letting a later projection erase evidence.
      found.set(value.queryReceipt.id + ":" + hash(JSON.stringify(value)), value);
    }
    for (const key of ["structuredContent", "structured_content", "content"])
      if (value[key] !== undefined) pending.push(value[key]);
    if (
      ["text", "input_text"].includes(value.type) &&
      typeof value.text === "string"
    )
      pending.push(value.text);
  }
  return [...found.values()];
}

/** Counts describe delivery and declared use, not semantic correctness. */
export function summarizeBindingEvidence(replies, reviews = []) {
  const queries = new Set(replies.map((reply) => reply.queryReceipt.id));
  const observations = new Map();
  const projections = new Map();
  const deliveredByQuery = new Map();
  const projectedByQuery = new Map();
  for (const reply of replies) {
    const contexts = [
      ...reply.results,
      ...(reply.resolutionFunctionContexts ?? []),
      ...(reply.functionContexts ?? []),
    ];
    const frames = contexts.flatMap((context) => [
      ...(context.callBindings ?? []),
      ...(context.callerBindingContexts ?? []).flatMap((incoming) => [
        incoming.binding,
        ...(incoming.callers ?? []).flatMap((caller) => caller.callBindings ?? []),
      ]),
    ]);
    const queryId = reply.queryReceipt.id;
    if (!deliveredByQuery.has(queryId)) deliveredByQuery.set(queryId, new Map());
    if (!projectedByQuery.has(queryId)) projectedByQuery.set(queryId, new Set());
    for (const frame of frames) {
      // Code-mode consumers can return an ID/status preview of an original
      // frame. Missing associations are unknown, not an empty argument list.
      if (!frame?.call || !Array.isArray(frame.bindings) ||
          !Array.isArray(frame.arguments) || !Array.isArray(frame.gaps) ||
          (frame.target && (!frame.target.source || !Array.isArray(frame.target.parameters)))) {
        const key = hash(JSON.stringify(frame ?? null));
        if (!projections.has(key)) projections.set(key, {
          id: typeof frame?.id === "string" ? frame.id : null,
          received: frame ?? null,
          queryReceiptIds: [],
        });
        const projection = projections.get(key);
        if (!projection.queryReceiptIds.includes(queryId)) projection.queryReceiptIds.push(queryId);
        if (projection.id) projectedByQuery.get(queryId).add(projection.id);
        continue;
      }
      deliveredByQuery.get(queryId).set(frame.id, frame);
      const key = hash(JSON.stringify(frame));
      let record = observations.get(key);
      if (!record) {
        record = {
          id: frame.id,
          language: frame.language,
          status: frame.status,
          dispatch: frame.dispatch,
          receiver: frame.receiver,
          call: {
            file: frame.call.file,
            start: frame.call.start,
            end: frame.call.end,
            fileSha256: frame.call.fileSha256,
          },
          target: frame.target
            ? {
                name: frame.target.name,
                file: frame.target.source.file,
                fileSha256: frame.target.source.fileSha256,
              }
            : null,
          associationCount: frame.bindings.length,
          gaps: frame.gaps,
          zeroArityComplete:
            frame.status === "bound" &&
            frame.arguments.length === 0 &&
            frame.target?.parameters.length === 0,
          queryReceiptIds: [],
        };
        observations.set(key, record);
      }
      if (!record.queryReceiptIds.includes(reply.queryReceipt.id))
        record.queryReceiptIds.push(reply.queryReceipt.id);
    }
  }
  const declaredUse = reviews.map((review, recordIndex) => {
    const pairs = review.mapEvidence ?? [];
    return {
      recordIndex,
      caseId: review.caseId,
      links: pairs.map((link) => ({
        ...link,
        queryDelivered: queries.has(link.queryReceiptId),
        bindingDeliveredInQuery:
          deliveredByQuery.get(link.queryReceiptId)?.has(link.bindingId) ??
          false,
        observation: !queries.has(link.queryReceiptId)
          ? "query-unobserved"
          : deliveredByQuery.get(link.queryReceiptId)?.has(link.bindingId)
            ? "verified-query-and-binding"
              : projectedByQuery.get(link.queryReceiptId)?.has(link.bindingId)
                ? "binding-projection-observed"
                : "binding-unobserved-in-query",
      })),
    };
  });
  const rows = [...observations.values()];
  const languages = [...new Set(rows.map((row) => row.language))].sort();
  return {
    queryReceiptCount: queries.size,
    uniqueBindingIds: new Set(rows.map((row) => row.id)).size,
    distinctFrameObservations: rows.length,
    projectedFrameObservations: [...projections.values()],
    languages,
    byLanguage: Object.fromEntries(
      languages.map((language) => {
        const local = rows.filter((row) => row.language === language);
        return [
          language,
          {
            frames: local.length,
            bound: local.filter((row) => row.status === "bound").length,
            partial: local.filter((row) => row.status === "partial").length,
            unresolved: local.filter((row) => row.status === "unresolved")
              .length,
            associations: local.reduce(
              (total, row) => total + row.associationCount,
              0,
            ),
            zeroArityComplete: local.filter((row) => row.zeroArityComplete)
              .length,
          },
        ];
      }),
    ),
    frames: rows,
    declaredUse,
    recordsWithDeliveredBindingLinks: declaredUse.filter((row) =>
      row.links.some((link) => link.bindingDeliveredInQuery),
    ).length,
    recordsWithUnobservedQueryLinks: declaredUse.filter((row) =>
      row.links.some((link) => link.observation === "query-unobserved"),
    ).length,
    limitations: [
      "Frames and links describe evidence delivery and reviewer declarations. They establish neither correct interpretation nor deeper analysis quality.",
      "Compact binding projections retain their received fields separately. They do not establish full argument/association delivery or a complete zero-arity frame. Full observations survive later projections of the same query.",
      "Distinct versions of the same frame are retained separately, including scope-restricted unresolved observations. Zero associations does not mean unresolved when the target has genuine zero arity.",
      "Native outer tool replies and nested CLI MCP replies have different visibility. Report their summaries separately; do not add overlapping counts.",
      "Delivered flags mean verified in the supplied reply records. False means unobserved, not proof that the consumer did not receive the query or binding. Truncated event previews cannot establish the full runtime response.",
    ],
  };
}

export function cliBindingEvidence(events, threadId, reviews = []) {
  const owners = events.filter((event) => event.type === "thread.started");
  if (owners.length !== 1 || owners[0].thread_id !== threadId)
    throw new Error("CLI evidence does not belong to the named reviewer task.");
  const completed = events
    .filter(
      (event) =>
        event.type === "item.completed" && event.item?.type === "mcp_tool_call",
    )
    .map((event) => ({
      item: event.item,
      replies:
        event.item.status === "completed"
          ? queryReplies(event.item.result)
          : [],
    }));
  const queryEvents = completed.filter(
    ({ item, replies }) =>
      item.tool === "query_codex_security_semantic_map" || replies.length > 0,
  );
  const successful = queryEvents.filter(
    ({ item }) => item.status === "completed" && item.result?.isError !== true,
  );
  const unobserved = successful.filter(({ replies }) => replies.length === 0);
  // Codex can replace an oversized event result with a serialized text preview.
  // This is an observation about the event, not the result returned to code mode.
  const truncatedPreview = ({ item }) => {
    const result = item.result;
    return (
      result?.structured_content == null &&
      result?.structuredContent == null &&
      result?.content?.some(
        (block) =>
          block.type === "text" &&
          typeof block.text === "string" &&
          block.text.startsWith('{"content":[') &&
          /…\d+ chars truncated…/u.test(block.text),
      ) === true
    );
  };
  return {
    provenance: "owned CLI completed MCP replies",
    threadId,
    ...summarizeBindingEvidence(
      completed.flatMap(({ replies }) => replies),
      reviews,
    ),
    observability: {
      source: "CLI completion events; not a full runtime response capture",
      completedQueryEvents: queryEvents.length,
      failedQueryEvents: queryEvents.length - successful.length,
      queryEventsWithReceipts: successful.length - unobserved.length,
      queryEventsWithoutReceipts: unobserved.length,
      queryEventsWithTruncatedPreviews:
        unobserved.filter(truncatedPreview).length,
      receiptCoverage: unobserved.length
        ? "incomplete"
        : queryEvents.length
          ? "complete-for-observed-query-events"
          : "no-query-events-observed",
    },
  };
}
