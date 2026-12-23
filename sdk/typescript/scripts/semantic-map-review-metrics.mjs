// Measurements for the local comparison helper; no scan writes or model calls.
const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => typeof value === "string" && value.trim().length > 0;

/** Pair the context's own tool reply, following yielded exec cells when needed. */
export function semanticMapContextTiming(calls, outputs) {
  const begin = calls.find((call) =>
    /tools\.[\w]*get_codex_security_scan_context\s*\(/u.test(call.input),
  );
  if (!begin) return null;
  let call = begin;
  const visited = new Set();
  while (call && !visited.has(call.callId)) {
    visited.add(call.callId);
    const reply = outputs.find(
      (output) =>
        output.threadId === call.threadId && output.callId === call.callId,
    );
    if (!reply) return null;
    const cell = /Script running with cell ID ([\w-]+)/u.exec(reply.output);
    if (!cell)
      return {
        seconds: (reply.time - begin.time) / 1000,
        outputUtf8Bytes: Buffer.byteLength(reply.output),
      };
    call = calls.find((candidate) => {
      if (
        candidate.threadId !== begin.threadId ||
        candidate.name !== "wait" ||
        candidate.time < reply.time ||
        visited.has(candidate.callId)
      )
        return false;
      try {
        return JSON.parse(candidate.input).cell_id === cell[1];
      } catch {
        return false;
      }
    });
  }
  return null;
}

/** Inspect tool response envelopes, never source excerpts or query arguments. */
export function semanticMapQueryReceipts(output) {
  const pending = [output],
    receipts = new Map();
  while (pending.length) {
    let value = pending.pop();
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        continue; // Ordinary tool text or a truncated response is not a receipt.
      }
    }
    if (Array.isArray(value)) {
      for (const item of value) pending.push(item);
      continue;
    }
    if (!object(value)) continue;
    const receipt = value.queryReceipt;
    if (
      object(receipt) &&
      receipt.documentType === "codex-security.semantic-map-query" &&
      text(receipt.id) &&
      receipt.inventoryId === value.inventoryId &&
      Array.isArray(value.results)
    )
      receipts.set(receipt.id, receipt);
    if (value.structuredContent !== undefined)
      pending.push(value.structuredContent);
    if (Array.isArray(value.content)) pending.push(value.content);
    if (
      ["text", "input_text"].includes(value.type) &&
      typeof value.text === "string"
    )
      pending.push(value.text);
  }
  return [...receipts.values()];
}

export function semanticMapReviewMetrics(review, observedReceipts, findings) {
  const receipts = new Map(
    observedReceipts.map((receipt) => [receipt.id, receipt]),
  );
  const findingRules = new Set(list(findings).map((finding) => finding.ruleId));
  const records = list(review?.surfaces).filter((surface) =>
    object(surface.semanticMap),
  );
  const selected = new Set();
  const linkedRules = new Set();
  /** @type {Record<string, number>} */
  const dispositionRecordCounts = {};
  const details = records.map((surface) => {
    const trail = surface.semanticMap;
    if (text(trail.inventoryId) && text(trail.leadId))
      selected.add(JSON.stringify([trail.inventoryId, trail.leadId]));
    const linkedQueryIds = [...new Set(list(trail.queryIds))].filter((id) => {
      const receipt = receipts.get(id);
      return (
        receipt?.inventoryId === trail.inventoryId &&
        list(receipt.leadIds).includes(trail.leadId)
      );
    });
    const hasSourceEvidence = list(trail.evidence).some(
      (site) =>
        object(site) &&
        text(site.path) &&
        Number.isInteger(site.startLine) &&
        site.startLine > 0 &&
        ["source", "sink", "caller"].includes(site.role) &&
        text(site.explanation),
    );
    const hasControlAssessment = text(trail.controls);
    const findingRuleIds = [...new Set(list(trail.findingRuleIds))].filter(
      (id) => findingRules.has(id),
    );
    if (surface.disposition === "reported")
      for (const id of findingRuleIds) linkedRules.add(id);
    const missing = [];
    if (!text(trail.inventoryId) || !text(trail.leadId))
      missing.push("lead identity");
    if (!linkedQueryIds.length)
      missing.push("observed query returning this lead");
    if (!hasSourceEvidence) missing.push("reviewer-declared source evidence");
    if (!hasControlAssessment) missing.push("control assessment");
    if (!text(surface.notes)) missing.push("decision reason");
    if (surface.disposition === "reported" && !findingRuleIds.length)
      missing.push("link to a final finding");
    dispositionRecordCounts[surface.disposition] =
      (dispositionRecordCounts[surface.disposition] ?? 0) + 1;
    return {
      surfaceId: surface.surfaceId,
      inventoryId: trail.inventoryId,
      leadId: trail.leadId,
      disposition: surface.disposition,
      linkedQueryIds,
      hasSourceEvidence,
      hasControlAssessment,
      findingRuleIds,
      missing,
      complete:
        missing.length === 0 && surface.disposition !== "needs_follow_up",
    };
  });
  return {
    measurement:
      "delivered query receipts plus reviewer-declared canonical review records",
    observedQueryReceipts: receipts.size,
    queryReceipts: [...receipts.values()],
    queryReceiptCoverage: receipts.size
      ? "recovered receipts only; unavailable or truncated responses may be missing"
      : "no receipts recovered; query usage is unavailable, including for older plugins",
    observedScopedQueryReceipts: [...receipts.values()].filter(
      (receipt) => text(receipt.query?.path) || text(receipt.query?.function),
    ).length,
    selectedLeadReferences: selected.size,
    reviewRecords: records.length,
    recordsWithObservedQueries: details.filter(
      (row) => row.linkedQueryIds.length,
    ).length,
    recordsWithSourceEvidence: details.filter((row) => row.hasSourceEvidence)
      .length,
    recordsWithControlAssessments: details.filter(
      (row) => row.hasControlAssessment,
    ).length,
    completeRecords: details.filter((row) => row.complete).length,
    dispositionRecordCounts,
    linkedFinalFindingRuleIds: [...linkedRules],
    records: details,
    limitations: [
      "Delivered query results do not prove source was read or understood.",
      "Evidence, control assessments and dispositions are reviewer declarations, not independently validated quality scores.",
      "Selected lead references are deduplicated; record counts retain separate reviewer observations.",
    ],
  };
}
