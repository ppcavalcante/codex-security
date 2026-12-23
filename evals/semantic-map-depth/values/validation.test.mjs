import assert from "node:assert/strict";
import test from "node:test";
import { sourceHash } from "../evaluate.mjs";
import { validateReviews, validateAssessment } from "./validation.mjs";

test("quote integrity is independent from a complete answer set", () => {
  const path = "source/go/example.go", text = "func example() {}\n";
  const response = { status: "completed", reviews: [{ caseId: "case", answer: "Answer",
    evidence: [{ path, fileSha256: sourceHash(text), startLine: 1, endLine: 1,
      quote: "different quote" }] }] };
  const result = validateReviews([{ id: "case", family: "go" }], response, { [path]: text });
  assert.equal(result.collectionComplete, true);
  assert.equal(result.citationErrors.length, 1);
});

test("assessment must cover every frozen obligation exactly once", () => {
  const cases = [{ id: "case", criteria: [{ id: "case.1" }, { id: "case.2" }] }];
  const expected = [{ reviewSet: "alpha", recordIndex: 0, caseId: "case" }];
  const response = { status: "completed", caseFindings: [{ caseId: "case", evidence: [{}] }],
    adjudications: [{ ...expected[0], obligations: [{ id: "case.1", sourceEvidenceIndexes: [0] },
      { id: "case.1", sourceEvidenceIndexes: [0] }], incorrectClaims: [] }] };
  assert.equal(validateAssessment(cases, expected, response).complete, false);
  response.adjudications[0].obligations[1].id = "case.2";
  assert.equal(validateAssessment(cases, expected, response).complete, true);
  response.adjudications[0].obligations[1].sourceEvidenceIndexes = [1];
  assert.equal(validateAssessment(cases, expected, response).complete, false);
});
