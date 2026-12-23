# Semantic-map SDK qualification

## Baseline and scope

The December 23, 2026 package sweep completed 8,805 tests: 8,597 passed,
162 skipped, and 46 failed. That run used Bun 1.4.2 rather than the repository's
pinned 1.4.5, with a Homebrew Node 26 installation on macOS. It is preserved as
diagnostic evidence, not a passing release gate.

Each failing case was reproduced separately against this fork and upstream
commit `46232456574ceaf6d387cc1f3163dc8e731e4bdf`. Both plugin projections were
built from their own canonical sources. Matching runtime and environment inputs
keep fork differences separate from host and upstream behavior.

| Classification                                  | Original failures | Evidence                                                                                                  |
| ----------------------------------------------- | ----------------: | --------------------------------------------------------------------------------------------------------- |
| Bun version mismatch                            |                16 | Fail with 1.4.2 and pass with pinned 1.4.5; the pinned runs pass in both trees.                           |
| Shared with upstream on the original host setup |                27 | The same selected tests fail in both trees with pinned Bun. Further environment comparisons are separate. |
| Fork regressions                                |                 3 | Upstream passes; the fork fails before the fixes and passes afterward.                                    |

These are classifications of the original 46 failures. Focused reproductions
do not establish that the remaining package tests pass under a changed runtime.

## Fork corrections

The semantic-map skill now ships its agent interface through the plugin file
contract. It also names the shared reference skill for readers that open one
skill at a time. The bundled map README links to an installed shared reference
instead of an SDK documentation path absent from a plugin-only installation.

The custom-validation adapter now recognizes the reviewed diff-scan workflow
that adds semantic-map orientation. The SDK still owns validation and completion;
unknown workflow fingerprints remain rejected. The adapter's existing workflow
compatibility check is retained.

The complete plugin metadata and custom-validation suites pass all 51 tests,
including unknown-workflow rejection and inherited tool restrictions. The four
portable plugin checks also pass in their prescribed order. Generated output is
rebuilt from canonical sources.

## Local test environment

Use the Bun version in `.bun-version`. The main TypeScript CI setup uses Node
22.22.2; other supported Node versions require their own qualification.
Keep runtime selection local to the test process rather than changing Codex
configuration, shell profiles, or global executables.

On macOS, the inherited temporary directory can traverse a system directory
alias. Resolving that existing directory for the test invocation removes 13
shared failures: three saved-severity cases, six artifact-export cases, and four
publication-recovery cases. This matches CI's use of its explicit runner
temporary directory. Application path checks and the tests' explicit link
fixtures remain unchanged.

The original host's copied Node executable also fails to launch without its
Homebrew companion library. Its fixture passes with the standalone CI Node
distribution. The eight package archive/parser cases and five Action release
cases also pass with that toolchain in both trees. Together with the temporary
directory correction, these focused comparisons clear all 27 shared failures.

## Remaining qualification

A package attempt retaining the original Node 26 and temporary-directory
environment stopped at the reproduced upstream scan-directory failure. Its
partial output is retained. Complete seeded and randomized runs use the
repository's existing six-shard CI runner locally, with the matched CI toolchain
and a canonical test temporary directory.

The complete seeded run passes 8,643 tests with zero failures. Its 376 CI-selected
files account for 161 skips; the separately checked hosted-Windows policy file
adds one skip on macOS, for 162 overall. Every one of the original 46 failed
cases now passes. SDK types and formatting pass.

The first randomized run passes 8,642 tests and records one source-build test
timeout, plus 162 skips including the separate Windows-only case. The same test
took 29.7 seconds in the seeded run and exceeds its 30-second limit in an
isolated reproduction. It compiles and compresses the complete MCP bundles and
then verifies installed helpers and worker imports. This integration case now
uses the existing platform-aware package-smoke command budget. Its assertions
and the ordinary test timeout remain unchanged. The original failed run is
retained; the complete affected shard is replayed with its recorded seed.

That complete 63-file shard replay passes 1,321 tests, with 27 skips and zero
failures. Combining it with the five successful original randomized shards
qualifies the same 8,643 passing tests and 162 skips overall. The source-build
test also passes in its complete 12-case module (nine passes, three platform
skips). SDK types, formatting, portable plugin checks and the rebuilt SDK pass.
The original randomized timeout remains a recorded failed attempt rather than
being rewritten as an initial pass.

This work does not complete the separate engine or corrected map dependency
suites, Linux/Windows delivery qualification, source licensing, or installation
on a clean teammate machine. It also makes no claim about improved security
findings or analysis depth. Those remain separate milestones.
