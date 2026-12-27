import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  authorReferenceReviews,
  corpus,
  evaluateInvestigationReviews,
  families,
  investigationCases,
  prepareInvestigationFixture,
  sourceCheckpoint,
  sourceFiles,
} from "./fixture.mjs";
import { sourceHash } from "../evaluate.mjs";

test("reference wiring retains equal family weight without claiming adjudicated model outcomes", () => {
  const result = evaluateInvestigationReviews(authorReferenceReviews());
  assert.equal(investigationCases.length, 20);
  for (const family of families)
    assert.equal(result.languages[family].cases, 4);
  assert.equal(result.variants.javascript.cases, 2);
  assert.equal(result.variants.typescript.cases, 2);
  assert.equal(result.summary.classificationsMatchingRubric, 20);
  assert.equal(result.summary.requiredEvidenceComplete, 20);
  assert.equal(result.summary.validatedConclusions, 0);
  assert.equal(result.summary.independentlyAdjudicated, 0);
  assert.equal(
    result.referenceStatus,
    "source-reference-reviewed-awaiting-comparison-freeze",
  );
  assert.equal(corpus.referenceRevision, 2);
  assert.equal(new Set(investigationCases.map((row) => row.id)).size, 20);
  for (const row of investigationCases) {
    assert.ok(row.evidenceScopes.length >= 3);
    assert.ok(row.requiredDimensions.length >= 5);
  }
});

test("the decorated-function checkpoint cannot select the writer's earlier return", () => {
  const row = investigationCases.find((item) => item.id === "p-36ab");
  const checkpoint = row.requiredEvidence.find(
    (item) => item.key === "p-36ab.uncertainty.5",
  );
  const source = sourceFiles[checkpoint.path];
  assert.throws(
    () => sourceCheckpoint(source, "return path", checkpoint),
    /Ambiguous author source checkpoint/u,
  );
  assert.equal(
    source
      .split("\n")
      .slice(checkpoint.startLine - 1, checkpoint.endLine)
      .join("\n"),
    "    def memory(path: str) -> str:\n        return path",
  );
});

test("reviewer target hashes all bytes and excludes author answers and proof obligations", async () => {
  const root = await mkdtemp(join(tmpdir(), "semantic-investigation-"));
  try {
    const hashes = await prepareInvestigationFixture(root);
    for (const [path, digest] of Object.entries(hashes))
      assert.equal(sourceHash(await readFile(join(root, path))), digest);
    assert.deepEqual(
      JSON.parse(await readFile(join(root, "corpus.json"), "utf8")),
      corpus,
    );
    const questions = JSON.parse(
      await readFile(join(root, "questions.json"), "utf8"),
    );
    assert.equal(questions.length, 20);
    for (const question of questions)
      assert.deepEqual(Object.keys(question).sort(), [
        "entrySource",
        "family",
        "id",
        "question",
        "variant",
      ]);
    const rootFiles = await readdir(root);
    assert.deepEqual(rootFiles.sort(), [
      "TASK.md",
      "corpus.json",
      "questions.json",
      "source",
    ]);
    for (const row of investigationCases.filter(
      (row) => row.expected === "unresolved",
    ))
      assert.ok(
        row.evidenceScopes.some((scope) =>
          scope.path.endsWith("ASSUMPTIONS.md"),
        ),
      );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
