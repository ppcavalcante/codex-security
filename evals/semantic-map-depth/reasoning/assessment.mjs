import { checkCitation, reviewHash } from "../evaluate.mjs";
import { validateAssessment } from "../values/validation.mjs";

export function assessmentCases(cases) {
  return cases.map((row) => ({
    ...row,
    criteria: ["conclusion", ...row.requiredDimensions].map((dimension) => ({
      id: `${row.id}.${dimension}`,
      dimension,
    })),
  }));
}

/** Caller supplies the frozen order. Keep the condition key outside judge inputs. */
export function blindReviewSets(conditions) {
  const mapping = {};
  const sets = conditions.map((condition, index) => {
    const id = `set-${index + 1}`;
    mapping[id] = condition.slot;
    return {
      id,
      reviews: condition.reviews.map((review, recordIndex) => {
        const { mapEvidence, ...semanticReview } = review;
        return {
          recordIndex,
          reviewSha256: reviewHash(review),
          review: semanticReview,
        };
      }),
    };
  });
  return { sets, mapping };
}

/** Check assessment identity and source provenance, not the judge's truthfulness. */
export function validateReasoningAssessment(cases, sets, response, sources) {
  const expected = sets.flatMap((set) =>
    set.reviews.map((row) => ({
      reviewSet: set.id,
      recordIndex: row.recordIndex,
      caseId: row.review.caseId,
      reviewSha256: row.reviewSha256,
    })),
  );
  const result = validateAssessment(assessmentCases(cases), expected, response);
  const issues = [...result.issues];
  const key = (row) =>
    JSON.stringify([row.reviewSet, row.recordIndex, row.caseId]);
  for (const row of response.adjudications ?? []) {
    const original = expected.find((item) => key(item) === key(row));
    if (row.reviewSha256 !== original?.reviewSha256)
      issues.push("assessment does not bind to reviewed response: " + key(row));
    const finding = response.caseFindings?.find(
      (item) => item.caseId === row.caseId,
    );
    for (const obligation of row.obligations ?? []) {
      if (
        !["correct", "incorrect", "omitted", "unassessable"].includes(
          obligation.verdict,
        )
      )
        issues.push("unrecognized obligation verdict: " + key(row));
      if (
        ["correct", "incorrect"].includes(obligation.verdict) &&
        !obligation.sourceEvidenceIndexes?.length
      )
        issues.push("semantic verdict lacks source references: " + key(row));
      if (
        finding?.scopeClarity === "ambiguous" &&
        obligation.id === `${row.caseId}.conclusion` &&
        obligation.verdict !== "unassessable"
      )
        issues.push("ambiguous case received a definitive grade: " + key(row));
    }
  }
  for (const finding of response.caseFindings ?? []) {
    const item = cases.find((row) => row.id === finding.caseId);
    if (!item) continue;
    if (!["clear", "ambiguous"].includes(finding.scopeClarity))
      issues.push("missing case-scope assessment: " + item.id);
    const errors = (finding.evidence ?? []).map((citation) =>
      checkCitation(citation, item, sources),
    );
    if (errors.some(Boolean))
      issues.push("assessment source citation differs: " + item.id);
    if (finding.scopeClarity === "clear") {
      for (const required of item.requiredEvidence ?? []) {
        if (
          !finding.evidence.some(
            (citation, index) =>
              errors[index] === null &&
              citation.path === required.path &&
              citation.startLine <= required.startLine &&
              citation.endLine >= required.endLine,
          )
        )
          issues.push(
            "assessment omits required source: " + item.id + ":" + required.key,
          );
      }
    }
  }
  return { complete: issues.length === 0, issues };
}

/** A separate same-model judgment remains an assessment, not human gold truth. */
export function summarizeReasoningAssessment(cases, sets, response, sources) {
  const validation = validateReasoningAssessment(
    cases,
    sets,
    response,
    sources,
  );
  const ambiguousCases = (response.caseFindings ?? [])
    .filter((row) => row.scopeClarity === "ambiguous")
    .map((row) => row.caseId);
  const referenceDisagreements = (response.caseFindings ?? [])
    .filter(
      (row) =>
        row.scopeClarity === "clear" &&
        cases.find((item) => item.id === row.caseId)?.expected !==
          row.conclusion,
    )
    .map((row) => row.caseId);
  const summaries = (rows) =>
    Object.fromEntries(
      ["correct", "incorrect", "omitted", "unassessable"].map((verdict) => [
        verdict,
        rows
          .flatMap((row) => row.obligations ?? [])
          .filter((row) => row.verdict === verdict).length,
      ]),
    );
  return {
    validation,
    ambiguousCases,
    referenceDisagreements,
    byReviewSet: validation.complete
      ? Object.fromEntries(
          sets.map((set) => {
            const rows = response.adjudications.filter(
              (row) => row.reviewSet === set.id,
            );
            return [
              set.id,
              {
                cases: rows.length,
                obligations: summaries(rows),
                byFamily: Object.fromEntries(
                  [...new Set(cases.map((row) => row.family))].map((family) => [
                    family,
                    summaries(
                      rows.filter(
                        (row) =>
                          cases.find((item) => item.id === row.caseId)
                            ?.family === family,
                      ),
                    ),
                  ]),
                ),
              },
            ];
          }),
        )
      : null,
    limitations: [
      "Source citations and record hashes verify provenance and completeness, not semantic truth or adjudicator independence.",
      "Question ambiguity and reference disagreements remain visible; preserve frozen responses and references before any correction or new study.",
      "Report same-model assessment separately from independent human validation, author rubric matching, and security effectiveness.",
    ],
  };
}
