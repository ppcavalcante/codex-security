# Semantic-map language parity

The minimum language scope is every family in the pinned shipped map artifact:
Go (including its framework maps), Python, Java, JS/TS and PHP. A family's map
presence does not imply compiler resolution, cross-function context or framework
control analysis. Qualify those capabilities separately. Publication and license
selection remain the dependency owner's release work.

## Ordered slices

1. Capture exact function source for every bundled family through the existing
   inventory and query interfaces. Reuse JS/TS syntax anchors and the pinned
   engine's enclosing-function spans elsewhere. Preserve file hashes, UTF-8 byte
   locations, immutable snapshots, compact navigation, scope and old inventories.
   Distinguish same-line declarations using available function columns. Missing
   spans retain point evidence and an explicit coverage limitation.
2. Integrate pinned language-oracle facts one family at a time. Start with Go's
   API/type facts and static call edges, then Python, Java and PHP resolution.
   Use the dependency's existing entrypoints and output formats. Supply only the
   captured authorized inputs and operator-owned toolchain configuration; do
   not execute target applications, install their dependencies or load target
   compiler plugins. Retain all diagnostics and actual resolution gaps.
3. Connect resolved local declarations and call sites to source delivery. Keep
   unresolved/interface/dynamic references explicit. Give callers and callees
   stable snapshot-scoped identities and apply worker scope to both endpoints.
   Source references do not establish executable reachability or dataflow.
4. Extend framework context according to available map facts: registration,
   callback/middleware ordering and handler declarations. Keep global controls,
   conditional registration and mounts explicit where not resolved. Continue
   the independently qualified Express implementation while adding families.
5. Qualify source facts with controlled fixtures and built MCP worker restarts,
   then evaluate source-backed investigation depth. More tokens are acceptable
   for supported paths, stronger validation and correct dismissals. A model
   audit stopped by an actual provider restriction stays incomplete; do not
   recover withheld narratives or reframe it to obtain the blocked result.

## Existing dependency interfaces

| Family | Available source interface                             | Integration state before this plan                   |
| ------ | ------------------------------------------------------ | ---------------------------------------------------- |
| JS/TS  | TypeScript oracle and generated overlays               | Connected; direct Express callback context connected |
| Go     | go/types API/type facts and static `#call` edges       | Maps connected; oracle facts not connected           |
| Python | mypy API forms and resolution diagnostics              | Maps connected; oracle facts not connected           |
| Java   | javac API forms, declaration spans and shape sidecars  | Maps connected; oracle facts not connected           |
| PHP    | PHPStan API facts, syntax facts and generated overlays | Maps connected; oracle facts not connected           |

These are different contracts. Do not treat API-resolution output as a project
call graph, or claim relationship parity before the relevant facts exist.
Compiler dependency metadata and runtime requirements must be included in each
adapter's source/scope and release design. A newer mutable dependency checkout
is not an approved replacement for the installed pinned revision.

## Release handoff

The plugin carries a generated compressed map bundle imported from a fixed local
Git revision. Its manifest records the revision, engine pin, map families and
payload digest. Basic mapping makes no repository/network fetch and needs no
public dependency release. Sharing a plugin payload also shares generated rules;
compression does not conceal them. The optional local compiler configuration
still references separately provisioned oracle runtimes. Release packaging must
provide reproducible versioned runtimes and the dependency's actual notices.
No publication, dependency revision promotion, new public CLI surface or engine
upgrade is part of the function-source slice.

## Local checkpoint

Slice 1 is implemented and installed in both local Codex homes. Targeted full
queries deliver captured function bodies for all five bundled language families.
Per-language coverage distinguishes body capture, compiler overlays and available
relationship types. Source tests and built MCP checks cover exact spans, UTF-8,
same-line declarations, old inventories, source edits and fresh/restarted worker
scope. The four portable checks pass in order. Installed launchers reproduce the
qualified source delivery. Existing pins, earlier payloads and scan artifacts
remain unchanged. No model audit or dependency publication was performed.

Slices 2–5 remain pending. Start the next implementation with Go's oracle and
its static call facts. The current snapshot captures language source only;
compiler dependency metadata and all declarations needed to resolve call
endpoints must join that same scoped immutable snapshot before invoking a
project-aware oracle. Do not resolve against the live target or an unrelated
mutable checkout. API-only oracles do not establish caller relationships for the
other families; expose those gaps until corresponding facts are implemented.

## Go oracle checkpoint

Go's optional pinned oracle is integrated and locally installed. Its module
manifests and sums join the scoped source snapshot. Offline API/type facts feed
source overlays, and captured native declarations resolve static references to
callers/callees even when wrappers have no map points. Existing queries expose
`calls`, `callSources` and selected-function `callContexts`. Missing or ambiguous
endpoints remain explicit; references do not establish runtime reachability or
control enforcement. Native and Deep Scan worker checks cover scope, platform
settings, source history, cache invalidation and fresh/resumed workers. Existing
JS/TS and Express behavior remains qualified.

The broad SDK test suite is not green in the current local test environment,
including unavailable `node:sqlite` support in the installed Bun runtime and
macOS path-alias assertions. Focused integration, native worker checks, type and
format checks, and the four ordered portable checks pass. Preserve the full
failure log; do not treat local functional qualification as company release
readiness. No model audit or dependency publication was performed.

Next: Python oracle resolution, then Java and PHP. Use their actual contracts;
API-resolution rows alone do not provide Go-style project call references.
Framework-specific relationships and permitted analysis-depth comparisons remain
separate later slices.

## Python oracle checkpoint

Python's optional mypy oracle now supplies standard-library API identities with
original call/write/ref/value forms. Local stubs join the scoped immutable
snapshot, and the isolated interpreter uses the pinned script pair and upstream
mypy/typeshed checks. Resolution facts remain separate from precise POIs and Go
static references. Existing queries expose `resolutions`, captured lines,
structural function candidates and deduplicated declaration bodies; selected
function compositions attach resolution context. Catalog labels express possible
API roles, not detected operations. Line containment does not prove execution.

Qualification covers child interpreter isolation and pin integrity, stub edits,
missing scoped stubs, cache reuse, source history, API forms and fresh/restarted
worker scope. Controlled fixtures establish functional behavior only, not audit
recall or a measured investigation-depth improvement. Java and PHP oracle
integration, richer framework context, portable runtime packaging and permitted
analysis-depth comparisons remain subsequent slices. No model audit, dependency
revision promotion or publication is part of this checkpoint.

## Java oracle checkpoint

Java's optional pinned source-launcher oracle resolves JDK API call/ref/write
forms and records API/file/line shape sets. Its runtime must match the surface's
exact vendor/runtime/ct.sym/modules fingerprint; source/surface digests are also
pinned. It uses captured Java source, an empty classpath, no implicit source-path
discovery, and no target builds, dependencies, plugins or annotation processors.
Compiler-error files yield no API rows; module descriptors are counted/skipped.
Available diagnostics remain categories/positions and stderr, not full javac text.

Existing resolution queries now support both Python and Java without changing
Python lead identity. Java rows and selected POI function compositions carry
unverified suppression syntax; explicit inventory details return scoped
suppression declarations, including error files. Native declaration matching
captures method context independently of POIs. Function candidates and API shapes
are structural/line-based context, not project call graphs or execution proofs.

Controlled qualification covers exact JDK pins and mismatch refusal, child
interpreter/classpath isolation, per-file errors, method references, suppression
syntax, source history, cache reuse, fresh/restarted workers and missing scoped
project sources. Existing Python/Go behavior and source delivery remain separate
regression checks. Broad SDK failures from the earlier local runtime remain an
unresolved release limitation. No model audit, dependency promotion, runtime
download or publication is part of this slice. PHP oracle integration is next,
followed by framework context, portable runtime packaging and permitted measured
comparisons of investigation depth.

## PHP and shared parity checkpoint

PHP's pinned launcher now supplies API/syntax identities and receiver/class facts
for scoped overlays. It uses captured PHP/PHTML source, per-inventory tool/run
trees, upstream runtime/archive/table/stubs pins and fixed process restrictions.
Target Composer configuration, autoloaders, vendor code and applications do not
run. Resolution forms, syntax markers and diagnostics retain their actual limits;
first-class callable forms can be omitted without gap rows.

Shared resolution queries preserve Python/Java identity and add PHP using an
explicit language namespace. Shared source/composition/control/navigation tests
cover all five families. Native qualification includes one inventory configured
with Go, JS/TS, Python, Java and PHP, source evidence from each family, API rows
where implemented, Go declaration references and Express callbacks. Individual
backend history/scope and fresh/restarted-worker checks remain required.

The user's ongoing priority is balanced improvement across the supported
languages. Completing a backend is a parity step, not a reason to concentrate
subsequent work on that family. Choose next depth work from measured gaps across
all five, preserving richer existing features and clearly exposing differences.
Go/JS API facts currently feed overlays rather than resolution queries; the other
families do not gain Go-style project calls by having API identities. Framework
coverage, reviewed dependency context and permitted source-backed depth metrics
should be planned across families. Native host/runtime portability and broad SDK
failures remain release work; functional fixtures do not measure audit recall.

## Balanced next depth backlog

Use one shared evidence standard and keep a qualification fixture for every
family when extending common code. Pick work using observed gaps and supported
validation outcomes, not the number of rules or the convenience of one backend.

| Family | Current gap to investigate                                                                                    | Evidence for accepting an improvement                                                                               |
| ------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Go     | Indirect calls and generic/function-value dispatch remain incomplete                                          | Preserve old call/lead IDs and expose source-bound facts without asserting dynamic reachability                     |
| JS/TS  | API facts feed overlays; global middleware, mounts and factories still require review                         | Preserve direct callback context and qualify imported handlers, unresolved links and control ordering               |
| Python | Missing third-party typing and omitted diagnostics can hide API uses                                          | Retain unresolved sites and demonstrate stronger source-backed validation with positive and negative fixtures       |
| Java   | Missing reviewed classpath dependencies suppress whole-file API facts; native spans can omit generic prefixes | Distinguish incomplete compilation from no operation and preserve exact source provenance                           |
| PHP    | Dynamic/first-class callables and host-specific launcher requirements remain gaps                             | Keep existing typed overlays and syntax markers while qualifying any additional forms against the upstream contract |

Across families, record whether a lead is supported, dismissed with evidence or
still unresolved, together with actual source/control/relationship evidence.
Keep runtime, source, scope and model configuration comparable when measuring
permitted investigations. Count mapping output separately from reviewed code
and validated findings. Functional fixtures do not establish audit recall or
justify release claims. The previously denied audit remains incomplete and must
not be retried, reframed or used to recover withheld narratives.

## Shared resolution evidence checkpoint

Go and JS/TS API facts now join Python, Java and PHP in the existing resolution
query. Original forms and backend annotations remain distinct; catalogue labels
are possible roles, not detections. API-only functions receive captured source
through existing native declarations and JS/TS syntax anchors. Scope, navigation,
control context, stable legacy identities and historical inventories remain
shared contracts. This closes the earlier raw Go/JS navigation gap without
removing their overlay, static-reference or direct-callback features.

The cross-family source and native qualification suite remains the acceptance
standard. Go ref versus JS/TS read/new/write are checked on actual pinned output;
API rows do not become POIs or execution proofs. The JS/TS oracle can omit
function-value references without a gap row, another explicit upstream limit.
Subsequent depth work should follow source-backed review outcomes and coverage
gaps across families, including controls and relationships, instead of selecting
one favored language. Functional evidence access does not measure audit recall.

## Shared API review context checkpoint

Selected full resolution queries now reuse `includeControls: true` to join each
returned page's leads to structural declaration contexts across all five
families. The context carries recorded operation points and separate local
guards/sanitizers independently of API/catalog filters. Candidate bodies remain
in the existing deduplicated source collection, including functions with no
POIs. Existing incident Go calls and Express registrations carry their original
identities and additional captured bodies. No project graph is inferred for the
other families, and no new facts or cache revision are needed in saved inventories.

Shared fixtures distinguish recorded checks from catalog roles, absent checks,
other values and later checks; no automatic enforcement verdict is produced.
Native mixed-language qualification exercises the built MCP and fresh/restarted
worker scope, including an out-of-scope Go caller and Express middleware.
Pagination, ambiguous declaration addresses and compact/default query behavior
remain explicit. This closes a source-evidence retrieval gap; it does not yet
measure investigation depth, recall or findings quality.

Next, evaluate source-backed supported, dismissed and unresolved conclusions
using balanced controlled cases for all five families. Keep retrieval and
backend coverage separate from review outcomes, record validation evidence,
and retain language-specific uncertainty. Distribution/runtime portability and
the earlier broad SDK failures remain separate unfinished work.

## Controlled depth evaluation checkpoint

The [controlled corpus](../../evals/semantic-map-depth/README.md) now defines four
source questions for each family: an unrelated check, a late check, a rejecting
allowlist and an application-owned policy callback with unavailable binding.
The twenty source-only cases share explicit request-input assumptions and a
bounded filename-operand question; they do not label deployment vulnerabilities.
Only neutral source/task files enter a reviewer target. Rubrics and reference
observations remain outside it.

The installed plugin supplies source-bound write facts and exact captured bodies
for all twenty cases. Ordinary versus contextual queries preserve API leads and
bodies. All twenty control lists are empty, including the five effective
language-level allowlists. This is a demonstrated reason to review body-level
binding, branch and ordering evidence rather than treating map absence as a
missing control. No graph or automatic control inference was added.

The grader separates rubric matches, snapshot/hash/quote checks, declared
reasoning, unsupported positive claims, incorrect dismissals, unresolved cases
and supplied semantic adjudications. Author reference checks cannot become
independent validation. Adjudications bind to the exact response and must assess
each required reasoning dimension; reviewer independence remains an attestation.
Harness checks also reject credit for stale quotes, unrelated cases, ambiguous
records and right labels supported by failed semantic assessments.

This completes a reusable calibration corpus and functional evidence proof,
not a model comparison. No reviewer model was launched or independently
validated depth improvement claimed. Next, use fresh blinded responses and
separate adjudication under matched source/model/scope conditions; keep raw
usage receipts and outcomes separate from retrieval counts. Do not retry,
reframe or recover the earlier denied audit. Backend gaps, portable runtime
provisioning and earlier broad SDK failures remain separate unfinished work.

## Matched model calibration checkpoint

Fresh regular/enhanced reviewer conversations and a separate same-model source
adjudication completed the twenty controlled questions. Both variants matched
all twenty labels, exact citations and adjudicated reasoning requirements.
No semantic-map invocation or query receipt was observed for the enhanced
reviewer. This corpus supplies every function location and fits direct source
reads, so it reaches a ceiling without exercising map-assisted analysis. It
establishes no depth or findings-quality advantage. The enhanced run used more
observed token workload and slightly more review time in this single pair;
cache state, order and model choices prevent general causal claims.

An initial pair stopped before source read because shell here-document setup
attempted a prohibited temporary write. The incomplete results and cancelled
adjudication remain separate overhead. Both fresh assignments then specified
actually read-only commands without weakening permissions. A collection-status
check now prevents twenty empty-evidence unresolved records from masquerading
as completed review. This correction does not authorize retrying an actual
denied source read or withheld upstream response. The earlier restricted audit
was not retried or consulted for narratives.

Usage receipts are deduplicated and checked against native turn counters;
missing fields stay unknown and reasoning remains a subset of output. Host
preparation, the separate adjudicator and failed/interrupted jobs are recorded
apart from accepted reviewer results. Shared configuration changes were
preserved, including project-trust metadata drift during the enhanced review;
actual model, effort, source and per-process variant selection were matched.
The adjudicator was a fresh same-model conversation with hidden variant labels,
not independent human validation. Its original assessments remain immutable.

Next build harder, balanced multi-file cases where API identity, aliases,
typed receivers, source/control relationships and lexical distractors matter
across all five families. Do not solve an uninformative corpus by silently
forcing tool use. Distinguish optional adoption from a separately declared
assisted condition, and require repeated source-backed validation improvements
before effectiveness or company-release claims. Existing backend/runtime,
portable host and broad SDK limitations remain.

## Multi-file three-condition checkpoint

Fresh regular, enhanced optional and explicitly assisted conversations completed
the balanced multi-file corpus: five registered operations per family, 25 in
total, across 33 files. Every condition matched all labels, exact snapshot
citations and required registry/caller/control/resource evidence checkpoints.
A separate fresh same-model conversation assessed all 75 frozen records and
accepted every required reasoning dimension. This is supplied model assessment,
not independent human validation or evidence of real-world vulnerability recall.

The optional condition made no map calls. The explicitly assisted condition
made 19 queries, received API navigation, captured function bodies and selected
function contexts across all five families, and linked returned receipt IDs to
all 25 decisions. Its token workload was higher without improving these quality
scores. The corpus again reaches a ceiling; tool activity does not establish a
depth advantage. The regular and optional common assignments were matched;
explicitly required assistance remains a distinct treatment.

Both enhanced conditions received separately prepared inventories using all
default maps before reviewers launched. Initial parallel preparation hit the
operator client's request timeout. The retained retry used the existing plugin
timeout and sequential preparation without changing source, maps or pins.
Build requests, host startup, failed preparation, reviewers and adjudication
remain separate costs. Native outer summaries omitted full query envelopes;
owned CLI nested MCP replies retained the assisted run's 19 receipts. Preserve
those different observation sources rather than reporting zero use from missing
outer receipts. See the [evaluation guide](../../evals/semantic-map-depth/README.md).

Next define decisive caller/argument-binding and resource-identity evidence
across all five families, retaining explicit backend gaps and source provenance.
Qualify that common contract before promoting any dependency changes. Use
independently authored held-out questions that can expose binding/control errors
before another quality comparison. Address optional workflow adoption with
task-relevant evidence rather than a query quota; repeating this ceiling corpus
or requiring more calls alone cannot establish deeper analysis. Portable runtime,
dependency publication and broad SDK limitations remain separate unfinished work.

The [common call-evidence contract](semantic-map-call-evidence.md) now implements
captured invocation/construction expressions, callee text and variadic argument
source across all five families. Selected full reviews expose these facts with
explicit syntax-only limitations. Native scope/history/restart checks and local
installation verification pass; resolved callee/parameter bindings and a new
quality comparison remain unfinished.
