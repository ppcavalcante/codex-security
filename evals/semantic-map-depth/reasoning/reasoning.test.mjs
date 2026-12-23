import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkCitation, sourceHash } from "../evaluate.mjs";
import { evaluateReasoningReviews } from "./evaluate.mjs";
import {
  authorReferenceReviews,
  families,
  prepareReasoningFixture,
  reasoningCases,
  sourceFiles,
} from "./fixture.mjs";

test("equal family coverage includes both JS and TS without doubling their family weight", () => {
  assert.equal(reasoningCases.length, 20);
  assert.equal(new Set(reasoningCases.map((row) => row.id)).size, 20);
  for (const family of families) {
    const rows = reasoningCases.filter((row) => row.family === family);
    assert.equal(rows.length, 4);
    assert.deepEqual(
      rows.map((row) => row.expected),
      ["supported", "dismissed", "dismissed", "unresolved"],
    );
  }
  const report = evaluateReasoningReviews(
    reasoningCases,
    authorReferenceReviews(),
    sourceFiles,
  );
  assert.equal(report.languages.javascript.cases, 4);
  assert.equal(report.variants.javascript.cases, 2);
  assert.equal(report.variants.typescript.cases, 2);
  assert.equal(report.summary.validatedConclusions, 0);
});

test("published source targets contain questions and exact bytes but no author rubric", async () => {
  const root = await mkdtemp(join(tmpdir(), "semantic-reasoning-"));
  try {
    const hashes = await prepareReasoningFixture(root);
    assert.deepEqual((await readdir(root)).sort(), [
      "TASK.md",
      "questions.json",
      "source",
    ]);
    for (const [path, digest] of Object.entries(hashes)) {
      assert.equal(
        sourceHash(await readFile(join(root, path), "utf8")),
        digest,
      );
    }
    const questions = JSON.parse(
      await readFile(join(root, "questions.json"), "utf8"),
    );
    assert.equal(questions.length, 20);
    assert.ok(
      questions.every(
        (row) =>
          Object.keys(row).sort().join() === "family,id,question,variant",
      ),
    );
    assert.ok(
      questions.every(
        (row) =>
          !Object.hasOwn(row, "expected") && !Object.hasOwn(row, "explanation"),
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("references establish harness provenance and coverage without claiming semantic validation", () => {
  const report = evaluateReasoningReviews(
    reasoningCases,
    authorReferenceReviews(),
    sourceFiles,
  );
  assert.equal(report.summary.classificationsMatchingRubric, 20);
  assert.equal(report.summary.citationsMatchingSnapshot, 20);
  assert.equal(report.summary.requiredEvidenceComplete, 20);
  assert.equal(report.summary.declaredReasoningComplete, 20);
  assert.equal(report.summary.independentlyAdjudicated, 0);
  assert.equal(report.summary.validatedConclusions, 0);
  for (const row of reasoningCases) {
    assert.ok(row.evidenceScopes.length >= 3);
    assert.ok(row.requiredEvidence.length > 3);
    assert.ok(
      row.requiredEvidence.every(
        (anchor) => anchor.startLine === anchor.endLine,
      ),
    );
  }
});

test("a same-family namesake cannot supply another case's source evidence", () => {
  const first = reasoningCases[0],
    other = reasoningCases[1];
  const citation = authorReferenceReviews().find(
    (row) => row.caseId === other.id,
  ).evidence[0];
  assert.equal(
    checkCitation(citation, first, sourceFiles),
    "citation belongs to another case file",
  );
});

test("correct labels without call-chain evidence do not count as complete depth", () => {
  const reviews = authorReferenceReviews();
  reviews[0].evidence = reviews[0].evidence.filter(
    (row) => row.path === reasoningCases[0].path,
  );
  delete reviews[0].reasoning["formal-substitution"];
  const report = evaluateReasoningReviews(reasoningCases, reviews, sourceFiles);
  assert.equal(report.summary.classificationsMatchingRubric, 20);
  assert.equal(report.summary.requiredEvidenceComplete, 19);
  assert.equal(report.summary.declaredReasoningComplete, 19);
  assert.ok(report.records[0].missingEvidence.length);
  assert.equal(report.summary.validatedConclusions, 0);
});

test("unsupported certainty and incorrect dismissal remain distinct outcomes", () => {
  const reviews = authorReferenceReviews();
  reviews.find((row) => row.caseId === "go-elm").conclusion = "supported";
  reviews.find((row) => row.caseId === "go-cedar").conclusion = "dismissed";
  const report = evaluateReasoningReviews(reasoningCases, reviews, sourceFiles);
  assert.equal(report.summary.unsupportedPositiveClaims, 1);
  assert.equal(report.summary.incorrectDismissals, 1);
  assert.equal(report.summary.validatedConclusions, 0);
});

test("editing a callee invalidates its captured source citation", () => {
  const reviews = authorReferenceReviews();
  const sources = { ...sourceFiles };
  const row = reviews[0].evidence.find((item) => item.path.includes("route"));
  sources[row.path] += "\n";
  const report = evaluateReasoningReviews(reasoningCases, reviews, sources);
  assert.equal(report.summary.citationsMatchingSnapshot, 19);
  assert.ok(
    report.records[0].citationErrors.some(
      (item) => item.error === "captured file hash differs",
    ),
  );
});
