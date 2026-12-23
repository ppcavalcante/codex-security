import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { depthCases, fixtureFiles, prepareDepthFixture } from "./fixture.mjs";
import {
  checkCitation,
  evaluateDepthReviews,
  reviewHash,
  reviewCollectionStatus,
} from "./evaluate.mjs";
import { referenceReviews } from "./reference.mjs";

const references = () => referenceReviews(depthCases, fixtureFiles);
test("twenty unresolved records after shell setup failure are an incomplete collection, not uncertainty findings", () => {
  const response = {
    reviews: depthCases.map((row) => ({
      caseId: row.id,
      conclusion: "unresolved",
      evidence: [],
    })),
  };
  assert.equal(
    reviewCollectionStatus(depthCases, response).status,
    "incomplete-no-source-evidence",
  );
  const complete = { status: "completed", blockers: [], reviews: references() };
  assert.equal(reviewCollectionStatus(depthCases, complete).complete, true);
  assert.equal(
    reviewCollectionStatus(depthCases, {
      ...complete,
      reviews: complete.reviews.map((row) => ({
        ...row,
        conclusion: "unresolved",
      })),
    }).complete,
    true,
  ); // Source-based abstention is a quality question, not a launch failure.
  assert.equal(
    reviewCollectionStatus(depthCases, {
      ...complete,
      status: "incomplete",
      blockers: ["source not read"],
    }).complete,
    false,
  );
  assert.equal(
    reviewCollectionStatus(depthCases, {
      ...complete,
      reviews: complete.reviews.slice(1),
    }).complete,
    false,
  );
  assert.equal(
    reviewCollectionStatus(depthCases, { ...complete, status: undefined })
      .complete,
    false,
  );
});
test("balanced targets contain source and neutral task instructions without the harness rubric", async () => {
  assert.equal(depthCases.length, 20);
  for (const language of ["go", "javascript", "python", "java", "php"]) {
    const rows = depthCases.filter((row) => row.language === language);
    assert.equal(rows.length, 4);
    assert.deepEqual(
      rows.map((row) => row.expected),
      ["supported", "supported", "dismissed", "unresolved"],
    );
    for (const row of rows) {
      const body = fixtureFiles[row.path]
        .split("\n")
        .slice(row.startLine - 1, row.endLine)
        .join("\n");
      assert.ok(body.includes(row.function + "("));
      assert.equal(body.match(/review[A-D]\(/gu).length, 1);
    }
  }
  const root = await mkdtemp(join(tmpdir(), "semantic-depth-"));
  try {
    await prepareDepthFixture(root);
    for (const [file, text] of Object.entries(fixtureFiles))
      assert.equal(await readFile(join(root, file), "utf8"), text);
    assert.deepEqual((await readdir(root)).sort(), [
      "TASK.md",
      "go",
      "java",
      "javascript",
      "php",
      "python",
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("correct author references remain classification and citation checks without independent validation", () => {
  const reviews = references();
  const author = reviews.map((review) => ({
    caseId: review.caseId,
    reviewer: "fixture-author",
    independent: false,
    reviewSha256: reviewHash(review),
    notes: "Author self-check, aware of the rubric.",
    conclusionCorrect: true,
    dimensions: Object.fromEntries(
      Object.keys(review.reasoning).map((dimension) => [dimension, true]),
    ),
  }));
  const metrics = evaluateDepthReviews(
    depthCases,
    reviews,
    fixtureFiles,
    author,
  );
  assert.equal(metrics.summary.classificationsMatchingRubric, 20);
  assert.equal(metrics.summary.citationsMatchingSnapshot, 20);
  assert.equal(metrics.summary.declaredReasoningComplete, 20);
  assert.equal(metrics.summary.independentlyAdjudicated, 0);
  assert.equal(metrics.summary.validatedConclusions, 0);
  for (const row of Object.values(metrics.languages)) {
    assert.equal(row.cases, 4);
    assert.equal(row.classificationsMatchingRubric, 4);
    assert.equal(row.validatedConclusions, 0);
  }
});

test("shallow claims and universal abstention expose different failures across every language", () => {
  const positive = depthCases.map((row) => ({
    caseId: row.id,
    conclusion: "supported",
    rationale: "No mapped guard.",
    evidence: [],
  }));
  const metrics = evaluateDepthReviews(depthCases, positive, fixtureFiles);
  assert.equal(metrics.summary.classificationsMatchingRubric, 10);
  assert.equal(metrics.summary.unsupportedPositiveClaims, 10);
  assert.equal(metrics.summary.citationsMatchingSnapshot, 0);
  assert.equal(metrics.summary.validatedConclusions, 0);
  const abstention = evaluateDepthReviews(
    depthCases,
    positive.map((row) => ({ ...row, conclusion: "unresolved" })),
    fixtureFiles,
  );
  assert.equal(abstention.summary.classificationsMatchingRubric, 5);
  assert.equal(abstention.summary.unresolved, 20);
  const invalid = evaluateDepthReviews(
    depthCases,
    [{ caseId: depthCases[0].id, conclusion: "safe" }],
    fixtureFiles,
  );
  assert.equal(invalid.summary.invalidConclusions, 1);
  assert.equal(invalid.summary.missingOrAmbiguous, 19);
});

test("citation checks distinguish altered text, stale source, other cases and invented locations", () => {
  const review = references()[0],
    testCase = depthCases[0],
    citation = review.evidence[0];
  assert.equal(checkCitation(citation, testCase, fixtureFiles), null);
  for (const changed of [
    { ...citation, quote: "a guard protects the operand" },
    { ...citation, fileSha256: "wrong-snapshot" },
    { ...citation, path: depthCases[4].path },
    { ...citation, path: "uncaptured.py" },
    { ...citation, startLine: 0 },
    { ...citation, endLine: citation.endLine + 1 },
    { ...citation, endLine: citation.startLine - 1 },
  ])
    assert.notEqual(checkCitation(changed, testCase, fixtureFiles), null);
  const edited = {
    ...fixtureFiles,
    [testCase.path]: fixtureFiles[testCase.path] + "\n// changed\n",
  };
  assert.notEqual(checkCitation(citation, testCase, edited), null);
  const otherCase = references()[1].evidence[0];
  assert.notEqual(checkCitation(otherCase, testCase, fixtureFiles), null);
});

test("an irrelevant explanation with exact source and the right label still needs semantic adjudication", () => {
  const review = references()[0];
  review.rationale = "The check compares the write operand.";
  review.reasoning = {
    "value-binding": "Both variables are equivalent.",
    "passing-path": "The write is unreachable.",
  };
  const adjudication = {
    caseId: review.caseId,
    reviewSha256: reviewHash(review),
    reviewer: "controlled-test-reviewer",
    independent: true,
    conclusionCorrect: true,
    dimensions: { "value-binding": false, "passing-path": false },
    notes:
      "Exact source is quoted, but independent inputs have been conflated.",
  };
  const metrics = evaluateDepthReviews(depthCases, [review], fixtureFiles, [
    adjudication,
  ]);
  assert.equal(metrics.summary.classificationsMatchingRubric, 1);
  assert.equal(metrics.summary.citationsMatchingSnapshot, 1);
  assert.equal(metrics.summary.declaredReasoningComplete, 1);
  assert.equal(metrics.summary.independentlyAdjudicated, 1);
  assert.equal(metrics.summary.validatedConclusions, 0);
});

test("adjudications bind to the exact response and passing dimensions, not just its case ID", () => {
  const review = references()[0];
  const adjudication = {
    caseId: review.caseId,
    reviewSha256: reviewHash(review),
    reviewer: "controlled-test-reviewer",
    independent: true,
    conclusionCorrect: true,
    dimensions: { "value-binding": true, "passing-path": true },
    notes: "Synthetic adjudicator input for harness verification.",
  };
  assert.equal(
    evaluateDepthReviews(depthCases, [review], fixtureFiles, [adjudication])
      .summary.validatedConclusions,
    1,
  );
  const edited = { ...review, rationale: "changed after adjudication" };
  assert.equal(
    evaluateDepthReviews(depthCases, [edited], fixtureFiles, [adjudication])
      .summary.validatedConclusions,
    0,
  );
  const noDimensions = { ...adjudication, dimensions: {} };
  assert.equal(
    evaluateDepthReviews(depthCases, [review], fixtureFiles, [noDimensions])
      .summary.validatedConclusions,
    0,
  );
});

test("missing, duplicate and foreign case records cannot inflate a balanced result", () => {
  const review = references()[0];
  const metrics = evaluateDepthReviews(
    depthCases,
    [review, review, { ...review, caseId: "another-experiment" }],
    fixtureFiles,
  );
  assert.equal(metrics.summary.cases, 20);
  assert.equal(metrics.summary.classificationsMatchingRubric, 0);
  assert.equal(metrics.summary.missingOrAmbiguous, 20);
  assert.equal(metrics.records[0].conclusion, "ambiguous");
  assert.deepEqual(metrics.unrecognizedCaseIds, ["another-experiment"]);
});
