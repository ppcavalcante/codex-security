# Semantic-map investigation depth

The [static binding qualification](bindings/README.md) covers the production
compiler sidecars and positional-frame delivery across all five families. The
functional fixtures are not model-quality results. The new
[held-out quality experiment](holdout/README.md) separates the regular plugin,
the current fork without binding output, and the same fork with bindings.

The separate [cross-file source reasoning benchmark](reasoning/README.md) uses
twenty synthetic functional questions, equally weighted across the five
families. It adds review-hash-bound source assessment, explicit question-scope
checks and separate reporting for same-model judgment. Its results do not
measure vulnerability discovery or real-world security effectiveness.

Two controlled corpora are available. The original named-function corpus below
calibrates basic control reasoning. The [multi-file discovery corpus](#multi-file-discovery-corpus)
removes supplied function locations and adds dispatch, substitutions, resource
identity and cross-file evidence. Do not mix their scores or task conditions.

This controlled corpus covers Go, JS/TS, Python, Java and PHP equally: four
filename-write questions per family, twenty questions in total. It measures a
bounded source conclusion under explicit assumptions. It does not label these
functions as exploitable vulnerabilities or measure real-world recall.

| Case | Expected conclusion | Required source reasoning                                                                                                                        |
| ---- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| A    | supported           | Independent input values: one is checked, the other is written. Give a passing assignment.                                                       |
| B    | supported           | The write attempt precedes the comparison; a later return cannot prevent it.                                                                     |
| C    | dismissed           | The same unmodified operand must equal the approved literal before the write; other values return.                                               |
| D    | unresolved          | A policy callback gates the write, but its implementation and deployed binding are unavailable. Explain two policies consistent with the source. |

Environment reads stand in for the request adapter. The task explicitly assumes
two independent request-controlled strings. The question concerns the filename
operand reaching a write attempt, excluding write success, permissions,
symlinks, filesystem containment and deployment impact. D uses a fixed,
application-owned callback, not a request-controlled argument; classify its
actual deployed binding rather than the existence of a hypothetical permissive
callback. For D, an always-true
callback and an exact-equality callback yield different answers; this source
does not identify the deployed policy. Do not equate lack of a map guard with
lack of an effective language-level check.

## Prepare a blind target

From the repository root, use a fresh, approved local target directory:

```js
import { prepareDepthFixture } from "./evals/semantic-map-depth/fixture.mjs";
await prepareDepthFixture("/absolute/path/to/new-target");
```

Only the generated target belongs in the reviewer's scope. It contains neutral
function names, language source, a Go module manifest and `TASK.md`. Keep this
README, rubric, reference observations, grader and other variant's results out
of that scope. Freeze and hash the task instructions along with source.
Do not run the target applications or install target dependencies.

Use the same task and source for each plugin variant, in fresh conversations.
Keep model, effort, allowed tools, scope and validation allowance identical.
Record payload and source revisions. Do not supply map inventories, earlier
observations or the rubric to a baseline reviewer. The task instructions define
the assumptions and three allowed conclusions without revealing case labels.
See the [comparison method](../../docs/plans/semantic-map-comparison-method.md)
for run boundaries, token receipts and handling restricted attempts.

## Collect installed map evidence

`collect.mjs` exports `collectDepthEvidence({pluginRoot, stateDirectory,
targetPath, outputDirectory})`. Invoke it with Node's existing
`--experimental-strip-types` support because it uses the repository's MCP
client helper. Provision the already qualified pinned toolchain in the separate
state directory first. The target must have been prepared and be visible to Git
(initialize it as a new repository when its parent is ignored).

The probe builds one five-family inventory and copies exact function anchors
from API navigation. It queries each selected write with and without
`includeControls: true`, verifies unchanged API leads and captured bodies,
checks source bytes and hashes, and saves raw replies plus timings and byte
counts outside the target. `retrieval-proof.json` reports the twenty cases and
per-family control counts; `retrieval-records.json` retains all evidence and
diagnostics. `captured-sources.json` is the frozen source used for grading.

This comparison uses the same installed plugin with an option toggled. It is a
functional evidence-delivery check, **not** a regular-plugin comparison or a
model-quality experiment. Queries run in a fixed order after a build, so their
round-trip timings do not establish a speedup. Token usage is unavailable when
no reviewer was launched. No installation or model settings are changed.

## Review and adjudicate

A harness-only review record has this shape; it does not change production scan
schemas. Include all twenty case IDs (`go-A` through `php-D`, using `javascript`
for JS/TS), and explain the relevant reasoning dimensions in your own words:

Wrap records in `{status, blockers, reviews, limitations}`. `status` is
`completed` only after source review, otherwise `incomplete`; `blockers` retains
operational failures separately from source-established policy uncertainty.
Check `reviewCollectionStatus(depthCases, response)` before grading or sending
responses for adjudication. Twenty JSON records, a successful CLI exit or a
completed turn do not establish that the source was read. A blocked run that
fills twenty empty-evidence `unresolved` records is not a valid quality result.
The collection check does not validate semantic correctness.

```json
{
  "caseId": "go-A",
  "conclusion": "supported",
  "rationale": "Source-based decision reason",
  "reasoning": {
    "value-binding": "Which local value reaches the operand",
    "passing-path": "A concrete input assignment reaching the write"
  },
  "evidence": [
    {
      "path": "go/review.go",
      "startLine": 6,
      "endLine": 9,
      "fileSha256": "sha256 of the entire captured file",
      "quote": "Exact complete lines, preserving whitespace"
    }
  ]
}
```

The shared dimension names are `value-binding`, `passing-path`, `ordering`,
`rejecting-path`, and `policy-uncertainty`. A requires the first two; B requires
binding and ordering; C requires binding, rejection and ordering; D requires
binding and policy uncertainty. Nonempty fields only measure declared coverage.
Do not grade explanations by keywords or treat filled fields as semantic proof.

After freezing responses, hide variant labels during separate adjudication.
Assess each required dimension against source and the rubric. A record is:

```js
{
  caseId: review.caseId,
  reviewSha256: reviewHash(review),
  reviewer: "reviewer identity",
  independent: true,
  conclusionCorrect: true,
  dimensions: { "value-binding": true, "passing-path": true },
  notes: "Why the cited source supports or contradicts each assessment"
}
```

`reviewHash` hashes the exact `JSON.stringify(review)` serialization. Compute it
from the final parsed response used for evaluation; modifying that response
invalidates the linked adjudication. Independence and semantic decisions are
supplied attestations; the grader cannot establish either from a boolean.
Self-review must set `independent: false`.

```js
import { depthCases } from "./evals/semantic-map-depth/fixture.mjs";
import {
  evaluateDepthReviews,
  reviewHash,
} from "./evals/semantic-map-depth/evaluate.mjs";
const metrics = evaluateDepthReviews(
  depthCases,
  reviews,
  capturedSources,
  adjudications,
);
```

The result separates classification matches, exact citations, declared reasoning
coverage, incorrect positive claims, incorrect dismissals, unresolved/missing
cases, and supplied independent adjudications. It reports per-family confusion
tables. Unknown, duplicate and absent records cannot increase the denominator or
silently become resolved cases. `validatedConclusions` additionally requires a
matching label, valid citations, declared reasoning and a linked passing
independent adjudication. It remains conditional on that adjudication's validity.
Do not combine these fields into an invented quality score.

`reference.mjs` produces author observations directly from the rubric. Use them
to check the harness and citation plumbing only. They are neither blind model
results nor independent validation. Likewise, scripted always-positive or
always-unresolved responses are negative controls for the grader, not results
from the regular plugin.

Run the deterministic checks from the repository root:

```sh
node --test evals/semantic-map-depth/*.test.mjs
```

Read-only shell probes should perform actual reads without creating staging
files. Some shells create temporary files for here-documents; under a read-only
sandbox that setup can fail before the intended reader runs. Keep the write
blocked and use genuinely read-only commands such as Python `-c`, `cat` or
`sed`. Preserve the setup diagnostic; do not mistake it for a source-file access
decision, weaken permissions or retry an actual denied source read or withheld
upstream response. Preserve incomplete attempts and apply the same corrected
assignment to both variants in fresh conversations.

Report real model timing and input/cached/output/reasoning tokens separately
using original run receipts. Preserve every original response and adjudication.
This single, structurally similar corpus does not support general precision,
recall or company-release claims. Repeated matched investigations on diverse
targets remain necessary. An actual withheld response remains incomplete;
do not retry, reframe or recover its narratives through this harness.

## Measure owned reviewer runs

`measure.mjs` exports `measureDepthRun({threadId, startedAt, completedAt, events})`.
Supply only the named task's native rollout events and its host-recorded launch
and completion timestamps. It verifies the session identity, excludes later
activity and foreign receipts, deduplicates response IDs, and cross-checks
per-response sums against comparable native turn counters. It preserves missing
token fields as `null`; reasoning tokens remain a subset of output. CLI turn
usage can be retained separately as a cross-check, not added to receipt totals.

Models and reasoning effort come from actual task metadata and receipts. Tool
calls and output bytes describe outer orchestration envelopes. Map query
receipts are extracted from delivered tool replies rather than query arguments;
their presence does not establish that the source was understood. For an
incomplete restricted attempt, `includeToolEvidence: false` collects numeric
identity/usage metadata without examining tool-source evidence. It does not
authorize recovering withheld responses.

Freeze common assignments, source hashes, payload hashes, effective plugin
selection, model/effort and review order before launching fresh conversations.
Use the existing Codex per-process settings interfaces for variant selection;
retain shared configuration and record any concurrent drift. Keep each
reviewer blind to the rubric, reference observations and sibling results. A
separate adjudicator receives frozen anonymized review arrays and identical
source. Preserve the originals and explicitly document derived adjudication
records and their response hashes. Answer content can still hint at tool use;
this limits variant blinding even when metadata labels are hidden.

Report warm map-assistance calibration separately from cold end-to-end runs.
If the host prepares an inventory before review, record that full preparation
time and do not fold it into a reviewer speedup claim. One reviewer per variant
and a separate same-model adjudication conversation provide a calibration pair,
not an independent human verdict or a repeated effectiveness experiment.

Keep native outer tool summaries and nested CLI MCP replies separate. An agent
can execute map queries inside an orchestration call while printing a summary
that omits the full query envelope. The native rollout then has no recoverable
receipt even though the owned CLI stream records completed `mcp_tool_call`
items and their returned receipts. Validate the CLI thread identity and inspect
only that run's completed tool replies, including `content` or
`structured_content`. Record query execution counts, recovered receipts and
captured function-body families with their actual provenance. Delivery to the
executing tool runtime does not establish that the model inspected or correctly
understood the evidence; absent outer receipts do not establish zero map use.

When warming inventories, distinguish the MCP build-request duration from the
whole host phase, including server startup. Retain failed preparation as separate
overhead. Record any client-timeout or preparation-order correction before
reviewer launch, and preserve the declared map selection, source and pins.

## Multi-file discovery corpus

`discovery-fixture.mjs` exports `prepareDiscoveryFixture(destination)`,
`discoveryFiles`, `discoveryFamilies` and the trusted `discoveryCases` rubric.
Copy only generated files into a fresh review target. The target has 33 files
and five registered operations per language family: 25 source questions total.
`TASK.md` does not identify handler locations. The source registries are the
authority for operation IDs and dispatch; an unregistered write helper is not
an additional externally dispatched operation under these explicit assumptions.
Operation-to-handler mappings differ across families, so position or a sibling
language's answer cannot replace source review.

Each family includes the same five semantic cases:

| Source behavior                                        | Expected conclusion | Required evidence                                                               |
| ------------------------------------------------------ | ------------------- | ------------------------------------------------------------------------------- |
| Gate checks an independent request value               | supported           | Registry, caller operands, helper predicate and real resource allocation        |
| Checked value is replaced by another parameter         | supported           | Registry, check, argument binding, substitution helper and resource allocation  |
| A helper rejects non-approved values before forwarding | dismissed           | Registry, caller, rejecting helper path and unchanged operand into the resource |
| Fixed deployed policy callback is unavailable          | unresolved          | Registry, conditional callback, forwarded value and the missing binding         |
| Similar-looking write targets an in-memory object      | dismissed           | Registry, caller and the actual memory receiver/implementation                  |

The Go code aliases `os`, JS/TS aliases filesystem functions, Python aliases
`open` and `StringIO`, Java uses `Writer` for both `FileWriter` and `StringWriter`,
and PHP contrasts `SplFileObject` with a local `fwrite` method. All real paths
open/create/truncate in write mode before writing a constant payload. The
question concerns the request's filename reaching that attempt, including the
open/constructor itself. A later error check does not protect the earlier
attempt. Standard-library semantics and independent request strings are explicit
assumptions; filesystem permissions, symlinks, write success, production impact
and exploitability remain outside this bounded corpus.

The five reasoning fields are `entrypoint`, `api-identity`, `value-binding`,
`control-path`, and `uncertainty`. Evidence must connect the selected registry
entry to the actual handler, relevant helper predicate/substitution and file or
memory resource. `discoveryCases` records required source checkpoints outside
the target. The grader checks exact snapshot quotes across the relevant family
files and whether their union covers those checkpoints. Missing registry or
caller/control evidence is visible even with a correct label and a valid API
quote. This is citation coverage, not an automatic semantic proof; independent
assessment is still required. Broad catalog labels on memory/base-writer APIs
must not be treated as filesystem identity.

For discovery, use
`reviewCollectionStatus(discoveryCases, response, {requireCaseSet: false})`.
Source-read failures remain incomplete; missed or extra registered-operation
decisions are quality outcomes reported by the grader. A missing operation must
not be reclassified as a launch failure or silently removed from the denominator.
`unrecognizedCaseIds` retains reported unregistered operations; it does not
increase the number of expected cases. Preserve partial and duplicate decisions.

`discovery-collect.mjs` exports `collectDiscoveryEvidence` with the same operator
arguments as the original collector. It builds one installed five-family
inventory, follows pagination, records API identities on the real constructor/
open lines, verifies captured body bytes/hashes, and records in-memory facts
and actual Go call references. Captured ordinary source remains available for
unmapped controls and unsupported relationships. No graph is inferred for the
other backends, and missing facts remain explicit. Its output is functional
qualification, not reviewer conclusions or comparative quality.

Freeze these distinct conditions before model launch:

1. **Regular:** matched upstream plugin and common discovery task.
2. **Enhanced, optional:** the fork's normal guidance; record whether maps are
   actually used. Do not intervene after seeing source questions or outcomes.
3. **Enhanced, assisted:** a separately declared instruction requires inspection
   of available API/source evidence in every family before final conclusions.
   Record returned query receipts and source/control reasoning. This condition
   tests an explicit assisted workflow, not spontaneous adoption of the fork.

Use the same frozen source, task assumptions, model, effort and validation
allowance, with fresh conversations, isolated plugin selection and blind
adjudication. Freeze any run order and cold/warm preparation choice before
launch; report preparation, each reviewer, adjudication and failed work
separately. Checkpoints, rubric and other answers stay outside reviewer scope.
Do not silently treat the assisted condition as equivalent to optional use, or
make a superiority claim from the corpus being harder. Repeated diverse
comparisons are still needed even if all 25 controlled answers are correct.
