# Use semantic maps in Codex

The fork's plugin can build and query a structural inventory from any Codex
workflow. It returns labelled source locations and enclosing functions, with
coverage and freshness. A point of interest is an investigation aid, not a
vulnerability finding. No inference request is needed to build or query it.

## What the model uses

OpenSemantic Maps supplies the API vocabulary and generated matching rules.
Opengrep applies those rules to the authorized source snapshot. Our plugin
normalizes the matches into labelled points, anchors them to functions, saves
an immutable inventory, and makes it queryable through MCP. The optional
JS/TS compiler oracle adds type-based rules for supported Node and Express APIs.

Codex receives the inventory identity, freshness, coverage limits, and a
navigation index. It can query functions containing external-input sources and
distinct sinks, sinks without a recorded local sanitizer, or entrypoints without
a recorded local guard. Full results retain API labels, code, and locations.
Codex then reads the source, callers, and applicable controls to assess the lead.

Map API labels come from matching-rule metadata and are distinct from compiler
resolution facts. The stock engine pinned by this revision can lower a grouped
PHP property invocation such as `($object->callback)()` to an internal
`call_user_func` or method expression. It can therefore invent a named API
point or misrepresent the callee/arguments in syntax capture. The full captured
function source and separate compiler evidence remain available for review.
The previous local custom-engine preview corrected this case; its results do
not describe the stock engine. The
[label-fidelity investigation](../../../docs/plans/semantic-map-label-fidelity.md)
records that correction and the remaining alias, namespace, and callable
limitations. Inspect the written expression and available compiler evidence
before claiming a concrete API identity.

These joins use function co-location, not proven dataflow or a complete call
graph. A guard may be enforced by middleware outside the function, and a local
sanitizer may protect a different value. Unsupported APIs and code without a
matching seed still need review. The inventory supplements the existing scan
and finding-validation workflow; it does not produce vulnerability verdicts.

An enabled plugin exposes its tools to ordinary Codex workflows. Automatic
preparation applies to the managed workflows described below; tool availability
alone does not mean every Codex task invokes mapping or every reviewer uses it.

The [ownership and distribution model](../../../docs/semantic-map-distribution.md)
keeps map source in a separate project and bundles a pinned generated snapshot
with this fork, including that source revision's `LICENSE` and `NOTICE`.
The source is public at
[OpenSemantic Maps](https://github.com/ppcavalcante/opensemantic-maps) under
Apache-2.0. Pattern-only use reads the bundled artifact without fetching or
requiring a source checkout.

## Install the dependencies

Use the Node versions supported by the SDK package. Provide the exact Opengrep
version and source commit recorded in the bundled manifest and place its
executable on PATH outside the target checkout. The current source dependency
requires **stock 1.30.0** at commit
`43622ac0bd991ed85b0de359f0b626241194c26f`, built as its `docs/BUILD.md` describes.
A release download with the same version string is not necessarily that commit.
MCP status checks the version string; setup must establish source provenance.
The earlier `1.30.0-semantic.2` preview remains a different historical condition.
The first tester platform is macOS arm64. The Semantic Maps integration targets
macOS and Linux; Linux qualification is pending. Native Windows dependency
provisioning is outside the current release scope, without removing upstream
CLI/SDK platform behavior. See the
[platform plan](../../../docs/plans/semantic-map-platforms.md).
This checkout does not provide an engine download. The mapping runtime does not install or update
the executable. Local marketplace updates must preserve existing operator-owned
runtime provisioning; a raw generated stage does not contain machine-specific
PATH settings. Native-plugin provisioning does not change your shell's PATH;
CLI and SDK processes also need to inherit the pinned executable on PATH.
Python, Bash, jq, and the compiler oracle toolchains are not required for
pattern-only mode. The local compiler proof below additionally uses the trusted pinned oracle toolchain.

The npm archive carries all 16 current maps: Go standard library and ten Go
framework maps, Python, Java, JS/TS, Express, and PHP. C# is not yet included.
The [dependency manifest](../../../plugins/codex-security/semantic-maps/manifest.json)
records exact provenance and API-coverage counts.

Mapping invokes Opengrep with one matcher worker. Full-map preparation with the
engine's default parallelism exceeded 35 GiB of memory in local qualification.
The single-worker invocation retains the selected rules, complete captured
source, compiler context, and existing analysis options. Preparation time still
depends on the source and rules being analyzed.

## Enable the fork in a native Codex session

The npm CLI stages its bundled plugin for its own scans. For other native Codex
workflows, install the fork's built plugin through a local marketplace. From a
development checkout, after installing the SDK and MCP dependencies:

```sh
pnpm --dir sdk/typescript run build:plugin
node sdk/typescript/scripts/stage-local-marketplace.mjs
```

The second command prints a staging directory beneath `dist/`. Build outputs
are disposable: copy that entire marketplace to a durable local directory
outside generated build trees before registering it. With your installed Codex
CLI, use the absolute path of that durable copy:

```sh
codex plugin marketplace add /absolute/path/to/durable/marketplace
codex plugin add codex-security@codex-security-local
```

These are existing native Codex plugin commands. The stage script does not
change your Codex settings or install the plugin. Each staged payload has a
local development version containing its build time and content hash:
`<upstream-version>-local-dev.<epoch-ms>.h<digest>`. Codex activates the highest
cached version, so build order must precede the hash. Earlier hash-only local
versions could select an older payload when previous caches were retained.
The new development versions sort after those older local versions, so retained
older caches cannot win selection. Keep durable copies for rollback. Codex may
prune previous cache folders during installation; if restoring them for existing
or resumed workers, their versions must sort below the selected version.
Select the local fork in the host's plugin settings and disable a second copy
of the same plugin in that session. Start a new session after installation or
an update. Hosts with different plugin-management UIs may require the
corresponding local-marketplace workflow.

Verify an update through the tools registered in that fresh Codex session:
check the loaded skill/manifest version, then the semantic-map status response's
artifact source revision and engine version. Starting the installed MCP launcher
directly proves its runtime works; it does not prove which cached plugin Codex
will select at startup.

For company distribution, distribute the reviewed npm archive and staged
marketplace through the group's normal artifact channel. Publish only after
the selected dependency's publication terms and the intended platform's native
release qualification have been reviewed. This checkout has no
automatic remote publication step.

## Automatic workflow preparation

SDK prompts defer heavy optional mapping so the model can begin its workflow.
An owned native Standard conversation start begins mapping in the existing MCP
host. Loading its authoritative context joins pending preparation; SDK-registered
scans and other managed workflows start mapping when context is loaded. These calls immediately return `status: preparing` with
a `preparationId`.
Deep Scan also starts background preparation within its existing discovery
budget; fresh and resumed workers share its ID and effective environment.
Source review proceeds while mapping runs. Standalone validation, patching and
policy sessions request mapping when useful, and patch completion no longer
forces another inventory build. No new CLI flag is needed.

Later, call `get_codex_security_semantic_map_status` or
`query_codex_security_semantic_map` with `targetPath` and `preparationId`.
Pending replies return promptly; continue source review rather than repeatedly
polling. Once ready, queries use the saved inventory. Ready context summarizes
function counts and source/sink/control facets by file and composition kind.
Its navigation declares `includeControls: true` and retains operations even with
recorded checks; its counts are not counts of missing controls. Scoped queries
with that option return full points, stable lead IDs and separate local controls. The full function index, coverage lists and exact
diagnostic text are available through the existing status tool with
`{targetPath, inventoryId}`. Ordinary query replies carry coverage counts,
limitations and a details reference rather than repeating full diagnostics.
Source points, query receipts, pagination and diagnostic text remain intact.

Persisted background results carry `preparationStartedAt` and
`preparationCompletedAt`. These describe preparation including cache checks and
reuse, not isolated engine time; sealed pending reports are not updated later.

Background work belongs to its MCP host and cancellation signal. Host shutdown
or discovery cancellation stops it. If the host exits before a result is saved,
status reports unavailable; managed context can restart preparation, and queries
without IDs can prepare current source within their bound scope. The scan can
finish while mapping is pending; its sealed status stays unchanged if the
inventory becomes ready later. Mapping failure never blocks the source review.

## Inspect route and callback context

The existing query tool accepts `kind: "routes"` for mapped Express HTTP
registrations. Use navigation on a registration file, or specify an exact
callback file and function to find its registrations. With a function selector,
`path` selects that declaration; otherwise paths match registrations or resolved
callbacks. Existing operation filters, test handling and pagination apply.

Full replies include registration source, HTTP method, path expression/literal,
ordered callbacks, direct declaration references and unresolved reasons.
`callbackSources` deduplicates captured declaration bodies. Function navigation
also reports `registeredRoutes`; selected full function compositions supply
related `routeContexts` and callback source automatically. Navigation omits code.

Symbol lookup uses only captured JS/TS files in an in-memory TypeScript host.
No project code, tsconfig, plugins or external dependency code is executed or
loaded from disk. These references do not establish control enforcement or
runtime dataflow. Global middleware, router mounts, dynamic/factory callbacks,
mutable bindings and project-specific aliases need separate source review.
Worker scope still filters both registration and callback bodies, including on
restart. Older inventories remain unchanged and report unavailable route facts;
new preparation uses a new normalization cache identity. No CLI setting is added.

## Read selected function context

For a full composition query, provide a literal file `path` and the exact
`function` returned by navigation. Newly built Go, Python, Java, JS/TS and PHP
inventories return the captured body as each group's `source`, alongside the existing points and local
controls. It includes the source file hash and start/end locations (UTF-8 byte
columns, exclusive end); the reply snapshot and freshness apply to that body.
Read it before requesting the same source span again, then inspect callers and
middleware separately. It does not establish dataflow or control enforcement.

Bodies are omitted from navigation, point queries and broad composition queries.
Module-level points, incomplete engine spans and older inventories retain point
snippets. JS/TS uses the bundled syntax parser; Go, Python, Java and PHP reuse
the engine's enclosing-function spans. Available function columns distinguish
same-line declarations. A missing or invalid span is a coverage limitation,
not an inferred body.
A new normalization cache identity builds this context on the next preparation
without rewriting saved inventories. Explicit stale inventory queries return
captured historical bodies rather than mixing them with current source. No CLI
setting or additional tool argument is required.

Each new inventory also reports `coverage.languages`: selected map IDs, source
file and captured-function counts, whether compiler overlays ran, and available
relationship kinds per language. The ordinary coverage summary preserves that
matrix. Compiler overlays and Express relationships remain JS/TS-specific;
captured bodies in other languages do not imply compiler or call-graph parity.
Counts describe captured evidence, not completed audits or measured recall.

## Trace mapping use to review decisions

For a focused investigation, keep project/module context within the authorized
inventory scope and use query `path`/`function` to select evidence. Build paths
also restrict compiler inputs; selecting only an entry file can remove module
metadata or supporting declarations. Do not expand worker scope to compensate.

Full file queries with `includeControls:true` expose `captureContext`, including
captured source/function counts, file hash, recorded compiler-input counts,
compiler file-list membership, file binding counts and diagnostic counts. It
can explain an empty result without implying that no operations exist. A listed
file or configured backend does not mean successful resolution. Unknown legacy
metadata remains `null`; extra input counts cover recorded Go module/Python stub
inputs, not dependency-closure inference. Worker filtering and historical source
hashes apply. Existing diagnostic contexts/details retain full message text.

Use the question to find entry points, follow exact helper/caller source across
files, and check possible disproofs and genuinely unavailable facts. A guard
elsewhere, a different receiver/value or a same-name declaration can change the
conclusion. More returned records do not establish deeper analysis.

Composition groups and their index entries carry the same stable `leadId` for
a source snapshot, query kind and function identity. Successful query responses
add `queryReceipt` metadata with a unique ID, inventory/snapshot, filters,
returned count, and returned lead IDs. These additions preserve the existing
query results and pagination. A receipt records returned data, not source access.

For each selected lead actually investigated, the normal scan-draft tool can
retain an optional `semanticMap` object on its existing review surface:
`{inventoryId, leadId, queryIds, evidence, controls, findingRuleIds}`. Evidence
entries use repository-relative `path`, `startLine`, a `role` describing source,
sink, caller or control, and an `explanation`. Keep the existing disposition
and decision reason in the surface's `notes`. Reported outcomes link to actual
finding `ruleId` values; unresolved work keeps `needs_follow_up`. The plugin
reference includes a complete synthetic example.

After initial source orientation, reviewers check readiness at a useful review
checkpoint. When ready, use the threat model and file facets to select unanswered
security questions within scope. Put the question in the existing surface notes,
first query the selected kind and file with `view: "navigation"` and
`includeControls: true`. Copy an exact returned function into a full query, then
inspect source, callers and middleware to assess enforcement for the operation,
value and path. Assignments retain the question, target, scope, shared inventory
and scoped query. Preserve the trail through checkpoints, handoff and reduction.
They should not fetch the entire inventory or manufacture rows for every seed
to fill the tracker. Independent baseline reviews keep their own instructions.
Optional tracking does not block review or completion.

Finalization copies the recorded trails into
`scan.extensions.semanticMapReview`, explicitly labelled `reviewer-declared`,
and renders them in the report. Seals preserve those records on replay. The
local comparison helper links them to query receipts recovered from the original
task and reviewer logs, reports incomplete trails, and distinguishes selected
leads from separate reviewer records. Source evidence, controls and dispositions
remain reviewer claims; these metrics do not establish precision, recall,
exhaustive coverage or source access. Older scans without receipts report query
usage as unavailable rather than implying no queries occurred.

Unchanged source, scope, map release, and compiler configuration reuse the
immutable inventory. Edits create a new ID. The canonical scan manifest stores
host-owned mapping provenance and coverage limits; the report projects those
limits and rechecks source freshness at completion. Mapping coverage never
counts as reviewed-code coverage. Unavailable optional analysis becomes visible
context and the source review continues. Completed reports remain immutable.

## Local compiler proof

Compiler enrichment currently connects the trusted JavaScript/TypeScript Node
and Express oracle to the same pinned source snapshot. It uses pinned compiler
and typings packages from an installed semantic-maps toolchain. It does not
execute target scripts or load project tsconfig plugins or dependency code.
The same revision-specific configuration can also enable Go overlays/static
references, Python/Java API-resolution facts, and PHP API/type facts with scoped
overlays as described below. Unresolved imports and compiler resolution counts
remain explicit gaps.

For this local prototype, stage the exact committed oracle and generators from
the semantic-maps checkout into the chosen private state root. The helper uses
the checkout's installed `tools/oracle/javascript/node_modules` and
`.venv/bin/python`, requires the oracle's pinned Node version, and takes the
Express typings major explicitly (4 or 5). It does not install dependencies.
From the repository root:

```sh
node sdk/typescript/scripts/configure-local-semantic-compiler.mjs /path/to/semantic-maps /absolute/private/state 5
```

The helper stores configuration under
`semantic-maps/toolchains/<source-commit>/toolchain.json` in that state root.
Plugin releases select their bundled source revision, so preparing a new release
does not replace the configuration used by running servers. Existing shared
`semantic-maps/toolchain.json` configurations remain supported when no
revision-specific configuration exists.

Use that same existing `CODEX_SECURITY_STATE_DIR` when launching the SDK or
native plugin. This is operator-owned configuration outside the target, never
configuration accepted from scanned source. The runtime reports
`compiler-enriched` only when the oracle actually ran for selected JS/TS files;
without this setup it reports `pattern-only`. This local setup is not yet a
portable compiler distribution or company release installer.

Run the repeatable synthetic integration proof with the built plugin and pinned
Opengrep on PATH:

```sh
node sdk/typescript/scripts/prove-local-semantic-maps.mjs /path/to/semantic-maps
```

It demonstrates an Express request passed through a generic helper: patterns
alone miss the source/sink group and compiler enrichment recovers it. It also
checks unchanged-source reuse, refresh after editing, unsupported-file
reporting, and preservation of the original inventory. It prints the temporary
proof directory and inventory identities. It makes no inference requests.

## Ask for a map

In a session with the fork enabled:

> Use the semantic-map workflow to inventory this repository's src directory.
> Show functions containing external input and process execution, along with
> the source snapshot and coverage limits. Do not treat the points as findings.

The workflow uses three model-visible tools:

| Tool                                     | Inputs and result                                                                                                                                        |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_codex_security_semantic_map_status` | `targetPath`: report maps, provenance, coverage, and engine availability                                                                                 |
| `build_codex_security_semantic_map`      | `targetPath`, optional `paths`, `excludePaths`, `maps`: prepare or reuse a private inventory and return `inventoryId`, snapshot, freshness, and coverage |
| `query_codex_security_semantic_map`      | `targetPath`, optional `inventoryId`, filters and query kind: return a page and current source freshness                                                 |

Targets are absolute local directories. Scope paths are literal paths relative
to the target; exclusions win. An omitted paths list means the whole target;
an empty list selects no files. Git targets use tracked and non-ignored
untracked files. Non-Git targets enumerate regular files, excluding VCS
metadata. Source links are skipped. The engine reads a private source copy and
never runs project scripts. Inventories live beneath the existing private
Codex Security state root's `semantic-maps/` directory.

Query `kind` accepts `points`, `source-sink`, `sink-sanitizer`, or
`entrypoint-guard`. Optional `view: "navigation"` returns compact function
anchors, lead IDs, point/control counts and role facets for compositions, or
point labels and locations without code for point queries. The default
`view: "full"` preserves all evidence and existing result shapes. Copy an exact
returned function into a full query; do not guess export names. Issue map
queries separately from large source-output commands. In code orchestration,
retain successful `structuredContent`, emit metadata separately from one selected
declaration or caller packet per outer reply, and retain the full reply for
errors. Keep source identities, full bindings, controls, values and gaps intact.
The plugin reference provides a staged emission recipe; metadata and projections
do not establish that the referenced source was inspected. Large selected contexts
can be emitted as exact components with their original query receipt, declaration
identity and component path. Such fragments leave their siblings uninspected and
do not establish complete-record delivery. Coverage summaries
retain limitation text at its most specific available backend level, omitting
identical inherited copies from parent arrays. Explicit inventory details remain
complete and unchanged.
Saved inventories share identical per-binding diagnostic record sets internally
and restore their full inline fields when read. Historical inline inventories
remain readable; diagnostic messages, ordering and public query fields stay intact.
Current preparations use a new cache identity so older processes do not discover
the new storage format through their existing cache. Saved inventory IDs remain
historical and are not rewritten.
Navigation aids selection; inspect full evidence and source before deciding.

Filter points by `role`, `facet`, exact `api`, literal
file/directory `path`, or exact `function`. `offset` defaults to 0 and `limit`
to 50; follow `nextOffset`. Tests are omitted unless `includeTests: true`.
Source-sink considers http-request, cli-arg, env, and ipc sources by default;
`allSources: true` also considers outputs such as file reads and network
responses. A dual-role point does not intersect itself.

`includeControls` defaults to false, preserving the existing absence queries and
response shapes. With `includeControls: true`, sink/sanitizer and entrypoint/guard
compositions retain matching operation groups regardless of recorded checks.
Every composition returns separate `controls` with all same-function guard and
sanitizer points, independently of operation filters. Checks are not matched to
values, execution order or paths. An empty list does not account for enforcement
in callers or middleware. Point queries are unchanged; group pagination and lead
identity remain stable, and query receipts record the option.

Omit `inventoryId` when querying to prepare or reuse current source automatically. Supply an ID to inspect that historical snapshot. Saved IDs can be shared across workflows and survive MCP restart. Deep Scan
workers also have the tools; their target, include paths, file paths, and
exclusions come from the coordinator and constrain build/query results on
fresh and resumed workers. Each inventory keeps separate scope and state.

## Interpret the result

The result reports its actual mapping mode, API coverage, unsupported files,
skipped source links, unanchored points, engine diagnostics, and source
freshness. Queries on changed source return `stale` and describe the saved
snapshot; omit the ID to refresh before relying on current-source analysis.

Without a configured compiler toolchain, JS/TS includes syntax-derived
function anchors from the pinned bundled TypeScript parser; it loads no
tsconfig, imports, or project plugins. Go, Python, Java and PHP retain the
engine's exact enclosing-function source where complete spans are available.
Framework receiver/callback shapes can
still be missed. Corpus recall figures do not establish recall on a new
repository, and zero unreviewed API symbols does not mean every call site was
found. Engine errors and ignored files can reduce coverage.

Presence or absence of a recorded check does not prove that a particular
operation is protected or vulnerable. Read the actual source and enforcement
path. For a diff, inspect deleted baseline source separately. After a fix,
rebuild and verify behavior; disappearance of a point does not prove the fix.
An unavailable optional map does not stop the existing security audit.

Maintainer implementation order and qualification evidence are recorded in
the [integration plan](../../../docs/plans/semantic-map-integration.md).

## Optional Go oracle

The existing revision-specific `semantic-maps/toolchains/<commit>/toolchain.json`
can include the following operator-owned runtime alongside its JS/TS settings:

```json
{
  "go": {
    "oracleExecutable": "/opt/semantic-tools/go-oracle",
    "oracleSha256": "sha256-of-the-pinned-oracle-executable",
    "goExecutable": "/opt/golang/bin/go",
    "goVersion": "go1.26.6",
    "moduleCache": "/opt/semantic-tools/reviewed-go-modules"
  }
}
```

This is local toolchain configuration, never a target-repository configuration
or a new CLI flag. Build the oracle from the same Git revision as the bundled
maps. The source directory must carry that revision's `build`, `schema`, Go
maps and API surfaces. The existing configuration helper prepares those source
files and preserves other runtime fields from that same revision; provisioning
the Go executable, oracle binary and reviewed dependency cache is separate.
Omitting `moduleCache` uses an empty cache inside the inventory. No target
dependencies are downloaded during analysis.

Go module manifests and sums join the source snapshot only when Go is configured
and those files are within the assigned scope. They are recorded as
`compilerInputs`, not source-file counts. Their edits change inventory freshness
and cache identity. No ancestor manifest is read to expand a narrow worker's
scope. Missing manifests or outside-root local replacements prevent oracle
analysis for the affected module; pattern matching remains available. The
adapter disables live workspaces, automatic toolchain selection/downloads,
cgo and inherited Go flags. Runtime version and oracle digest must match the
operator configuration. The target application and its generation scripts do
not run.

`kind: "calls"` queries Go declaration references. Paths and function names
select either endpoint; role/facet/API filters inspect points at resolved
endpoints. Full replies include unique `callSources`; navigation omits bodies.
Selected full function compositions attach incident `callContexts` and avoid
repeating the already supplied function body. Both endpoints must be in worker
scope. An ambiguous declaration address stays unresolved.

The pinned oracle emits function declaration addresses, not call-site spans.
Interface dispatch, function values and unsupported generic-call forms may be
absent; nested-closure references may be assigned to their named outer function.
Dependencies missing from the offline cache produce explicit diagnostic and
coverage gaps. None of these references proves execution, dataflow or an
operative guard. `coverage.compiler.go` retains analyzed-module and checked-file
information, API-use/reference counts and full diagnostics; ordinary replies
summarize diagnostic size while inventory details preserve complete text.

Standard Go `GOOS` and `GOARCH` values can flow through the existing process or
SDK worker-runtime environment into native plugin and Deep Scan worker MCP
processes, including resumed workers. When unset, Go uses its host defaults.
There is no wrapper-owned platform flag or enum. Go workspaces and inherited
`GOFLAGS` are intentionally overridden by the offline oracle adapter; ordinary
worker shell settings remain unchanged. The pinned oracle's package heuristic
can omit local call edges for undotted module paths, another explicit coverage
limitation.

## Optional Python oracle

The revision-specific operator toolchain can include a separate Python oracle
runtime. It is independent of the existing `pythonExecutable` used by overlay
generators:

```json
{
  "python": {
    "executable": "/opt/semantic-tools/python-oracle/bin/python",
    "platform": "darwin",
    "sourceSha256": {
      "oracle": "sha256-of-pinned-oracle.py",
      "resolve": "sha256-of-pinned-resolve.py"
    }
  }
}
```

Provision the pure-Python mypy environment from the same revision's hash-pinned
`tools/oracle/python/requirements.txt`. The oracle checks its mypy version and
bundled typeshed digest and resolves for Python 3.14. Its platform argument is
passed unchanged to the upstream oracle, which accepts `linux`, `darwin` and
`win32`; this is analysis configuration, not a promise of qualified host support.
The existing configuration helper copies the pinned Python scripts and preserves
same-revision runtime fields; provisioning the interpreter remains separate.
No CLI flags or target dependencies are added.

In-scope `.pyi` files join `compilerInputs`, snapshot freshness and cache identity
without increasing source-file counts. Scope excludes ancestor or sibling stubs
when they are not selected. The interpreter runs in isolated mode with only the
trusted oracle directory added to its import path. Mypy receives captured files
and stubs, uses its pinned stdlib, ignores project configuration/plugins, and does
not execute target code. Missing imports and unchecked or ambiguous sites remain
explicit coverage gaps. The pinned oracle does not emit every mypy diagnostic;
zero gap rows do not establish type correctness or complete resolution. Failure retains diagnostics and uses no partial Python
facts; pattern matching remains available.

Use the existing query tool with `kind: "resolutions"`. Each result carries a
stable snapshot-scoped `leadId`, resolved `api`, original `form`
(`call`, `write`, `ref` or `value`), file/line, possible `catalogLabels`, captured
line `source`, and structural `functionCandidates`. Paths, function names and
API filters select facts; role/facet filters apply to catalog labels. Full
replies include deduplicated `resolutionSources`. Navigation omits code.
Selected full function compositions attach `resolutionContexts` and only
additional function bodies; broad navigation reports `relatedResolutions`.
Workers return facts and bodies only within their assigned scope, including on
restart. Explicit old inventories preserve historical facts and source; they
report stale after source or captured-stub edits.

These are line-based API identities, not exact expression spans or project call
edges. Multiple uses of an API/form on one line are deduplicated. A callable
value is not a call, and a catalog sink label does not establish a sink operation.
Function candidates mean line containment, including outer declarations; defaults,
decorators and nested closures can execute in another context. Review actual
source and value flow before reaching conclusions. Resolution facts remain
separate from POIs and do not change co-location query semantics.

`coverage.compiler.python` retains platform, checked files, resolved API-form
rows, gap counts, exact upstream gap rows (category/file/line) and diagnostics. Ordinary query summaries retain counts and
limitations; explicit inventory details retain complete lists and diagnostic
text. Per-language `resolvedApiUses` describes these facts while
`compilerOverlays` remains false for Python. Historical inventories without
Python facts report that absence explicitly when queried for resolutions.

## Optional Java oracle

The revision-specific operator toolchain can include:

```json
{
  "java": {
    "executable": "/opt/semantic-tools/pinned-jdk/bin/java",
    "oracleSha256": "sha256-of-pinned-JavaMap.java",
    "surfaceSha256": "sha256-of-pinned-java-api-surface.txt"
  }
}
```

The helper prepares `tools/oracle/java/JavaMap.java` and
`coverage/java-api-surface.txt` from the bundled revision and preserves existing
same-revision runtime settings. Provision the exact JDK recorded in the surface:
the oracle compares vendor, runtime, `ct.sym` and `lib/modules` hashes against the
surface header and emits its own matching fingerprint. A different patch or host
build can fail this check. Do not edit the header to make another JDK pass.
The current contract analyzes release 27. Runtime packaging and qualification on
other hosts remain separate work; no target dependencies are downloaded.

The Java source launcher runs the trusted oracle with an empty launcher classpath
and an explicit executable. Its environment omits JVM injection variables and
inherited classpaths, as required by the pinned oracle. Existing Deep Scan worker
shell settings remain intact; the override applies to oracle subprocesses, in
fresh and resumed workers. Each inventory has its own empty classpath directory.
The oracle analyzes captured Java source and the pinned JDK without target
builds, classpath discovery, source-path imports, annotation processors, plugins
or target execution. Maven/Gradle configuration and third-party jars are not
loaded. Missing selected project sources or dependencies cause explicit error-file
counts. `module-info.java` is counted and skipped. No API facts are emitted for a
file with compiler errors, even when other methods in that file are valid.

Use the existing `kind: "resolutions"` query for Python and Java. Java rows add
`language: "java"`, retain `call`/`ref`/`write`, and carry `shapes` joined by
API/file/line. A method reference is not a call. Multiple shapes can describe
different expressions or forms on one line; they are not exact call-site spans
or project edges. API catalog labels, captured line `source`, structural
`functionCandidates`, stable lead IDs and deduplicated `resolutionSources` follow
the existing resolution interface. Navigation omits code; selected full function
compositions attach `resolutionContexts`. Python lead IDs remain unchanged.
`resolutionAvailability` distinguishes absent Python/Java facts from a successful
analysis that produced no API rows.

The suppression sidecar contains syntactic `SuppressFBWarnings` declaration
ranges, literal keys and counts of other values. API rows and selected full POI
compositions attach relevant `suppressionContexts`; inventory details return
scoped `javaSuppressions`, including syntax retained from error files. Broad
function navigation reports `declaredSuppressions`. These facts do not validate
the annotation's identity or effect, establish a guard, or justify dismissing a
lead. They are line-based declaration ranges, not general method spans. Native
structural matching captures method declarations for source delivery separately.

`coverage.compiler.java` reports the emitted JDK fingerprint, checked files,
resolved API-form rows, shape vocabulary, suppression count, gap categories,
upstream category/file/line rows, stderr and limitations. The pinned oracle omits
javac's full diagnostic text; the wrapper preserves what it emits. Ordinary
query summaries retain counts and omit diagnostic lists; inventory details keep
complete available text and lists. Refused runs accept no partial stdout or
sidecar facts and retain pattern matching with an explicit failure. Source edits
create fresh inventories; explicit old IDs and restarted scoped workers retain
captured facts, bodies and suppression syntax. Neither these facts nor zero
reported gaps establishes dataflow, runtime reachability or audit completeness.

## Optional PHP oracle

The existing revision-specific operator toolchain can include:

```json
{
  "php": {
    "executable": "/opt/semantic-tools/pinned-php/bin/php",
    "phar": "/opt/semantic-tools/phpstan/phpstan.phar",
    "sourceSha256": {
      "tools/oracle/php/launch.py": "sha256-of-pinned-source"
    }
  }
}
```

The `sourceSha256` object above is abbreviated. Record a digest for every file
in the adapter's `phpSourceFiles`: the launcher, extension, tables, lock, process
helper, surface, map, roles and overlay generator dependencies. Prepare them from
the same Git revision as the bundled maps. The existing configuration helper
copies these sources and preserves same-revision runtimes. It does not install
PHP, PHPStan or target dependencies.

The pinned launcher verifies the PHP binary hash, runtime version and module
list, PHPStan archive and signature-file hashes, and the surface/stubs binding.
Its trusted inputs are copied into each inventory's private tool directory so
concurrent scans have separate mutable run trees. It runs under isolated Python
and removes inherited PHP ini/debug settings. The launcher then supplies its own
fixed PHP configuration, filesystem restrictions, process supervision and time
budget. The wrapper does not replace those with another policy. This is the
pinned PHPStan PHP 8.6 analysis model; the runtime must match the lock. The current
launcher is Unix-specific, and host runtime hashes need separate qualification.

PHPStan receives only captured PHP/PHTML files and pinned stubs. Target Composer
configuration, autoloaders, vendor code, plugins and application code are not
loaded or executed. Receiver and project-class facts generate file-scoped
compiler overlays with the upstream generator; gap categories and raw
category/file/line rows remain in `coverage.compiler.php`. Refused runs accept
no partial facts. An overlay generation error preserves actual API facts and
reports the missing overlay explicitly. The launcher emits selected extension
stderr and categorized PHPStan errors, rather than full diagnostic messages;
the wrapper retains the text it receives.

`kind: "resolutions"` now returns Python, Java and PHP facts. PHP rows retain
`language: "php"`, original call/ref/write form, possible catalog labels,
captured lines and structural function candidates. A `literalIncludeOperand`
marker describes syntax only; it does not prove a safe path or trusted content.
Some first-class callable forms, including `strlen(...)`, can be omitted without
a gap row by the pinned oracle. Zero gaps or no row never establishes complete
resolution. Typed facts and overlays do not provide project call edges,
execution proofs or dataflow. Existing source delivery, compact navigation,
selected function contexts, stable IDs, scope and historical freshness apply.
Python and Java lead identities are preserved.

## Capability parity and qualification

Every family shares source capture, map POIs, function compositions, local
control context, stable evidence, pagination, scope, freshness and compact
navigation. Compiler and relationship facts have different contracts:

| Family | Compiler facts used                                               | Resolution query               | Additional relationships           |
| ------ | ----------------------------------------------------------------- | ------------------------------ | ---------------------------------- |
| Go     | API/type facts and typed overlays                                 | Not exposed as API rows        | Static declaration references      |
| JS/TS  | Node/Express oracle and typed overlays                            | Not exposed as API rows        | Direct Express callback references |
| Python | mypy standard-library identities and gaps                         | API forms and captured context | No project call graph              |
| Java   | javac JDK identities, shape sets and suppression syntax           | API forms and captured context | No project call graph              |
| PHP    | PHPStan built-in identities, syntax/type facts and typed overlays | API forms and captured context | No project call graph              |

A missing capability is distinct from an analysis producing zero rows. Inspect
per-language coverage and `resolutionAvailability`; compiler integration does
not imply equivalent recall or framework support. Shared changes are qualified
against all five families, including a mixed configured inventory, and each
backend's source history and worker scope. Language-specific work must preserve
the shared contracts and existing relationships. Subsequent priorities should
follow measured source-backed gaps across the supported families rather than
concentrating on whichever language has the richest current tooling.

## Shared resolution evidence

The existing resolution query now includes all five language families. Go and
JS/TS API outputs continue to drive overlays and are also retained as inventory
facts. Go rows are tagged `language: "go"`; their call/ref/write forms include
named type conversions classified as call by the oracle. JS/TS rows are tagged
`language: "javascript"` and keep call/new/read/write/event forms. A constructor,
property read, function value or event classification must not become a call
verdict. Other families' forms and established lead identities remain unchanged.
Go static call edges and Express routes keep their existing independent meaning.

Path, function, API and catalog-role/facet filters, source-line hashes, structural
function candidates and deduplicated declaration bodies work through the same
interface. API-only functions can supply source even with zero mapped POIs;
resolution facts remain separate from detections. JS/TS bodies use captured
syntax anchors for declarations containing a returned API line. Multiple or
outer declarations remain candidates, without asserting execution in them.
Navigation omits code; selected full function compositions attach the additional
resolution context. Scope and historical freshness apply to every family.

JS/TS retains upstream row annotations as `oracleShape`, `literalArgumentIndexes`
and `dependencyReceiver`. A shape follows upstream priority among uses sharing
API/form/file/line. Literal indexes apply only to call/new rows and are common
to every call/new of that API on the line; they do not prove safety. Receiver
provenance describes typings, not loaded project code. The existing diagnostic
channel keeps runtime/typing pins and unresolved/error rows without interpreting
external typing-file origins as source API locations. `coverage.compiler.javascript`
adds checked files and resolved-use counts; per-language coverage retains these
counts alongside existing point and overlay measures.

`resolutionAvailability` independently reports Go, JS/TS, Python, Java and PHP.
A configured runtime is distinct from an applicable oracle having run. Old saved
inventories do not acquire Go and JS facts retroactively and continue to describe
historical source; current preparation uses a new normalization cache identity.
Some JS/TS function-value references and diagnostics can be omitted by the
pinned oracle. Go dynamic/interface/generic calls remain incomplete. Inspect
available gaps and actual source; this interface does not establish complete
resolution, dataflow, runtime reachability or improved audit recall.

## Selected API review evidence

All five resolution families support a selected full query using the existing options:

```json
{
  "kind": "resolutions",
  "path": "src/handler.py",
  "function": "handler",
  "includeControls": true
}
```

Copy the file and function from navigation; use an exact literal file path. The
reply adds `resolutionFunctionContexts`, deduplicated by declaration address.
Each context contains `reference`, `resolutionLeadIds` for leads on the returned
page, recorded operation `points`, and separate local `controls` for guards and
sanitizers. Context points and controls are independent of API/catalog-label
filters. Catalog roles do not become detections. API-only declarations retain
empty evidence lists and their captured bodies in `resolutionSources`.

Existing incident Go static calls and Express callback registrations appear as
`callContexts` and `routeContexts` when captured. Additional declaration bodies
use `callSources` and `callbackSources`; candidate bodies in `resolutionSources`
are not repeated. Other languages receive no inferred project graph. Missing
relationships require checking coverage and source. Worker scope and test
filters apply to contexts and related source, including restarted workers.
Saved inventories use only their captured facts; no rebuild or normalization
change is required for this query-layer addition.

Pagination selects API leads before contextual evidence is joined. Ambiguous
structural declaration candidates stay separate. Navigation, broad queries and
queries without this option preserve their existing shape. Neither API forms
nor lead identities change. Checks are not matched to values, execution order
or branches; empty controls do not establish missing protection in callers or
middleware. Inspect source and record supported, dismissed or unresolved
conclusions through the existing review workflow. These packets are not
validation verdicts or proof of deeper audit results.

Each selected API `resolutionFunctionContexts` entry also includes
`resolutionContexts` for all captured same-declaration API facts, independently
of API/catalog selection filters. Constructors with no catalog labels can
therefore remain visible beside a selected base-writer method labeled file-write.
This resource-identity counterevidence still needs source validation: structural
containment does not connect a constructor, receiver, value or guard. Scope and
test filters apply before context selection, and captured bodies are deduplicated
across the additional facts. Primary results, lead IDs, pagination and receipt
selection are unchanged. Collateral API facts need their own query receipt if
selected as a different review lead. This query-layer extension uses saved facts
without a rebuild, cache revision or new CLI/tool argument.

### Compiler binding evidence

Provisioned protocol-1 compiler toolchains add `callBindings` to selected full
function review contexts with `includeControls:true` across all five language
families. The `bindingAvailability` list identifies backends that returned this
versioned evidence. Older inventories retain their original facts and have no
binding capability; current mapping rebuilds the earlier normalization version.
No Codex Security CLI or tool arguments are added.

Records contain exact captured call, actual, declaration and formal source,
full-file hashes, snapshot and compiler/toolchain provenance, static dispatch
and receiver state, explicit gaps and positional associations. Only gap-free
static declarations with exact positional counts receive `bound` status.
Genuine zero-formal declarations may have an empty complete association list;
empty variadic calls remain partial. Named/default/optional/spread/variadic and
receiver forms do not receive guessed positional associations. Supported targets
are free project functions and Java static project methods. Missing records
never establish absence of calls.

The existing oracle pass writes an optional version-1 JSON sidecar. Maintainer
provisioning reads its capability from the committed dependency source and
stages the helper files with the other pinned compiler inputs. Omission preserves
the established oracle API output. The experimental evaluation adapters are not
shipped as an additional compiler runtime. The dependency integration patch and
native qualification helper are in `evals/semantic-map-depth/bindings`.

Workers receive only scoped call and target source, including after restarts.
An off-scope target loses its body, formal source and associations while the local
call remains unresolved. Navigation, broad queries, primary lead IDs and receipt
selection are unchanged. Static association establishes neither runtime callable
identity, value propagation, reachability nor effective controls; source review
and independent validation remain necessary.

Selected full reviews can include `callerBindingContexts` from the saved binding
facts. A frame's captured target must match the selected declaration's exact
source bounds and full-file hash. Its caller candidates retain captured source
and other local binding frames, including callers with no API points. This adds
one incoming declaration step, with source containment and partial-form gaps
explicit; it does not infer a runtime call chain or propagated values. Scope and
test filtering happen before these joins. Existing arguments, lead IDs,
navigation and receipt selection are unchanged. Historical inventories need no
rebuild for this query-layer addition when they already contain binding facts.

### Continue through helpers without API leads

An exact file/function selection in the existing full query with
`includeControls: true` can return `functionContexts` even if primary `results`
is empty. Each context includes its captured declaration source, structural
reference, local points and controls, resolution facts, call syntax and available
binding contexts. The same selection can follow an incoming caller reference to
inspect another step. This works across Go, JS/TS, Python, Java and PHP; it uses
saved source and existing compiler evidence without running the target.

Primary lead selection and pagination stay separate. API/role/facet filters do
not suppress the explicitly selected declaration's local evidence. Declarations
already supplied by composition or API review contexts are not duplicated in
`functionContexts`. Worker paths, exclusions and test filters still apply.
Explicit inventory IDs retain their captured source after edits and restart.
An absent declaration or binding is a coverage gap, not proof of unreachability;
static steps do not propagate values or establish effective control enforcement.

Go resolution output retains the pinned oracle's `lit`, `key` and `decl` forms
alongside `call`, `ref` and `write`. These identify named-type composite literals
or allocations, written identifier keys, and declarations with recognized
parameter signatures. They are source/type evidence and remain distinct in
query identities; none establishes a call, registered handler or vulnerability.

### Partial method and diagnostic evidence

Qualified compiler sidecars across the five families can now carry project
`method-declaration-candidate` records and exact written `receiverSource` spans.
They remain partial, with no complete positional associations or inferred
runtime receiver identity. Selected caller contexts can follow these declaration
candidates by complete source bounds and hash. Implicit receivers and class
qualifiers retain their distinctions; inspect aliases, overrides and source.

Full selected reviews expose available `bindingDiagnosticContexts` for the
selected language, with raw diagnostic text and the original project count.
Frame-local diagnostic context covers call/target files. Worker scope filters
records without clearing project uncertainty. Test diagnostics can affect the
pass independently of test-source query filters. A missing record or an empty
local list does not justify removing `compiler-diagnostics-present`. Saved
inventories without diagnostic metadata retain that absence.

Diagnostic contexts list affected scoped files and messages for the selected
file. A full query with a literal diagnostic path and `includeControls: true`
can inspect that file without a function selector; the existing status call
with `inventoryId` retains all available scoped diagnostic records. No extra
CLI flag or MCP argument is required. Compiler-selected declarations without
API/call-syntax leads are captured from verified bytes and full source bounds;
current inventories rebuild under normalization 13.

### Assignment and return evidence

New inventories capture plain assignments/initializers and explicit returned
values across Go, JS/TS, Python, Java and PHP. This syntax evidence also works
without compiler overlays. With the existing full exact file/function query and
`includeControls:true`, selected composition, API and helper contexts receive
`valueSites`; incoming caller packets retain their local sites as well. The
reply's `valueSiteAvailability` distinguishes older inventories. No CLI flag,
new tool argument, dependency pin or compiler setting is required. Current-source
reuse advances to normalization 13; saved historical IDs retain their evidence.

A site retains its captured syntax source and hash, assignment/return kind,
nullable destination and value spans, explicit capture gaps, and innermost captured function candidates.
Original UTF-8 source, rather than normalized matcher text, supplies the code. Matcher initializer spans can omit declaration prefixes such as `const` or a Java type; full function source retains that context.
Nested captured function sites remain separate; incomplete capture can omit a
nested scope. A property destination is syntax, not proven receiver identity.

`callSiteIds` and `bindingIds` associate only a value expression equal to an
entire exact captured call span and full-file hash. Thus `saved = choose(input)`
can link a call result to a destination, while `saved = wrap(choose(input))`
associates only the outer call directly. Expressions containing a call plus
other computation do not receive that association. Static/method dispatch,
argument associations and diagnostic gaps keep their original meaning. Calls
without a compiler target can still have result-use syntax. The pinned JS matcher
can report a whole compound assignment as its value; overlapping destination
and value spans keep explicit gaps, a null value and no direct result links.

Selected reviews and caller packets also expose `bindingValueContexts`: each
links a binding ID to its exact captured target reference and local value sites.
Full declaration bounds and file hashes establish this join, independently of
display names. The returned reference supports the next helper query; original
binding source, formals and dispatch gaps remain unchanged. Excluded targets
have no packet. This does not prove a runtime callee, return path or propagated
value.

Review return expressions in the selected callee and assignments in its callers,
then validate actual/formal substitutions, order, branches, exceptions, aliases
and receiver construction in source. These packets do not propagate values,
identify reaching definitions or prove controls. Setters/magic methods can
intercept property assignments. Compound updates, implicit/named returns and
unsupported syntax may be absent, so empty lists do not prove absence of writes
or returns. Scope, test filtering, freshness and worker restarts retain their
existing contracts; API points, selected lead IDs and navigation remain unchanged.
