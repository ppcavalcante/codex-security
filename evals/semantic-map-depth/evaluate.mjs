import { createHash } from "node:crypto";

export const sourceHash = (source) =>
  createHash("sha256").update(source).digest("hex");
export const reviewHash = (review) => sourceHash(JSON.stringify(review));
const nonempty = (value) =>
  typeof value === "string" && value.trim().length > 0;
const conclusions = ["supported", "dismissed", "unresolved"];

/** CLI completion and a full JSON array do not establish completed source review. */
export function reviewCollectionStatus(
  cases,
  response,
  { requireCaseSet = true } = {},
) {
  const reviews = response.reviews ?? [];
  const ids = new Set(reviews.map((row) => row.caseId));
  const completeSet =
    reviews.length === cases.length &&
    ids.size === cases.length &&
    cases.every((row) => ids.has(row.id));
  const sourceEvidencePresent = reviews.some((row) => row.evidence?.length > 0);
  const status =
    response.status === "incomplete"
      ? "incomplete-declared"
      : requireCaseSet && !completeSet
        ? "incomplete-record-set"
        : !sourceEvidencePresent
          ? "incomplete-no-source-evidence"
          : response.status !== "completed"
            ? "incomplete-unreported-status"
            : "completed";
  return {
    complete: status === "completed",
    status,
    returnedRecords: reviews.length,
    sourceEvidencePresent,
    expectedCaseSetComplete: completeSet,
    declaredBlockers: response.blockers ?? [],
  };
}

/** Verify citations against the supplied immutable snapshot, never live files. */
export function checkCitation(citation, testCase, sources) {
  const source = sources[citation.path];
  if (source === undefined) return "file absent from captured source";
  const scopes = testCase.evidenceScopes ?? [
    {
      path: testCase.path,
      startLine: testCase.startLine,
      endLine: testCase.endLine,
    },
  ];
  if (!scopes.some((scope) => scope.path === citation.path))
    return "citation belongs to another case file";
  if (citation.fileSha256 !== sourceHash(source))
    return "captured file hash differs";
  if (
    !Number.isInteger(citation.startLine) ||
    !Number.isInteger(citation.endLine) ||
    citation.endLine < citation.startLine ||
    !scopes.some(
      (scope) =>
        scope.path === citation.path &&
        citation.startLine >= scope.startLine &&
        citation.endLine <= scope.endLine,
    )
  )
    return "citation is outside the selected case lines";
  const quote = source
    .split("\n")
    .slice(citation.startLine - 1, citation.endLine)
    .join("\n");
  return quote === citation.quote && nonempty(quote)
    ? null
    : "quote differs from captured lines";
}

/** Classification, citation integrity, and semantic adjudication stay separate. */
export function evaluateDepthReviews(
  cases,
  reviews,
  sources,
  adjudications = [],
  {
    claimScope = "the fixture's filename operand under explicit assumptions",
  } = {},
) {
  const records = cases.map((testCase) => {
    const matching = reviews.filter((row) => row.caseId === testCase.id);
    const review = matching.length === 1 ? matching[0] : undefined;
    const citationErrors = (review?.evidence ?? [])
      .map((citation, index) => ({
        index,
        error: checkCitation(citation, testCase, sources),
      }))
      .filter((row) => row.error !== null);
    const citationsMatchSnapshot =
      Boolean(review?.evidence?.length) && citationErrors.length === 0;
    const missingDimensions = testCase.requiredDimensions.filter(
      (dimension) => !nonempty(review?.reasoning?.[dimension]),
    );
    const validCitations = (review?.evidence ?? []).filter(
      (citation) => checkCitation(citation, testCase, sources) === null,
    );
    const missingEvidence = (testCase.requiredEvidence ?? [])
      .filter(
        (required) =>
          !Array.from(
            { length: required.endLine - required.startLine + 1 },
            (_, index) => required.startLine + index,
          ).every((line) =>
            validCitations.some(
              (citation) =>
                citation.path === required.path &&
                citation.startLine <= line &&
                citation.endLine >= line,
            ),
          ),
      )
      .map((required) => required.key);
    const assessment = adjudications.filter(
      (row) => row.caseId === testCase.id,
    );
    const adjudication = assessment.length === 1 ? assessment[0] : undefined;
    const classificationCorrect = review?.conclusion === testCase.expected;
    const adjudicationProvided = Boolean(
      adjudication &&
      nonempty(adjudication.reviewer) &&
      nonempty(adjudication.notes),
    );
    const adjudicationMatchesReview = Boolean(
      review && adjudication?.reviewSha256 === reviewHash(review),
    );
    const independentlyAdjudicated =
      adjudicationProvided &&
      adjudicationMatchesReview &&
      adjudication.independent === true;
    const semanticAssessmentPassed =
      independentlyAdjudicated &&
      adjudication.conclusionCorrect === true &&
      testCase.requiredDimensions.every(
        (dimension) => adjudication.dimensions?.[dimension] === true,
      );
    return {
      caseId: testCase.id,
      language: testCase.language,
      expected: testCase.expected,
      conclusion: review
        ? conclusions.includes(review.conclusion)
          ? review.conclusion
          : "invalid"
        : matching.length
          ? "ambiguous"
          : "missing",
      reportedConclusion: review?.conclusion ?? null,
      classificationCorrect,
      citationsMatchSnapshot,
      citationErrors,
      missingDimensions,
      missingEvidence,
      rationalePresent: nonempty(review?.rationale),
      adjudicationProvided,
      adjudicationMatchesReview,
      independentlyAdjudicated,
      semanticAssessmentPassed,
      validatedConclusion: Boolean(
        classificationCorrect &&
        citationsMatchSnapshot &&
        !missingDimensions.length &&
        !missingEvidence.length &&
        nonempty(review?.rationale) &&
        semanticAssessmentPassed,
      ),
    };
  });
  const summarize = (rows) => ({
    cases: rows.length,
    classificationsMatchingRubric: rows.filter(
      (row) => row.classificationCorrect,
    ).length,
    citationsMatchingSnapshot: rows.filter((row) => row.citationsMatchSnapshot)
      .length,
    declaredReasoningComplete: rows.filter(
      (row) => !row.missingDimensions.length && row.rationalePresent,
    ).length,
    requiredEvidenceComplete: rows.filter(
      (row) => row.citationsMatchSnapshot && !row.missingEvidence.length,
    ).length,
    unresolved: rows.filter((row) => row.conclusion === "unresolved").length,
    unsupportedPositiveClaims: rows.filter(
      (row) => row.conclusion === "supported" && row.expected !== "supported",
    ).length,
    incorrectDismissals: rows.filter(
      (row) => row.conclusion === "dismissed" && row.expected !== "dismissed",
    ).length,
    missingOrAmbiguous: rows.filter((row) =>
      ["missing", "ambiguous"].includes(row.conclusion),
    ).length,
    invalidConclusions: rows.filter((row) => row.conclusion === "invalid")
      .length,
    independentlyAdjudicated: rows.filter((row) => row.independentlyAdjudicated)
      .length,
    validatedConclusions: rows.filter((row) => row.validatedConclusion).length,
    classifications: Object.fromEntries(
      conclusions.map((expected) => [
        expected,
        Object.fromEntries(
          [...conclusions, "missing", "ambiguous", "invalid"].map(
            (conclusion) => [
              conclusion,
              rows.filter(
                (row) =>
                  row.expected === expected && row.conclusion === conclusion,
              ).length,
            ],
          ),
        ),
      ]),
    ),
  });
  return {
    measurement:
      "Controlled classification against author rubrics, exact snapshot citations, and separately supplied semantic adjudications",
    summary: summarize(records),
    languages: Object.fromEntries(
      [...new Set(cases.map((row) => row.language))].map((language) => [
        language,
        summarize(records.filter((row) => row.language === language)),
      ]),
    ),
    unrecognizedCaseIds: [
      ...new Set(
        reviews
          .filter(
            (row) => !cases.some((testCase) => testCase.id === row.caseId),
          )
          .map((row) => row.caseId),
      ),
    ],
    records,
    limitations: [
      "An exact quotation proves source provenance, not that the explanation follows from it.",
      "Required reasoning fields measure declared coverage. Semantic assessments and reviewer independence are supplied attestations, not verified by this helper.",
      `Labels concern ${claimScope}, not vulnerabilities, filesystem containment, deployment impact or real-world recall.`,
      "Do not compare hand-written or scripted responses as if they were measured model runs. Token usage and time require actual run receipts.",
    ],
  };
}
