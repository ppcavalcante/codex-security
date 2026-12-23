import assert from "node:assert/strict";
import { test } from "node:test";
import { sourceHash } from "../evaluate.mjs";
import {
  blindReviewSets,
  summarizeReasoningAssessment,
  validateReasoningAssessment,
} from "./assessment.mjs";

function fixture() {
  const path = "source/go/example.go",
    source = "func run() { forward() }\n";
  const cases = [
    {
      id: "one",
      family: "go",
      language: "go",
      expected: "supported",
      requiredDimensions: ["binding"],
      evidenceScopes: [{ path, startLine: 1, endLine: 1 }],
      requiredEvidence: [{ key: "call", path, startLine: 1, endLine: 1 }],
    },
  ];
  const review = {
    caseId: "one",
    conclusion: "supported",
    rationale: "Source claim",
    reasoning: { binding: "Source argument" },
    evidence: [],
    mapEvidence: [
      { queryReceiptId: "private-query", bindingId: "private-binding" },
    ],
  };
  const { sets, mapping } = blindReviewSets([
    { slot: "fork", reviews: [review] },
  ]);
  const response = {
    status: "completed",
    caseFindings: [
      {
        caseId: "one",
        scopeClarity: "clear",
        conclusion: "supported",
        evidence: [
          {
            path,
            startLine: 1,
            endLine: 1,
            fileSha256: sourceHash(source),
            quote: source.trimEnd(),
          },
        ],
      },
    ],
    adjudications: [
      {
        reviewSet: "set-1",
        recordIndex: 0,
        caseId: "one",
        reviewSha256: sets[0].reviews[0].reviewSha256,
        obligations: ["one.conclusion", "one.binding"].map((id) => ({
          id,
          verdict: "correct",
          sourceEvidenceIndexes: [0],
        })),
        incorrectClaims: [],
      },
    ],
  };
  return {
    cases,
    sets,
    mapping,
    response,
    sources: { [path]: source },
    review,
  };
}

test("blind packets preserve semantic text, bind the original response and keep condition keys separate", () => {
  const f = fixture();
  assert.equal(f.sets[0].reviews[0].review.rationale, f.review.rationale);
  assert.equal(
    Object.hasOwn(f.sets[0].reviews[0].review, "mapEvidence"),
    false,
  );
  assert.equal(f.mapping["set-1"], "fork");
  assert.equal(f.review.mapEvidence.length, 1);
  assert.equal(
    validateReasoningAssessment(f.cases, f.sets, f.response, f.sources)
      .complete,
    true,
  );
});

test("another response hash cannot receive a frozen response's assessment", () => {
  const f = fixture();
  f.response.adjudications[0].reviewSha256 = "other";
  assert.equal(
    validateReasoningAssessment(f.cases, f.sets, f.response, f.sources)
      .complete,
    false,
  );
});

test("the judge must provide source for correct and incorrect verdicts", () => {
  const f = fixture();
  f.response.adjudications[0].obligations[0].sourceEvidenceIndexes = [];
  assert.equal(
    validateReasoningAssessment(f.cases, f.sets, f.response, f.sources)
      .complete,
    false,
  );
});

test("ambiguous questions stay unassessable and do not manufacture a quality ranking", () => {
  const f = fixture();
  f.response.caseFindings[0].scopeClarity = "ambiguous";
  assert.equal(
    validateReasoningAssessment(f.cases, f.sets, f.response, f.sources)
      .complete,
    false,
  );
  f.response.adjudications[0].obligations[0].verdict = "unassessable";
  const result = summarizeReasoningAssessment(
    f.cases,
    f.sets,
    f.response,
    f.sources,
  );
  assert.equal(result.validation.complete, true);
  assert.deepEqual(result.ambiguousCases, ["one"]);
  assert.equal(result.byReviewSet["set-1"].obligations.correct, 1);
  assert.equal(result.byReviewSet["set-1"].obligations.unassessable, 1);
});

test("source-challenged author labels are reported instead of silently rewritten", () => {
  const f = fixture();
  f.response.caseFindings[0].conclusion = "dismissed";
  const result = summarizeReasoningAssessment(
    f.cases,
    f.sets,
    f.response,
    f.sources,
  );
  assert.deepEqual(result.referenceDisagreements, ["one"]);
  assert.equal(f.cases[0].expected, "supported");
  f.response.caseFindings[0].evidence[0].quote = "invented";
  assert.equal(
    validateReasoningAssessment(f.cases, f.sets, f.response, f.sources)
      .complete,
    false,
  );
});
