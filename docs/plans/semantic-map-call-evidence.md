# Call and argument evidence across languages

The controlled multi-file comparison reached the same quality ceiling in all
three conditions. Explicit assistance retrieved API/source evidence in every
family but added token workload. Another query quota or a repeat of that corpus
would not establish deeper analysis.

The pinned backends supply API identities and captured declaration bodies.
Go additionally supplies declaration-level static references. None supplies
call-site argument-to-parameter bindings. Keep those capabilities distinct.

## First common contract: captured syntax

Use the existing pinned engine and captured snapshot to retain invocation
expressions across Go, JS/TS, Python, Java and PHP, and explicit construction
expressions where that syntax exists. No target execution, new dependency,
compiler configuration or public CLI setting is required. Patterns use
[ellipsis metavariables](https://docs.semgrep.dev/writing-rules/rule-syntax);
native qualification must use the pinned engine, since captures vary by language.

| Field                | Meaning                                                                   |
| -------------------- | ------------------------------------------------------------------------- |
| `id`                 | Identity of the captured expression, file hash, language and syntax form  |
| `source`             | Full expression with exact captured byte columns, file and SHA-256        |
| `callee`             | Captured source span, or null when unavailable; no declaration resolution |
| `argumentCapture`    | Captured variadic source span, empty capture, or unavailable span         |
| `functionCandidates` | Captured declarations structurally containing the full expression         |

Callee/argument spans inherit the source file/hash. Preserve raw captured
bytes, including keyword/spread syntax and engine-reported delimiters. Empty
captures have no invented argument location or formal arity. Native PHP
constructor captures can include the closing parenthesis. A Go conversion can
match invocation syntax, and Python class construction has invocation syntax.
Do not split captures on commas or turn these facts into parameter bindings.

Persist this evidence with the inventory. Normalized current-source reuse
rebuilds older caches; explicit historical inventories retain their original
meaning and report unavailable call-site capture. Filter evidence by worker
file scope and test selection. Source edits must not rewrite earlier call text.

Deliver local sites with selected full compositions and selected API review
contexts using the existing `includeControls: true`, literal file and exact
function. API/catalog filters must not hide another call in that declaration.
Keep broad queries, navigation, default output, API lead IDs and receipt lead
selection compatible. Do not add a project graph or infer callers by spelling.

## Subsequent binding contract

A future resolved binding must identify the exact call expression, a specific
captured callee declaration, actual-to-formal associations, receiver handling,
and the backend/source provenance supporting each relationship. Named arguments,
defaults, variadic expansion, overloads, aliases, dynamic dispatch and ambiguity
must remain explicit. A same-line API fact or a same-named function is not
sufficient. Current Go declaration references have no call-site argument spans
and cannot be silently promoted to these stronger facts.

Implement and qualify that contract across all five families before dependency
promotion. Keep ongoing dependency work and existing pinned releases intact.
Use independently authored held-out questions to evaluate decisive binding and
control reasoning. Functional source delivery alone establishes no model-quality
or efficiency gain.

## Local qualification checkpoint

The common syntax contract is implemented for all five families and installed
locally. Eighty source tests pass, including original UTF-8 bytes, multiline
CRLF captures, empty/unavailable spans, filtered API contexts, old inventories
and declaration ambiguity. The four portable source checks pass in order.

Native MCP qualification covers both pattern-only and five-compiler inventories,
with ten scoped worker restarts in each lane. Captured expressions survive source
edits; excluded files do not appear in worker replies. A separate saved native
fixture verifies the installed launchers and existing pins. Navigation, ordinary
query output and selected lead identity remain compatible. Current-source cache
normalization advances to rebuild older inventories; explicit historical IDs
retain their original evidence and report unavailable capture where appropriate.

This verifies source delivery and isolation. No new reviewer comparison ran for
this slice. Resolved callee/parameter bindings and independently authored held-out
quality evaluation remain unfinished.

## Static binding prototype checkpoint

The [binding qualification suite](../../evals/semantic-map-depth/bindings/README.md)
now has native compiler adapters for all five families. They use compiler
symbols, elements or reflection-backed declaration identity, with exact source
spans. The shared admission contract retains actual/formal associations,
dispatch/receiver state, producer provenance and explicit gaps. It does not
select a callee by spelling or a call by line alone.

The bounded native fixture qualifies 31 frames: 15 complete static frames,
including five zero-argument declarations; 11 partial variadic/named frames;
and five unresolved shadowing callables. Twenty actual/formal associations
retain the reversed and ordinary argument source. Same-name distractors and
same-line calls stay distinct. Empty variadic calls remain partial, including
Go's unnamed variadic parameter. Shared source/scope/history tests pass.

These are qualification adapters, not production oracle replacements. The
installed plugin still exposes the preceding syntax contract. No dependency
pin, installed plugin or model-quality result changes in this slice. Next port
the versioned facts into the established dependency oracles and qualify MCP
delivery across all families before promotion. Preserve ongoing dependency
work and the currently qualified release.

## Production integration checkpoint

The isolated dependency candidate now emits protocol-1 JSON sidecars from the
existing five compiler passes. The reusable
[patch and native qualifier](../../evals/semantic-map-depth/bindings/README.md)
preserve the earlier dependency pin and ongoing language work. Map data,
classifications and rules do not change; the candidate pin identifies the new
oracle implementation. This remains a local integration pending separate
publication of the semantic maps dependency.

The native production fixture qualifies the same 31 frames: 15 complete static
frames, 11 partial and five unresolved, with 20 actual/formal associations.
Optional sidecars preserve legacy API output across all five families. PHP parse
errors preserve API output and surface binding diagnostics; unsupported Python
import layouts retain unresolved compiler gaps rather than guessed targets.

The plugin now admits exact captured source spans and compiler provenance into
`callBindings`. Selected full composition and API review contexts receive these
records with `includeControls:true`; navigation, ordinary queries, primary
lead IDs and receipt selection retain their established behavior. Backend
availability distinguishes old/unprovisioned inventories from qualified empty
results. Current mapping advances cache normalization; saved historical IDs
retain their original evidence.

One hundred semantic source tests and all four ordered portable checks pass.
The configured native MCP lane checks all five families and ten scoped worker
launches across initial and restarted workers. Each parent receives a captured
project helper declaration and exact positional association. Workers restricted
to the caller retain the call and actual source while removing the callee body,
formals and associations. The Deep Scan child-process launch test verifies
separate compiler configurations for concurrent scans, including resumed workers.

This completes the bounded static positional integration, not interprocedural
value flow or runtime identity. Other argument and receiver forms stay explicit
gaps. No new reviewer model comparison ran. Next evaluate deeper binding/control
reasoning with independently authored held-out scenarios and source adjudication
across every family before claiming an analysis-quality gain.

## Helper-only caller retrieval

The independently authored quality corpus exposed a functional gap before any
reviewer launched: API-selected contexts exposed no complete static frames for
Go, JS/TS, Python or PHP, while Java exposed two. Their project bindings existed
in saved inventories, but callers that contained only project helper calls had
no API lead through which to retrieve them. Java's additional standard-library
control calls incidentally exposed some of those bindings. The original inline
helper qualification did not cover this layout.

Selected full composition and API reviews now add `callerBindingContexts` from
one incoming static declaration step. A target declaration must match the
selected captured function's complete bounds and full-file hash. Each packet
retains that incoming frame, structural caller candidates, captured caller bodies
and their local binding frames. No name/line-only join, recursive reachability,
runtime dispatch or value-flow conclusion is introduced. Existing worker scope,
test filtering, historical snapshots, navigation and primary lead/receipt
selection remain in force; there is no new argument or CLI setting.

Native availability checks on unchanged source expose complete frames in all
five families after this retrieval change. The new tests cover cross-file
helper-only callers, exact source/hash matching, misleading display names,
off-scope callers and earlier saved inventories. The two enhanced comparison
conditions use identical revised payloads, with only the existing private
binding capability toggled. This intervention is recorded before reviewer
outcomes; earlier availability records and payload versions are retained.
The currently installed release is preserved during the experiment. Functional
retrieval improvement is distinct from a measured gain in reviewer quality.

## Demand-driven helper review

A full exact file/function selection with the existing `includeControls` option
now returns separate `functionContexts` for captured declarations that are not
already supplied by composition/API review contexts. A helper can be selected
with zero primary API leads. Its source, local points and controls, resolution
facts, syntax and available local/incoming binding frames support following
another caller reference with the same query. There is no recursive execution
or propagated-value inference. Primary results, totals, pagination and lead
receipts remain distinct. All five language families share this behavior.

Standalone selection exposes a new path to captured function bodies, so worker
scope now filters `functionSources` itself before query selection. Native
qualification covers two incoming cross-file steps in every family, excluded
entry source, ten worker launches and historical captured-source preservation.
It establishes retrieval behavior, not an analysis-quality gain.

The next source-only study uses independently authored questions from real
projects, with varied state, callback, identity and exception behavior. Its first
mapping preflight found that the Go wrapper rejected legitimate `lit`, `key`
and `decl` forms emitted by the existing pinned oracle. Those forms are now
retained as distinct API-resolution source facts, without relabeling them as
calls or vulnerabilities. The failed preflight and its original artifact remain
separate from subsequent qualification. No compiler pin or target execution is
changed by accepting the existing backend protocol.

## Method declaration and diagnostic review

The existing native oracle passes now retain compiler-selected project methods
and exact written receiver/qualifier spans across all five families. These are
partial declaration candidates, not proven runtime targets or receiver aliases,
and receive no complete positional associations. Incoming contexts match full
source bounds and hashes. Compiler-selected pure declarations are also captured
when no API/call-syntax lead supplies a body; normalization 12 rebuilds current
inventories while retaining explicit historical evidence.

Diagnostic evidence keeps native message text and file attribution. Selected
reviews expose affected in-scope files and local records; the existing full query
with a literal diagnostic path and `includeControls` drills into another file
without requiring a function. Existing inventory details retain the full
available scoped records. Worker filtering preserves project counts and native
uncertainty; local silence does not clear a global diagnostic gap.

Native same-name, inherited, alias, unresolved-receiver, zero-arity and diagnostic
cases qualify across all families, with legacy API output preserved. Scoped MCP
and installed-launcher checks qualify delivery and history. Native replay on
preserved real-project source finds additional method candidates, but is not a
new managed pattern inventory or model-quality comparison. The next gate remains
a fresh matched review of frozen real-source proof obligations, including full
preparation accounting. Tokens and time describe cost; correctness, supported
counterevidence and precise uncertainty determine the analysis assessment.

## Large-reply observability checkpoint

The matched real-source comparison and a subsequent five-family delivery check
separate analysis quality from response visibility. Direct MCP responses retain
matching JSON text and structured data. The installed Codex code-mode consumer
can inspect those full structured objects even when its completion events contain
truncated serialized previews. An event preview alone therefore cannot establish
failed plugin delivery or absence of bindings from the consumer.

The evaluation collector now reports these visibility gaps separately from query
failures and verified query/binding links. It retains unobserved historical links
as unverified; a fresh successful request cannot certify an earlier response.
Compact runtime projections can check object access without dumping the entire
response into the model-visible transcript. Diagnostics, source evidence, query
semantics, permissions and response sizes remain unchanged.

This delivery qualification establishes functional access across every family,
not deeper reasoning or effective controls. The matched review remains near its
ordinary-behavior ceiling and does not establish a general quality advantage.
The next depth work should target supported value, field and receiver reasoning,
with balanced source cases and explicit setup, rather than enlarging declaration
counts or treating more retrieved facts as an analysis result.

## Assignment and return evidence

The next common depth contract captures plain assignment/initializer destinations
and explicit returned expressions with the existing pinned engine across all
five families. These `valueSites` retain exact original syntax, value/destination
spans and nearest complete captured declaration candidates. Initializer spans
can omit a declaration prefix such as `const` or a Java type; full function
source remains necessary. The evidence does not classify storage effects or
propagate values through local identifiers.

A site links `callSiteIds` or compiler `bindingIds` only when its entire value
expression equals the exact captured call span and full-file hash. Nested calls,
composite expressions, similar spellings and same-line neighbors do not establish
that relation. Selected reviews and incoming caller packets also expose
`bindingValueContexts`: exact target declaration references and their value
sites, joined by complete bounds/hash independently of names. Excluded targets
remain absent, and partial dispatch, receiver and diagnostic gaps stay intact.

This supports comparing actual/formal evidence, callee return expressions and
caller assignment destinations in a source review. It does not infer a runtime
path, reaching definition, alias identity, receiver mutation or effective check.
Property assignments can invoke setters; implicit returns, compound updates and
unsupported syntax may be absent. Nested captured functions keep separate sites,
while missing function capture retains its coverage limits.

No dependency pin, compiler setting, public CLI option or tool argument changes.
Selected full reviews use existing `includeControls:true`; navigation, ordinary
queries, API points and lead/receipt selection retain their meaning. Normalization
13 rebuilds current-source caches, with historical IDs retaining captured facts
and explicit availability. Functional qualification must cover both pattern-only
and compiler-enriched inventories, scope, restart and history across all five
families before local activation. A separate source-assessed comparison is still
required to claim improved analysis quality.

Native adversarial checks found a JavaScript matcher lowering that reports the
whole compound assignment as its value span. Overlapping destination/value spans
now retain original syntax with a null value, explicit capture gaps and no direct
result links. The shared regression covers this admission rule in every family,
and a native JavaScript case qualifies the observed matcher behavior. This is a
source-capture limit, not a propagated value or an inferred field write.


## Focused review capture context

The localized value-evidence comparison reached its source-obligation ceiling in
all three conditions. It also exposed a preparation issue: file-only build scopes
removed module metadata and supporting declarations, while backend availability
could still be true for files with no usable bindings. Build scope remains a hard
boundary. This slice adds no automatic dependency reads or source execution.

Full file reviews with includeControls now report captureContext from the saved
inventory: source/input counts, selected-file compiler listing, binding counts and
local/project diagnostic counts. Listing is not resolution success; unknown legacy
metadata is distinct from an observed empty result. Scoped workers count only
permitted source and compiler-input metadata, including on restart. Ordinary and
navigation views and primary lead/receipt selection keep their existing behavior.

Guidance now distinguishes authorized inventory scope from file/function review
focus and requires cross-file source validation, counterevidence and explicit
uncertainty across all five families. Qualification tests are functional checks,
not evidence of an analysis-quality gain or an independent held-out comparison.
