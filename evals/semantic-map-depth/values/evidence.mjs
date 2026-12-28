import { queryReplies } from "../holdout/evidence.mjs";

/** Observed returned syntax records, never inferred from requests or model prose. */
export function observedValueEvidence(outputs) {
  // Several declarations, followed by metadata, can share one query receipt.
  const replies = new Map(outputs.flatMap(queryReplies).map(reply => [JSON.stringify(reply), reply]));
  const sites = new Map(), bindings = new Set();
  let contextsWithValueFields = 0;
  for (const reply of replies.values()) {
    const pending = [...reply.results, ...(reply.functionContexts ?? []),
      ...(reply.resolutionFunctionContexts ?? [])];
    while (pending.length) {
      const context = pending.pop();
      if (!context || typeof context !== "object") continue;
      if (Array.isArray(context.valueSites)) contextsWithValueFields++;
      for (const site of context.valueSites ?? []) {
        // A projected count or an identifier alone does not establish a captured site.
        if (typeof site.id !== "string" || typeof site.language !== "string" ||
            !site.source?.file || !site.source?.fileSha256) continue;
        const key = JSON.stringify(site);
        if (!sites.has(key)) sites.set(key, { site, queryReceiptIds: new Set() });
        sites.get(key).queryReceiptIds.add(reply.queryReceipt.id);
      }
      for (const binding of context.bindingValueContexts ?? []) {
        bindings.add(JSON.stringify([binding.bindingId, binding.reference]));
        pending.push(binding);
      }
      for (const incoming of context.callerBindingContexts ?? []) pending.push(...(incoming.callers ?? []));
    }
  }
  const rows = [...sites.values()].map(({ site, queryReceiptIds }) => ({ ...site,
    queryReceiptIds: [...queryReceiptIds] }));
  const languages = [...new Set(rows.map(site => site.language))].sort();
  return { observedQueries: new Set([...replies.values()].map(reply => reply.queryReceipt.id)).size, contextsWithValueFields,
    distinctSiteObservations: rows.length, uniqueSiteIds: new Set(rows.map(site => site.id)).size,
    bindingValueContexts: bindings.size, languages,
    byLanguage: Object.fromEntries(languages.map(language => [language, {
      assignments: rows.filter(site => site.language === language && site.kind === "assignment").length,
      returns: rows.filter(site => site.language === language && site.kind === "return").length,
    }])), sites: rows,
    limitation: "Observed syntax delivery does not establish alias identity, data flow, correct interpretation or improved quality. Zero observations can reflect incomplete event visibility." };
}

/** Retain capture metadata actually returned with a source-bound query context. */
export function observedCaptureEvidence(outputs) {
  const observations = new Map();
  for (const reply of outputs.flatMap(queryReplies)) {
    const pending = [reply, ...reply.results, ...(reply.functionContexts ?? []),
      ...(reply.resolutionFunctionContexts ?? [])];
    while (pending.length) {
      const context = pending.pop();
      if (!context || typeof context !== "object") continue;
      const capture = context.captureContext;
      if (capture && typeof capture.file === "string" &&
          typeof capture.fileSha256 === "string" && typeof capture.language === "string") {
        const key = JSON.stringify(capture);
        if (!observations.has(key)) observations.set(key,
          { captureContext: capture, queryReceiptIds: new Set() });
        observations.get(key).queryReceiptIds.add(reply.queryReceipt.id);
      }
      pending.push(...(context.bindingValueContexts ?? []));
      for (const incoming of context.callerBindingContexts ?? []) pending.push(...(incoming.callers ?? []));
    }
  }
  const rows = [...observations.values()].map(({ captureContext, queryReceiptIds }) =>
    ({ captureContext, queryReceiptIds: [...queryReceiptIds] }));
  return { distinctObservations: rows.length,
    languages: [...new Set(rows.map(row => row.captureContext.language))].sort(), observations: rows,
    limitation: "Returned capture metadata describes scope and recorded coverage; it does not prove complete resolution or improved reasoning. Missing observations can reflect output projection." };
}
