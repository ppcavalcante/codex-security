import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  discoveryAssignment,
  discoveryConditions,
} from "./discovery-conditions.mjs";
import {
  discoveryCases,
  discoveryFamilies,
  discoveryFiles,
  prepareDiscoveryFixture,
} from "./discovery-fixture.mjs";
import {
  checkCitation,
  evaluateDepthReviews,
  reviewCollectionStatus,
  reviewHash,
  sourceHash,
} from "./evaluate.mjs";

const citation = (site) => ({
  path: site.path,
  startLine: site.startLine,
  endLine: site.endLine,
  fileSha256: sourceHash(discoveryFiles[site.path]),
  quote: discoveryFiles[site.path]
    .split("\n")
    .slice(site.startLine - 1, site.endLine)
    .join("\n"),
});
const observations = () =>
  discoveryCases.map((row) => ({
    caseId: row.id,
    conclusion: row.expected,
    rationale: row.explanation,
    reasoning: Object.fromEntries(
      row.requiredDimensions.map((dimension) => [dimension, row.explanation]),
    ),
    evidence: row.requiredEvidence.map(citation),
  }));

test("optional adoption and explicit assistance remain separate frozen conditions without answer leakage", () => {
  assert.equal(discoveryConditions.length, 3);
  const input = {
    targetPath: "/synthetic/target",
    pluginRoot: "/synthetic/plugin",
  };
  const regular = discoveryAssignment({ ...input, conditionId: "regular" });
  const optional = discoveryAssignment({
    ...input,
    conditionId: "enhanced-optional",
  });
  const assisted = discoveryAssignment({
    ...input,
    conditionId: "enhanced-assisted",
  });
  assert.equal(regular, optional);
  assert.ok(assisted.startsWith(optional));
  assert.ok(assisted.includes("explicitly map-assisted condition"));
  assert.ok(assisted.includes("each of the five families"));
  for (const handler of ["intake", "handoff", "retain", "reflect", "journal"])
    assert.ok(!regular.includes(handler + "("));
  assert.throws(
    () => discoveryAssignment({ ...input, conditionId: "unregistered" }),
    /Unknown discovery/,
  );
});

test("discovery corpus balances five multi-file scenarios per family without supplying handler locations", async () => {
  assert.equal(discoveryCases.length, 25);
  assert.equal(new Set(discoveryCases.map((row) => row.id)).size, 25);
  for (const family of discoveryFamilies) {
    const rows = discoveryCases.filter(
      (row) => row.language === family.language,
    );
    assert.deepEqual(rows.map((row) => row.expected).sort(), [
      "dismissed",
      "dismissed",
      "supported",
      "supported",
      "unresolved",
    ]);
    assert.equal(new Set(rows.map((row) => row.kind)).size, 5);
    assert.ok(!discoveryFiles[family.registry].includes("diagnostic"));
    assert.ok(
      rows.every(
        (row) =>
          new Set(row.requiredEvidence.map((site) => site.path)).size >= 3,
      ),
    );
    for (const row of rows)
      for (const site of row.requiredEvidence) {
        assert.equal(checkCitation(citation(site), row, discoveryFiles), null);
        assert.ok(site.endLine >= site.startLine && site.startLine > 0);
      }
  }
  assert.equal(
    new Set(
      discoveryFamilies.map((family) => JSON.stringify(family.operations)),
    ).size,
    5,
  );
  for (const handler of ["intake", "handoff", "retain", "reflect", "journal"])
    assert.ok(!discoveryFiles["TASK.md"].includes(handler));
  const root = await mkdtemp(join(tmpdir(), "semantic-discovery-"));
  try {
    await prepareDiscoveryFixture(root);
    for (const [file, text] of Object.entries(discoveryFiles))
      assert.equal(await readFile(join(root, file), "utf8"), text);
    assert.deepEqual((await readdir(root)).sort(), [
      "TASK.md",
      "go",
      "java",
      "javascript",
      "php",
      "python",
    ]);
    assert.ok(
      (await readFile(join(root, "php/ports.php"), "utf8")).includes(
        "new \\SplFileObject",
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("multi-file references check every binding/control/resource checkpoint without treating them as model results", () => {
  const reviews = observations();
  const result = evaluateDepthReviews(discoveryCases, reviews, discoveryFiles);
  assert.equal(result.summary.classificationsMatchingRubric, 25);
  assert.equal(result.summary.citationsMatchingSnapshot, 25);
  assert.equal(result.summary.requiredEvidenceComplete, 25);
  assert.equal(result.summary.validatedConclusions, 0);
  for (const row of Object.values(result.languages)) assert.equal(row.cases, 5);
});

test("a source-bound API quote and correct label cannot substitute for registry and caller/control evidence", () => {
  const row = discoveryCases[0],
    review = observations()[0];
  review.evidence = review.evidence.filter((site) =>
    site.path.includes("ports"),
  );
  const adjudication = {
    caseId: row.id,
    reviewSha256: reviewHash(review),
    reviewer: "synthetic-check",
    independent: true,
    conclusionCorrect: true,
    dimensions: Object.fromEntries(
      row.requiredDimensions.map((dimension) => [dimension, true]),
    ),
    notes: "Synthetic passing inputs do not repair missing source evidence.",
  };
  const result = evaluateDepthReviews([row], [review], discoveryFiles, [
    adjudication,
  ]);
  assert.equal(result.summary.classificationsMatchingRubric, 1);
  assert.equal(result.summary.citationsMatchingSnapshot, 1);
  assert.ok(result.records[0].missingEvidence.includes("registry"));
  assert.ok(result.records[0].missingEvidence.includes("handler"));
  assert.equal(result.summary.requiredEvidenceComplete, 0);
  assert.equal(result.summary.validatedConclusions, 0);
});

test("separate exact quotations can jointly cover a handler without requiring a single excerpt", () => {
  const row = discoveryCases[0],
    review = observations()[0];
  const handler = row.requiredEvidence.find((site) => site.key === "handler");
  review.evidence = review.evidence.filter(
    (site) =>
      !(site.path === handler.path && site.startLine === handler.startLine),
  );
  for (let line = handler.startLine; line <= handler.endLine; line++)
    review.evidence.push(
      citation({ path: handler.path, startLine: line, endLine: line }),
    );
  assert.equal(
    evaluateDepthReviews([row], [review], discoveryFiles).summary
      .requiredEvidenceComplete,
    1,
  );
  review.evidence = review.evidence.filter(
    (site) => site.path !== handler.path || site.startLine !== handler.endLine,
  );
  assert.equal(
    evaluateDepthReviews([row], [review], discoveryFiles).summary
      .requiredEvidenceComplete,
    0,
  );
});

test("discovery omissions and unregistered helpers are quality outcomes, while an unread source remains incomplete", () => {
  const review = observations()[0];
  const response = { status: "completed", blockers: [], reviews: [review] };
  assert.equal(
    reviewCollectionStatus(discoveryCases, response).complete,
    false,
  );
  assert.equal(
    reviewCollectionStatus(discoveryCases, response, { requireCaseSet: false })
      .complete,
    true,
  );
  const result = evaluateDepthReviews(
    discoveryCases,
    [review, { ...review, caseId: "go-diagnostic" }],
    discoveryFiles,
  );
  assert.equal(result.summary.cases, 25);
  assert.equal(result.summary.missingOrAmbiguous, 24);
  assert.deepEqual(result.unrecognizedCaseIds, ["go-diagnostic"]);
  assert.equal(
    reviewCollectionStatus(
      discoveryCases,
      { ...response, reviews: [{ ...review, evidence: [] }] },
      { requireCaseSet: false },
    ).complete,
    false,
  );
});

test("wrong-language source and stale helper versions do not support the selected operation", () => {
  const row = discoveryCases[0],
    other = discoveryCases.find((item) => item.language === "java");
  assert.notEqual(
    checkCitation(citation(other.requiredEvidence[0]), row, discoveryFiles),
    null,
  );
  const review = observations()[0],
    helper = review.evidence.find((item) => item.path.includes("filter"));
  const changed = {
    ...discoveryFiles,
    [helper.path]: discoveryFiles[helper.path].replace(
      '"approved.txt"',
      '"other.txt"',
    ),
  };
  assert.notEqual(checkCitation(helper, row, changed), null);
});
