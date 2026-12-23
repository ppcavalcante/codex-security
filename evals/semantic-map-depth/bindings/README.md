# Static binding qualification

This directory retains the original compiler experiment and shared evidence
contract. The local consumer preview now consumes protocol 1 sidecars from
the established oracle candidates, as described below. The experimental adapters
remain qualification tools; they are not another installed analysis runtime.
Local delivery qualification is separate from acceptance of a dependency release.

`fixture.mjs` prepares neutral source for Go, JS/TS, Python, Java and PHP. Each
family tests imported declaration identity, reversed positional arguments, two
calls on the same line, a zero-argument declaration, a shadowing callable, and
expanded/empty variadic calls. UTF-8 text precedes the same-line calls. Another
declaration with the same spelling is deliberately present. PHP also has a
named-argument case; Go's variadic parameter is deliberately unnamed. These are
author-controlled functional cases, not independent held-out model questions.

## Native producers

| Family | Declaration identity                                                                    | Supported prototype surface                                                          |
| ------ | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Go     | `go/types` function object and its AST declaration                                      | Direct project functions; selected source packages only                              |
| JS/TS  | TypeScript symbol/alias and function declaration                                        | Direct project function declarations with bodies                                     |
| Python | Mypy function object, joined to an exact source AST anchor                              | Direct non-method function declarations; ambiguous source anchors fail qualification |
| Java   | Javac element and declaration tree                                                      | Project static methods                                                               |
| PHP    | PHPStan canonical function identity and declared file, plus a unique source declaration | Direct project functions, including imported aliases                                 |

Adapters parse or type-check source. They do not execute target functions,
load target plugins/autoloaders, invoke project builds or install dependencies.
Runner-controlled source manifests and trusted compiler installations provide
their inputs. Go's experiment handles only imports among its selected source
packages. The other adapters use their compiler's standard-library context;
unsupported project dependencies and syntax remain outside this qualification.

The PHP adapter runs as a custom PHPStan rule, loaded by a trusted bootstrap
with a per-run `manifest.json`. Its JSON observations use the
`binding.observation` diagnostic identifier. Other adapters emit JSON lines.
Their launch interfaces are internal qualification plumbing, not product CLI
commands. The local operator records the actual producer hashes and toolchain
configuration with the resulting evidence.

The adapters use the existing compiler mechanisms: [PHPStan reflection](https://phpstan.org/developing-extensions/reflection),
[javac trees and elements](https://docs.oracle.com/en/java/javase/26/docs/api/jdk.compiler/com/sun/source/util/Trees.html),
and [Python AST byte positions](https://docs.python.org/3/library/ast.html).
JavaScript and Java positions are converted from UTF-16 to UTF-8 byte offsets.
Python's typed/source association uses exact starts, and exact ends when needed
to distinguish candidates; it never chooses a call by line/name alone.

## Shared frame and admission

Each producer supplies the language/backend, exact call span, argument expression
spans and kinds, a nullable captured target declaration, formal parameter
spans/names/kinds, dispatch/receiver state and gaps. Spans use a captured relative
file and zero-based UTF-8 byte offsets with an exclusive end.

`admitBindingFrame(frame, sources, provenance)` verifies source containment and
adds exact code, file hashes, a source snapshot and call identity. Arguments must
belong to their call; parameters must belong to their declaration. These checks
establish source association, not the correctness of a compiler's decision.
Producer identity and compiler qualification remain necessary.

The first supported binding is an exact positional frame with a captured static
declaration and no implicit formal receiver. Matching parameter count or callee
spelling alone never resolves a target. Known zero-parameter declarations can
produce a complete empty association list; an empty variadic call is partial.
Named/default/variadic/destructured parameters, expansion and receiver dispatch
do not receive invented positional bindings. Their source and explicit gaps are
retained for review. Static declaration association does not establish runtime
function identity, execution, propagated values or enforced controls.

`scopeBindingFrames` removes off-scope calls. When only a caller is in scope, it
retains that call's source but removes the callee, formal source and associations,
and marks the frame unresolved. Serialized earlier frames retain their original
source. Changing callee source changes the snapshot even if caller text is the
same.

`qualifyFixtureBindings` checks all expected positive and negative outcomes,
including exact actual/formal source text and scope filtering. It is an author
qualification assertion, not an independent analysis-quality verdict.

## Production acceptance contract

Production integration uses the established semantic-map oracle outputs across
all five families. Do not ship the experimental adapters as a second analysis
runtime in the thin wrapper. Preserve existing API rows and Go declaration
references, with a versioned binding sidecar and explicit backend capability.
Qualify exact byte joins, scope/test filtering, historical data and fresh/resumed
worker delivery before advancing pins or claiming runtime integration.

Broader receivers, overload/decorator behavior, defaults, dynamic reassignment,
generics and expansion require further qualification. Missing frames do not
establish absence of calls or safety. A later model comparison needs independently
authored held-out questions and source adjudication; these fixtures establish no
quality or efficiency gain.

## Production oracle qualification

`production-oracles.patch` ports protocol 1 to the established dependency oracles
at base commit `3cbadc84b4ed0825db39785571053c870156f08d`. It is retained here for
handoff to the separate semantic maps repository; no external publication is
implied. The isolated candidate commit is
`aff14ca36b49210fffd36c0786be7177cc72c5b5`. Map classifications, rules and coverage
are unchanged by the patch.

This patch is historical handoff evidence, not a maintenance source. Make new
oracle changes in the canonical OpenSemantic Maps repository, then consume a
reviewed revision. Do not apply this old-base patch to an owner's current tree
or change the engine pin in a qualification clone.

`qualifyProductionOracles` in `qualify-oracles.mjs` accepts a trusted dependency
checkout, an existing qualified toolchain object and an output directory. It
builds the trusted Go oracle, generates the same source-only fixture, invokes
each production oracle with and without its optional sidecar, admits source
coordinates and checks every expected frame. It also checks PHP parse-error
behavior: API TSV output stays compatible and the sidecar reports source-indexing
diagnostics. A missing Python namespace import stays unresolved with compiler
gaps and unchanged legacy output. No target code, dependency installation or
reviewer model runs.

The local production emitters qualify the same 31 frames and exact positional
outcomes as the prototype. The plugin consumes the versioned sidecars from those
existing analysis passes; it does not ship the experimental adapters. Tests cover
source bounds, scope removal of callee/formal source, historical data, selected
review delivery and unchanged navigation/lead selection. Native MCP qualification
uses real compiler runtimes and exercises fresh and restarted scoped workers.
These checks establish functional evidence delivery, not a measured improvement
in finding quality or model efficiency.
