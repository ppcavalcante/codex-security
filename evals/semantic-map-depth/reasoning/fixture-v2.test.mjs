import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sourceHash } from "../evaluate.mjs";
import { evaluateReasoningReviews } from "./evaluate.mjs";
import {
  authorReferenceReviews,
  prepareReasoningFixture,
  reasoningCases,
} from "./fixture.mjs";
import {
  authorReferenceReviewsV2,
  corpus,
  families,
  prepareReasoningFixtureV2,
  reasoningCasesV2,
  sourceFiles,
} from "./fixture-v2.mjs";

test("v1 responses cannot count toward v2 reference matches", () => {
  const stale = evaluateReasoningReviews(
    reasoningCasesV2,
    authorReferenceReviews(),
    sourceFiles,
  );
  assert.equal(stale.summary.classificationsMatchingRubric, 0);
  const current = evaluateReasoningReviews(
    reasoningCasesV2,
    authorReferenceReviewsV2(),
    sourceFiles,
  );
  assert.equal(current.summary.classificationsMatchingRubric, 20);
  assert.equal(current.summary.requiredEvidenceComplete, 20);
  assert.equal(current.summary.validatedConclusions, 0);
  assert.equal(current.summary.independentlyAdjudicated, 0);
  for (const family of families)
    assert.equal(current.languages[family].cases, 4);
  assert.equal(current.variants.javascript.cases, 2);
  assert.equal(current.variants.typescript.cases, 2);
  assert.ok(
    reasoningCasesV2.every(
      (row) => !reasoningCases.some((old) => old.id === row.id),
    ),
  );
});

test("scope-corrected targets retain v1 source bytes and freeze the new task hashes", async () => {
  const root = await mkdtemp(join(tmpdir(), "semantic-reasoning-v2-"));
  try {
    const old = join(root, "v1"),
      current = join(root, "v2");
    const before = await prepareReasoningFixture(old);
    const after = await prepareReasoningFixtureV2(current);
    for (const [path, hash] of Object.entries(before)) {
      assert.equal(sourceHash(await readFile(join(old, path))), hash);
      if (path.startsWith("source/")) {
        assert.deepEqual(
          await readFile(join(current, path)),
          await readFile(join(old, path)),
        );
        assert.equal(after[path], hash);
      }
    }
    for (const [path, hash] of Object.entries(after))
      assert.equal(sourceHash(await readFile(join(current, path))), hash);
    assert.notEqual(after["TASK.md"], before["TASK.md"]);
    assert.notEqual(after["questions.json"], before["questions.json"]);
    assert.equal(before["corpus.json"], undefined);
    assert.deepEqual(
      JSON.parse(await readFile(join(current, "corpus.json"), "utf8")),
      corpus,
    );
    const questions = JSON.parse(
      await readFile(join(current, "questions.json"), "utf8"),
    );
    assert.equal(questions.length, 20);
    for (const question of questions)
      assert.deepEqual(Object.keys(question).sort(), [
        "family",
        "id",
        "question",
        "variant",
      ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
