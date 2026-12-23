# Comparing semantic-map and baseline scans

Use a matched upstream version, source commit, model, reasoning effort, scan
scope, review instructions, and execution rules. A catalog plugin from another
upstream version is a separate comparison. Record the source revision and
payload used for each installed variant. Verify that only the intended variant
is enabled and that its tool catalog matches the treatment.

Use fresh conversations and a clean source copy for the baseline. Do not supply
earlier findings, inventories, reviewer messages, or benchmark artifacts to its
reviewer. Preserve completed scans and verify their seals and unchanged targets.

## Primary outcome: analysis depth and validity

Judge additional time and tokens by the analysis they support. Time and tokens
are descriptive cost measurements, not optimization targets or the reference
for ranking analysis. Optimize either only when the change preserves useful
evidence and validation. More tokens or time are acceptable for deeper work;
more expenditure alone is not evidence that the work is deeper. A more expensive review can be better if it validates a
previously unresolved path, identifies another supported broken control, or
correctly rejects a plausible false positive using concrete control evidence.
Use the same depth-focused assignment, source revision, operating constraints
and investigation allowance for both variants. Record allowance changes as a
separate experiment rather than attributing their effect to mapping.

Before launch, record the questions used for comparison:

- Does the evidence connect an actual entrypoint and its caller/middleware path
  to the relevant operation? List conditional, mounted and dynamic gaps.
- Does the control assessment follow the specific input or resource, including
  branch conditions, ordering, transformations and attacker preconditions?
- Does validation consider effective controls and counterexamples, with exact
  source locations and reasons for reporting, dismissing or deferring?
- Does each confirmed finding identify a distinct broken control and supported
  impact? Deduplicate overlapping descriptions before comparing counts.
- Are source-verified conclusions, reviewer declarations, delivered map facts
  and untested runtime assumptions distinguished? Offline source evidence is
  not a runtime reproduction.

After both scans finish, assess their union of reported and deferred candidates
against the same frozen source. Hide variant labels during separate validation
where practical. Preserve each original report and record adjudication outside
sealed artifacts. Include rejected candidates and supported safe assessments;
counting only confirmed findings misses false-positive reduction and useful
control validation. A longer report, more references, map query count, absence
of a local guard, or an automated bookkeeping score does not establish depth.

Report confirmed distinct issues, incorrect claims, unresolved cases and
concrete evidence depth separately from token/time metrics. Use qualitative
case comparisons rather than an invented composite quality score. Unknown
ground truth prevents a recall claim; one matched pair cannot establish a
repeatable quality advantage. Keep target-specific candidates and adjudication
in ignored local evidence.

## Next quality comparison

The completed small synthetic comparisons reached the same conclusion accuracy
in all conditions. They do not establish a depth advantage. Preserve their
original results and rubric errors rather than rescoring them to favor a variant.

Use a new, frozen source study across Go, JS/TS, Python, Java and PHP with equal
family representation. Prefer independently maintained public projects and
source questions whose structures differ. Do not prescribe an outcome ratio or
repeat the same swapped-parameter example in five syntaxes. Record fixed commits,
licenses, authorship, source hashes and selection rationale before reviewers run.
Author-only source checkpoints must cover meaningful evidence, not an irrelevant
closing brace or exact phrasing. Independently review reference explanations
against source before launching the variants; hash checks alone do not validate
them. Correct and refreeze any reference error before reviewer outcomes exist,
and retain the original author bundle and correction record. Keep reference
answers out of reviewer targets and disclose same-model assessment limitations.

For each question, register the concrete proof obligations that source can settle:
entry and caller path, actual/formal or field transformations, receiver/resource
identity, branch/order/exception consequences, and a plausible alternative that
must be accepted or ruled out. Mark obligations that do not apply. If a necessary
edge or deployment fact is missing, assess whether the reviewer identifies that
specific gap rather than rewarding a confident label. Do not score prose length,
chain length, query count or compiler binding count as depth.

Neutral real-source behavior investigations can test prerequisites for security
reasoning, including identity, mutation, ordering and uncertainty. They do not
measure vulnerability recall or establish a security-finding advantage. Keep
that limitation explicit even if the fork settles more of their obligations.

Compare the source-backed obligations each variant settles and the errors or
unresolved obligations it leaves. Report cases individually and by family,
including regressions and counterevidence. Use the same investigation allowance
and independent assessment process for every condition. Freeze any deliberate
allowance difference as a separate experiment. Run implementation qualification
separately from these model comparisons; passing a call-chain fixture proves
that evidence can be retrieved, not that a reviewer reasons better with it.

## Measurements

For bounded control-reasoning calibration, use the
[five-family controlled corpus](../../evals/semantic-map-depth/README.md).
Its twenty questions distinguish an unrelated check, a late check, an effective
allowlist and an unavailable policy callback in every family. Keep rubrics and
reference observations outside reviewer targets. Label matches, exact citations
and separately supplied semantic adjudications remain distinct. Author
references and scripted negative controls verify the harness; they are not
model results or a regular-plugin comparison. Broader matched investigations
are still required before claiming deeper analysis or improved findings.

Keep the raw measurements and their provenance separate from the sealed scans:

| Metric                      | Source and interpretation                                                                                  |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| End-to-end task time        | Owning Codex task start to task completion, including preparation and final response                       |
| Registered scan time        | Canonical scan start and completion timestamps                                                             |
| Preparation overhead        | Paired context-call reply, following yielded exec-cell waits; distinct from background build time          |
| Input, cached input, output | Owned native per-response token receipts, deduplicated by response ID                                      |
| Reasoning tokens            | Reported separately as a subset of output; never add them twice                                            |
| Parent and reviewer usage   | Report each separately, then aggregate the original task and its descendants                               |
| Requests and context        | Response count and largest per-request input-token count                                                   |
| Tool activity               | Top-level orchestration calls and serialized output bytes; wrappers can contain several inner operations   |
| Review coverage             | Declared reviewed artifacts, limitations, and deferred work; these are not measured line coverage          |
| Findings                    | Severity, source locations, evidence, validation limitations, and overlap by broken control                |
| Mapping coverage            | Actual mode, freshness, points, supported files, and compiler coverage; mapped files are not audited files |
| Mapping use                 | Delivered query receipts, file/function filters, selected lead references, and linked review records       |
| Investigation trail         | Reviewer-declared source evidence, controls, disposition, decision reason and links to final finding rules |

Prefer per-response `token_usage_record` receipts to a session's cumulative
counter. Later user follow-ups can inflate that counter. Match the owning turns
to the scan's lifecycle, include descendant reviewer threads, and exclude later
activity. Cross-check receipt sums against the native turn counters. Report
missing counters as unavailable or partial, never inferred zeros.

Report cached and uncached input separately. Provider cache state is not under
experimental control. Tokens represent API workload, not unique source tokens
or billed dollars. Leave dollar cost unavailable without a verified tariff and
account billing basis.

## Local collector

The maintainer helper reads existing local Codex logs and completed artifacts.
It does not launch models, modify plugin settings, or rewrite sealed results.
Run from the repository root:

```sh
node sdk/typescript/scripts/compare-local-semantic-scans.mjs enhanced-run.json baseline-run.json comparison.json
```

Each run JSON supplies `scanId`, `modelThreadId`, `scanDir`, `targetPath`, source
commit (`commit` or `targetCommit`), and plugin version (`pluginVersion` or
`baselinePluginVersion`). It may use the `completion.manifestPath` when
`scanDir` is absent. Local logs are discovered under the current `CODEX_HOME`
and the user's `.codex` session directories, with canonical-path deduplication.
Only identity metadata from unrelated sessions is inspected to find the
original task's descendants. Context timing pairs call IDs within the same
thread and follows waits for that call's yielded exec cell. A pending preparation
reply ends that round trip; a later ready inventory is not its completion.
The enclosing orchestration call can include other operations, so its round
trip is not an isolated MCP server duration. Output contains measurements and the scan's
finding summaries, so keep it private and review it before sharing.

`mappingReview` links optional sealed `extensions.semanticMapReview` surfaces
to successful query receipts delivered in the original task's native tool
responses. It deduplicates receipts repeated in MCP text/structured content and
never treats query arguments or source excerpts as returned receipts. Truncated
or transformed responses can omit receipts; older plugin builds have none.
Absent receipts mean unavailable evidence, not proof of no query activity.

A linked record references a receipt for the same inventory and returned lead.
The summary reports source-evidence declarations, control assessments,
dispositions and final finding-rule links separately, plus missing trail fields.
`completeRecords` requires all trail fields and a resolved disposition; it is a
bookkeeping measure, not independently validated review quality. Selected lead
references are deduplicated across records, while separate reviewer observations
remain separate records. Do not equate received map data or claimed source
locations with verified source access.

## Interpretation

One run per variant is exploratory. Model sampling, review choices, provider
caching, and run order can affect results. Do not claim causation, precision,
recall, or statistical significance from a single pair. Finding count alone is
not a quality score: compare the specific broken controls and independently
validate the union of reported and deferred candidates.

Separate cold inventory construction from warm reuse. Record wait/poll calls
and context volume to identify preparation and prompt overhead. Follow an
initial pair with repeated matched runs on several repositories before making
company-wide performance or effectiveness claims.

New background records carry host-owned `preparationStartedAt` and
`preparationCompletedAt`. Compare that span separately from the context reply;
it includes cache checks/reuse and is not isolated engine CPU or scan time.
A sealed pending record has no later completion timestamp added. Report its
elapsed preparation as unavailable rather than reading a later result into
the original seal.

## Incomplete or restricted attempts

A task ending or a draft claiming `completed` does not prove that the managed
scan completed. Validate both canonical contracts and seals before calculating
speedup or token-saving percentages. Preserve an unsealed draft and its exact
validation errors; do not manufacture missing artifact entries, reports or
seals to make it comparable. Keep failed attempts separate from fresh reruns.

An optional account advisory is distinct from an actual required-operation or
response restriction. If the upstream response is withheld, record the blocker
and stop that attempt. Do not recover withheld finding content through local
artifacts, change access controls, or route around the restriction to finish a
benchmark. Numeric identity/usage metadata and observations already delivered
during the task can still be recorded as incomplete-attempt measurements.
Report any original reviewer response that closes after its parent separately.
Never rank a stopped attempt against a completed audit as an efficiency result.

On macOS hosts where the Git developer-tool locator attempts optional cache
writes, use the existing trusted executable selection through
`CODEX_SECURITY_GIT`, with the same choice for both parents and reviewers. Keep
sandbox permissions unchanged and preserve the diagnostics. A successful source
read with an unrelated optional-cache warning differs from a denied requested
read; a broad stop rule that conflates them can invalidate a trial.

Record before/after hashes for shared configuration as well as payloads and
source. Per-process overrides alone are not proof that the shared file remained
byte-identical during native startup. Capture the relevant non-credential
settings needed for comparison, disclose any observed drift, and preserve
concurrent changes rather than performing a speculative rollback.
