import { checkCitation, reviewCollectionStatus } from "../evaluate.mjs";

/** Record completeness and source integrity are separate from semantic quality. */
export function validateReviews(cases, response, sources) {
  const collection = reviewCollectionStatus(cases, response);
  const records = (response.reviews ?? []).map(review => {
    const item = cases.find(row => row.id === review.caseId);
    const scopes = item ? Object.entries(sources)
      .filter(([path]) => path.startsWith(`source/${item.family}/`))
      .map(([path, text]) => ({ path, startLine: 1, endLine: text.split("\n").length })) : [];
    return { caseId: review.caseId,
      sourcePresent: Boolean(review.answer?.trim() && review.evidence?.length),
      citations: (review.evidence ?? []).map((citation, index) => ({ index,
        error: checkCitation(citation, { evidenceScopes: scopes }, sources) })) };
  });
  return { collectionComplete: collection.complete && records.every(row => row.sourcePresent),
    collection, records, citationCount: records.reduce((n, row) => n + row.citations.length, 0),
    citationErrors: records.flatMap(row => row.citations.filter(c => c.error !== null)
      .map(c => ({ caseId: row.caseId, ...c }))) };
}

export function validateAssessment(cases, expected, response) {
  const key = row => JSON.stringify([row.reviewSet, row.recordIndex, row.caseId]);
  const rows = response.adjudications ?? [];
  const findings = response.caseFindings ?? [];
  const issues = [];
  if (response.status !== "completed") issues.push("assessment not completed");
  if (rows.length !== expected.length || new Set(rows.map(key)).size !== expected.length ||
      !expected.every(row => rows.some(actual => key(actual) === key(row)))) {
    issues.push("assessment record set differs");
  }
  if (findings.length !== cases.length || new Set(findings.map(row => row.caseId)).size !== cases.length ||
      !cases.every(row => findings.some(f => f.caseId === row.id && f.evidence?.length))) {
    issues.push("source findings missing or duplicated");
  }
  for (const row of rows) {
    const item = cases.find(c => c.id === row.caseId);
    const ids = (row.obligations ?? []).map(o => o.id);
    if (!item || ids.length !== item.criteria.length || new Set(ids).size !== ids.length ||
        !item.criteria.every(c => ids.includes(c.id))) issues.push("obligation set differs: " + key(row));
    const finding = findings.find(f => f.caseId === row.caseId);
    for (const claim of [...(row.obligations ?? []), ...(row.incorrectClaims ?? [])]) {
      if (!(claim.sourceEvidenceIndexes ?? []).every(i => Number.isInteger(i) && i >= 0 &&
          i < (finding?.evidence?.length ?? 0))) issues.push("invalid source evidence index: " + key(row));
    }
  }
  return { complete: issues.length === 0, issues };
}
