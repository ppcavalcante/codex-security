# Semantic maps in Codex

## Goal and decisions

Give every Codex workflow in an enabled Codex Security plugin session a shared,
queryable inventory of security-relevant source locations. Points of interest
(POIs) guide investigation; they are not vulnerability findings or proof of a
dataflow, effective sanitizer, or enforced guard.

The local prototype includes host-driven preparation, immutable reuse and refresh,
shared worker seeds, report provenance, and configured compiler context for Go,
Python, Java, JS/TS, and PHP. Native
company platform qualification and CI automation follow the local proof.

Decisions confirmed by the user:

- Support macOS, Linux, and Windows.
- Use a separately installed, pinned Opengrep executable.
- Distribute the fork to the company group. Treat semantic maps as a future
  open-source dependency; local development may read the owner's checkout.
- Expose the capability through model-visible MCP tools, available outside a
  managed scan as well as during security workflows.
- Preserve existing CLI commands, flags, defaults, authentication, and scan
  isolation. No new public CLI or environment settings are needed.

## Requirements and acceptance

1. A versioned map artifact identifies the semantic-maps commit, required
   engine version, rule digests, vocabulary, and per-map API coverage. Package
   consumers need neither the source checkout nor its generators or corpora.
2. The runtime uses Node APIs and a trusted external Opengrep executable.
   It requires no Python, Bash, jq, source build, network request, or model
   request to produce or query a pattern-only inventory.
3. Inventory creation binds an explicitly supplied local target and scope,
   selects matching map languages, scans explicit files, and retains engine
   diagnostics and scan scope. Unsupported files and missing anchors remain
   visible as coverage limitations. An empty inventory is distinguishable from
   unavailable or failed analysis.
4. POIs retain API, role, facet, map provenance, file/range, enclosing function,
   and source evidence. JavaScript/TypeScript function identity includes its
   starting column, so adjacent arrows on one line cannot merge.
5. Queries support POI filters and the existing composition semantics:
   source-sink, sink-sanitizer, entrypoint-guard. External sources and distinct
   sites are the default source-sink semantics. Tests are excluded by default.
   Results are paginated without imposing a maximum inventory size.
6. Saved inventories survive MCP restarts. Queries bind the target explicitly
   and report freshness against the selected current file contents and file
   list. A changed target never masquerades as the original snapshot.
7. Mapping cannot write into the target, execute repository tools or scripts,
   follow source links outside the target, or acquire credentials. Reuse the
   wrapper's existing path and executable protections. Retain diagnostic text.
8. The installed plugin exposes and exercises the tools. Shared workflow
   guidance explains when to use them, their limitations, and how to continue
   investigation when mapping is unavailable. An optional inventory failure
   does not stop an otherwise valid scan.

## Architecture

```mermaid
flowchart TD
  W[Codex workflows and agents] <--> M[Semantic-map MCP tools]
  M <--> I[Inventory lifecycle and queries]
  H[SDK and native scan lifecycle] --> I
  I --> P[Shared discovery context]
  I --> R[Sealed mapping provenance]
  I --> C[Configured compiler facts and overlays]
  I --> E[Trusted pinned Opengrep]
  I --> B[Versioned compressed map artifact]
  I <--> S[Private saved inventories]
  E --> T[Authorized source files]
```

- `mcp-app/src/semantic-maps/`: artifact loading, explicit source inventory,
  engine execution, normalization, queries, snapshot persistence.
- `mcp-app/src/server/semantic-map-tools.ts`: MCP schemas and adapters only.
- `semantic-maps/`: compressed generated artifact and source notice. A private
  build helper imports reviewed files from a pinned local Git revision, never
  executes the dependency's scripts, and records provenance.
- Existing plugin packaging carries the artifact. The runtime does not clone,
  install, update, or download anything.
- Private state uses the existing Codex Security state root. Each inventory
  has its own identity and immutable completed result; simultaneous scans do
  not share mutable configuration.
- Model-visible operations: dependency/artifact status, build inventory, query
  inventory. Exact tool schemas are documented with the implementation.

## Delivery order

- [x] 1. Artifact and contracts: import a pinned source snapshot; preserve
      provenance, role metadata, and API-coverage summaries; verify reproducibility.
- [x] 2. Pattern-only runtime: source scope, trusted pinned engine, normalized
      points, function anchors, diagnostics, private state, freshness, cancellation.
- [x] 3. Shared MCP tools: status/build/query, observable pagination, filtering,
      composition, restart persistence, and real process-boundary tests.
- [x] 4. Workflow adoption and distribution: shared reference, discoverable
      skill, Standard/diff/Deep/discovery/triage/fix/verification guidance, plugin
      manifest and generated reference copies, installed-package smoke.
- [x] 5. Local workflow integration and configured compiler proofs: automatic
      preparation, cache/reuse/refresh, shared fresh/resumed discovery context,
      host-owned report provenance, and captured compiler context for Go, Python,
      Java, JS/TS, and PHP. Resolution remains partial. Portable toolchain
      distribution remains follow-on work; do not transfer compiler-assisted
      coverage measurements to pattern-only scans.
- [ ] 6. Company release qualification: native engine smoke on each supported
      OS/architecture, source notices/license review before publication, pinned
      install instructions, a reproducible package and maintainer handoff.

Each slice records its actual evidence below. No release or remote publication
is implied by local implementation. Cross-platform source tests do not count
as native validation on an OS unavailable to the developer.

## Verification

Use synthetic repositories and deterministic engine fixtures for scope,
symlinks, spaces, diagnostics, cancellation, stale inventories, and query
semantics. Exercise the real pinned engine locally on a synthetic repository;
do not scan unrelated repositories. A live local proof may use the existing
authorized Codex account only on a synthetic fixture; deterministic tests use
no real credentials. Compare normalized
and composed records to semantic-maps' existing contracts. Run the required
portable plugin checks in AGENTS.md in order, focused MCP tests, relevant SDK
checks, and installed-package inspection. Root README edits follow explicit
user instructions; the fork overview was requested during the upstream sync.

## Limits to preserve

- The current source snapshot has completed Go, Python, Java, JS/TS, Express,
  and PHP maps; C# remains planned and must not be advertised as available.
- Zero unreviewed API symbols is not complete call-site detection.
- Per-project overlays use oracle facts and are not independent recall
  evidence. Corpus recall figures are historical measurements, not guarantees
  for a user's repository.
- Engine errors, ignored files, missing anchors, unavailable language tooling,
  stale source, and incomplete work remain visible.
- Opengrep's Windows distribution includes companion DLLs; installation must
  retain the distribution directory, not copy the executable alone.

## Execution evidence

- Planning: inspected both repositories, the MCP adapter/packaging boundary,
  semantic-map coverage and query contracts, and upstream Windows installation
  documentation. Existing work in the semantic-maps checkout is left intact.
- Artifact: all 16 maps imported from commit `9ef3c8a5687686eec10a1918b2b4a02057f48c84`.
  The 1,208,833-byte compressed content was reproduced from the pinned Git
  snapshot. Nine parts honor the existing 150,000-byte plugin source contract;
  their concatenated digest matches the original compressed payload.
- Runtime: deterministic tests cover snapshot isolation, engine pin mismatch,
  unsupported/empty scopes, diagnostic preservation, failures, cancellation,
  source edits/deletions, links, scope intersection, pagination, and function
  composition. Source selection reuses existing trusted Git resolution and
  honors its configured executable.
- Worker boundary: installed MCP tests exercise ordinary sessions and fresh
  and restarted coordinator-bound workers. The existing worker lifecycle,
  permission, settings/isolation, executable-selection and compact artifact
  suites passed (59 tests in the final focused run). Worker-only MCP launches
  explicitly receive the existing per-scan CODEX_HOME and state directory;
  the boundary assertions cover inherited values and intentional overrides on
  both fresh and resumed workers.
- Native engine: Opengrep 1.30.0 produced source-sink function groups from
  synthetic Go, Python, Java, JS, and PHP code. The four-language mixed scan
  took about 58 seconds on this machine; this is a smoke measurement, not a
  performance guarantee. Reuse an inventory across queries and reviewers.
- Native installation: staged the fork with a content-derived plugin version,
  added its local marketplace and installed/listed it in an isolated Codex home.
  The user's normal Codex settings and authentication were not modified.
- Final checks: all four portable plugin commands passed in order; SDK types
  and formatting passed. The npm archive passed installed-consumer validation,
  including CLI/SDK lifecycle, credential locking, hosted execution, MCP
  initialization, direct/detached Deep Scan, worker retry, and sealed results.
  The archive contains 1,576 entries, including 236 bundled plugin files.
- Remaining release gates: native engine qualification on Linux and Windows,
  company platform/architecture coverage, and the semantic-maps dependency's
  actual published license/notices before public distribution. Compiler
  overlays remain a separate follow-on milestone.

## Local whole-workflow proof

- Added host preparation to SDK scan/validation/patch/policy sessions, native
  authorized scan context, and shared Deep Scan startup. Fresh and resumed
  workers receive the same immutable ID and query seeds.
- Current-source queries can omit an ID; explicit IDs retain historical
  meaning. Cache identity includes target, scope, snapshot, maps, engine, and
  compiler configuration. Source edits produce a new inventory.
- Canonical finalization strips model-authored mapping attestations and uses
  private host context instead. It rechecks freshness and seals mapping limits
  separately from reviewed-code coverage. Sealed replay retains original data.
- Local compiler configuration stages committed oracle/generator files and
  uses the owner's existing pinned Node/TypeScript/Express typings and Python
  environment. No changes were made to the ongoing semantic-maps checkout.
- A synthetic Express request routed through a generic helper yields zero
  source/sink function groups with patterns alone and one with compiler
  overlays. A repeatable maintainer script verifies this, cache reuse, source
  refresh, unsupported files, and immutable original evidence.
- CI automation and native Linux/Windows qualification are deferred at the
  user's request. This proof does not claim company release readiness.

- Discovery preparation runs once inside the existing worker cancellation and
  discovery time budget. Its effective per-scan environment selects the
  inventory state; host completion retains provenance even when worker state
  is intentionally overridden. Fresh/resumed child-boundary assertions and
  private-state/report tests cover that behavior.
- Live model proof reached scan launch and host preparation, then upstream
  Codex rejected the security turn under its cyber-access policy. Live model
  completion is not qualified. The offline compiler/inventory proof is complete.
- The broad SDK suite also exposes existing publication-recovery, saved
  severity, and Action-release failures. All thirteen reproduce against untouched starting commit
  `1af16fa7` with the pinned Bun 1.4.4. The expanded worker tool-list assertion
  was updated and passes independently.

- Final local checks: the four portable source checks passed; the focused
  native MCP/worker/report set passed 89 tests with 15 platform skips; the
  later budget/state/report regression set passed 57 with five skips.
  Thirty SDK Deep/patch/worker-contract tests passed with Bun 1.4.4.
  The full SDK run was stopped after the thirteen confirmed baseline failures;
  it is not reported as a green full suite.

- Final rebuilt package passed installed-consumer verification, including direct
  and detached Deep processes, worker retry/checkpoints, restart/finalization,
  bound tools, and sealed results. The local archive has 1,576 entries and
  236 plugin files. A freshly staged marketplace uses version
  `0.1.95-local.04b0bbc89ecb`; normal user plugin settings remain unchanged.
- The final rebuilt runtime repeated the real compiler proof: 129 generated
  overlay rules, zero pattern-only source/sink groups versus one enriched
  group, identical inventory ID on reuse, and a distinct ID after an edit
  while retaining byte-identical original evidence.

The next local investigation and measurement stages are specified in
[Semantic-map investigation improvements](semantic-map-investigations.md).
