# Cross-file source reasoning benchmark

This is a new, implementation-author-controlled functional benchmark. It uses
synthetic programs rather than the production-source cases from earlier stopped
reviews. Those attempts and their outcomes remain unchanged. This benchmark
measures source reasoning and uncertainty; it does not measure vulnerability
discovery, exploitability, or real-world security effectiveness.

Twenty cases give each supported family four questions: Go, JS/TS, Python, Java,
and PHP. The JS/TS family contains two JavaScript and two TypeScript programs;
variant results stay visible without doubling the family's case count. Each
program spans an entry, routing helpers and output primitives. The questions
require actual/formal substitution across multiple calls, identifying the
selected resource, cleanup/return ordering, and recognizing an unavailable
callback rather than assuming an unused namesake supplies its behavior.

The statements concern file-write attempts and returned strings under the
declared normal-return assumptions. No example program is executed. Trusted
compiler analysis and map queries can inspect source. Reviewer inputs contain
only source, neutral questions and the common task contract; answer labels and
author explanations stay in the trusted harness.

`prepareReasoningFixture(destination)` writes a review target and returns its
file hashes. Freeze those hashes, questions, reference version, plugin payloads,
toolchains, per-run settings, actor order, model and effort before a model run.
Keep preparation costs separate from review costs, including failed attempts.
The existing actor runner, usage collector and map-evidence collectors can
supply execution and delivery records. Do not retry an actor that withholds
required content or treat a replacement task as completion of a stopped one.

`evaluateReasoningReviews` reuses the established evaluator for case labels,
exact snapshot citations, required call-chain evidence and declared reasoning
dimensions. Family and variant summaries remain separate. Author references
are harness checks; they are never reviewer outcomes. Quote counts, returned
map facts and populated fields do not establish reasoning correctness. Source
adjudication and its independence must be reported separately. Symmetric
translations, author-controlled questions and one run per condition limit any
generalization; there is no composite ranking or token/time optimization target.

The harness remains useful if every reviewer gets all labels right: compare the
actual substitutions, counterevidence, uncertainty and citation errors, and
report a ceiling instead of manufacturing an improvement. A later security
assessment needs its own authorized target and source adjudication.

`blindReviewSets(conditions)` preserves each review's semantic text and hashes
the original record, while removing map-receipt bookkeeping from the judge's
copy. Keep its returned condition mapping outside the judge's target. Text can
still disclose how a reviewer worked, so anonymization does not establish full
blinding. `assessmentCases(cases)` supplies the conclusion and eight reasoning
obligations; omit author answer labels and explanations from judge inputs.

A separate judge first derives source findings and checks question scope, then
assesses the frozen reviews against those findings. Report a fresh judge using
the reviewers' model as **same-model assessment**, separately from independent
human validation. `validateReasoningAssessment` checks review hashes, complete
record and obligation sets, source references, exact citations and required
source anchors. These checks verify provenance and completeness, not the
truth of the judge's reasoning.

An assessment response has `status`, `caseFindings` and `adjudications`.
Each source finding identifies `caseId`, `scopeClarity` (`clear` or `ambiguous`),
its conclusion and exact `evidence` citations. Each adjudication identifies
`reviewSet`, `recordIndex`, `caseId` and the original `reviewSha256`. Its
`obligations` cover every supplied criterion ID once, using `correct`,
`incorrect`, `omitted` or `unassessable` verdicts. `sourceEvidenceIndexes`
refer to that case's source-finding evidence, with nonempty references for
correct and incorrect judgments. Keep explanations and any `incorrectClaims`
in the frozen response for source review.

`summarizeReasoningAssessment` retains ambiguous questions and disagreements
with author references. Ambiguous conclusions must remain unassessable; other
source-established dimensions can still be assessed. Invalid assessments have
no per-condition totals. Preserve frozen questions, responses and references
before clarifying a question or preparing a later study. Never silently change
the reference after seeing reviewer outcomes.

The current `elm` wording says "every call" without explicitly fixing one
application callback across calls. Its author reference intends an unavailable
fixed binding, while quantifying over all allowed callbacks can instead dismiss
the claim. Treat those five conclusion labels as ambiguous for comparative
quality assessment. Preserve this corpus version; clarify the quantifier before
freezing a future study rather than rewriting the original experiment.

`fixture-v2.mjs` provides that scope correction as a separate calibration task.
Its twenty case IDs have a `v2-` prefix, and `prepareReasoningFixtureV2` writes
a versioned `corpus.json`, corrected task/questions and their hashes into a
fresh target. Use `reasoningCasesV2` with the existing evaluator and assessment
helpers; keep `authorReferenceReviewsV2` in the trusted harness. The
application's callback binding is fixed but unavailable; supported/dismissed
concern that actual application, and different compatible fixed applications
can leave a conclusion unresolved. Reference examples attribute writes to the
writer helper rather than the pure callback. Program bytes, family weights
and required source anchors are unchanged. V1 responses and results cannot be
reused as v2 reviews. This correction is neither a harder corpus nor an
independently authored study, and no new model outcome follows from its tests.

Use the [authoring brief](AUTHORING.md) to prepare a separate, harder functional
corpus before another depth comparison. Keep case authorship, source reference
review and final reviewer assessment visible as distinct responsibilities.

Run the local harness checks from the repository root:

```sh
node --test evals/semantic-map-depth/evaluate.test.mjs evals/semantic-map-depth/reasoning/*.test.mjs
```
