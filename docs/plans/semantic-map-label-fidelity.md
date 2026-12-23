# Rule API labels and PHP callback lowering

## Confirmed local behavior

The qualified engine `1.30.0-semantic.1` rewrites a parenthesized PHP property
invocation such as `($object->callback)()` into an internal `call_user_func`
call. Its own JSON AST dump confirms that representation. The pinned map rule
for `standard.call_user_func` then matches that expression even though the
original source contains no written call to that API.

The plugin preserves the matching rule's `role`, `facet`, and `api` metadata.
It does not independently resolve that match's callable identity. Source-bound
compiler resolution rows are separate evidence and must keep their separate
meaning. This is an evidence-identity limitation, not a vulnerability finding.

## Minimal source-only reproduction

Use the qualified executable, a temporary directory, and this single rule:

```yaml
rules:
  - id: callback-label-reproduction
    languages: [php]
    severity: INFO
    message: call_user_func rule match
    pattern-either:
      - pattern: call_user_func(...)
      - pattern: \call_user_func(...)
```

With `member.php` containing only:

```php
<?php
function member($object) { return ($object->callback)(); }
```

Run the existing engine interfaces:

```sh
opengrep scan --jobs 1 --config rule.yaml --json member.php
opengrep scan --jobs 1 --config rule.yaml --optimizations none --json member.php
opengrep scan --dump-ast --lang php --json member.php
```

Observed results are zero matches with default optimization and one with
optimization disabled. The AST contains `call_user_func` for `member` in both
cases. Add an unrelated written `call_user_func($callback)` call in the same
file and the property invocation also matches under default optimization.
The file prefilter therefore changes which lowered expressions reach matching.
Changing engine worker count does not resolve callable identity.

The earlier whole-source diagnostic had fourteen additional property-callback
locations when optimization was disabled. The small reproduction establishes
the mechanism without rerunning that corpus or treating additional matches as
better analysis.

## Interpretation and ownership

Keep the original rule API label and original source distinct when reviewing a
lead. A callback-dispatch operation can be relevant without being a literal
`call_user_func` invocation. A map label establishes neither exact API identity,
request-controlled dispatch, runtime reachability, nor a security defect.

Do not silently remove these results, rewrite their API names, or disable engine
optimization in the wrapper. Either would impose a second interpretation of
the dependency's matching semantics. Rule-source intent and engine AST/prefilter
consistency belong with the dependency owners.

The dependency handoff must decide whether an API rule promises a concrete API
identity or intentionally classifies equivalent operation syntax. If the former,
qualify source-accurate matching; if the latter, use an explicit operation-level
classification/provenance that consumers cannot mistake for a resolved API.
Preserve actual compiler facts separately in either case.

Qualification should include direct and fully qualified calls, mixed case,
function aliases, namespaced shadows, comments, strings, property callbacks,
variable callbacks, and unrelated same-file calls under both optimizer modes.
A first local callee-metavariable constraint still matched the lowered property
call; an attempted whole-expression constraint lost valid positives. Neither
candidate was promoted. A proposed correction needs positive and negative
coverage and the dependency's existing regressions before changing source pins.

## Current status

The exact pinned engine source was recovered from an earlier build directory
and cloned into an isolated checkout outside generated output. A parser
candidate preserves a grouped property callable as its own AST form and keeps
it distinct from a method. Generic invocation matching retains the original
callee and arguments without creating a named `call_user_func` operation.
The existing map generator's function-matching contract excludes dynamic
callees; preserving that distinction belongs in the engine rather than a
wrapper filter.

Three new engine regression pairs fail on the baseline and pass on the
candidate. All 311 existing five-family rule annotation pairs produce identical
results; six failures are present in both versions. All 54 matches from the
frozen five-family map/syntax fixture are unchanged, apart from engine
fingerprints. These are bounded functional checks, not the complete engine test
suite or an analysis-quality result.

An experimental process-only override also delivers eight property invocations
through the installed plugin, preserving grouped callee source and empty,
positional, named, and spread argument syntax. Scoped fresh/restarted workers
retain the same evidence. Static callable identity and dataflow remain unknown.
Existing namespaced-shadow, fully qualified uppercase API-pattern, and
first-class-callable limitations are not repaired by this candidate.

A separate local release candidate now reports `1.30.0-semantic.2`. Its
engine source is `377607c30462efaaefde1eb6032e651d575f930c`, and the matching
map source is `ef11c6cfb7fc9e277ea7b026ce0a0f1560b8eb13`. The importer regenerates
the bundle from that immutable map revision; the 16 maps and API vocabulary
are unchanged. Only source and engine provenance change. No wrapper-side
filtering or optimizer change is introduced.

The versioned binary passes the three parser regressions. Native MCP tests
also pass for the five-language configured inventory and for PHP grouped
property calls, preserving source hashes and original empty, positional, and
spread arguments in fresh and restarted scoped workers. The worker-launch
suite passes all 39 tests. These are functional results, not evidence of more
or better security findings.

The broad engine test attempt is incomplete. It records 4,497 passing test
markers, an unavailable `libev_init` backend, and a stopped live-registry fetch
test that remained in a connect/exception loop. An independent registry HTTP
probe succeeded. The broad suite must not be reported as passing or the
registry as unavailable. The release candidate remains local and unpublished;
installation and remaining map qualification are recorded separately from
these source changes.


## Local preview activation and outstanding qualification

The versioned candidate is selected as a local preview. The previous plugin,
engine, map revision and compiler configuration remain available for rollback
and existing workers. Installation changes the native marketplace source and
adds a revision-specific compiler configuration; model, authentication,
permissions and unrelated account settings are preserved. The source change
was fast-forwarded into the working branch and the required portable checks
were rerun successfully there.

All 16 PHP map rule/fixture pairs pass with the corrected engine. Both native
integration tests also pass from the durable plugin, engine and map locations,
including configured compiler context for all five language families and PHP
source capture through restarted scoped workers. Installed launchers report
the correct engine version in both local Codex profiles. A fresh inventory built
through the installed launcher's real profile configuration also delivers API
facts, captured function source, declaration bindings, assignments and helper
return context for Go, JS/TS, Python, Java and PHP. Its synthetic source files
remain unchanged. This check uses no model inference.

The broader map unit run reports 18 Java-oracle assertion failures. An isolated
20-test module reproduces exactly the same 18 cases on the previous map pin.
The unchanged Java helper emits four pinned-JDK 27 removal warnings for
`SourcePositions.getStartPosition` and `getEndPosition` at lines 604 and 614;
these break exact-stderr assertions. Positive extraction returns its expected
facts. Preserve those diagnostics and resolve the helper/test compatibility
in the maps project; no wrapper suppression or test relaxation is part of
this change.

The full map rule suite and remaining unit tests were still running at local
activation. Combined with the incomplete engine core suite above, these are
open release-qualification items. Local functional proof does not establish a
green dependency release or a measured improvement in security findings.
