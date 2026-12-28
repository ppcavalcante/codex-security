# Semantic-map ownership and distribution

## Separate source, bundled runtime artifacts

OpenSemantic Maps is independently maintained as a shared dependency for
multiple products. Its source is public at
[OpenSemantic Maps](https://github.com/ppcavalcante/opensemantic-maps) under
Apache-2.0. This fork consumes a pinned, generated snapshot and ships that
revision's actual license and notices.

The map project owns its API vocabulary, role/facet definitions, map sources,
generators, coverage data, compiler-oracle sources, tests and accepted engine
pin. Engine changes belong in the independently maintained engine project.
Codex Security owns workflow integration, authorized source capture,
normalization, queries, review handoff, and finding/report contracts.

Make map, oracle and engine-pin changes in those canonical repositories, then
import reviewed immutable revisions here. Historical consumer qualification
clones and patch files are evidence, not parallel maintenance sources.

Keeping those responsibilities separate makes the maps reusable in other tools
and gives them an independent release cycle. It also keeps the fork's changes
focused when synchronizing with upstream Codex Security.

A source copy maintained inside this repository would combine project ownership
and release histories. It would also require updating the same map source in
multiple places if the original project remains active. A required runtime
checkout or Git submodule would add installation work for every user. Neither
is needed by the current pattern-only runtime.

## What ships to users

The existing [importer](../sdk/typescript/scripts/import-semantic-maps.mjs) reads
a reviewed Git revision without running dependency scripts. It creates the
compressed rule/vocabulary bundle and a manifest containing the source commit,
required engine version, checksums, and map/API coverage. The plugin and SDK
package carry that generated artifact together with its `LICENSE` and `NOTICE`.
Changes belong in canonical sources and
are imported or rebuilt; generated package output is disposable.

Normal pattern-only use requires the plugin and its separately installed,
pinned Opengrep executable. It does not need the map repository, generators,
coverage corpus, or source-build toolchain. Scans do not fetch or update maps.
Configured compiler oracles add richer context for supported languages; their
current local provisioning is documented in the [setup guide](../sdk/typescript/docs/semantic-maps.md).
Their portable distribution is a separate release requirement.

A public bundle also publishes its generated rules and API vocabulary.
Compression packages that content; recipients can read it. Public bundling
therefore needs to follow the map owner's publication and licensing decision.

The bundle is mapping data and rules, not a precomputed inventory of a user's
repository. Source snapshots, query receipts, and findings are created locally
for each authorized target and are not part of the shipped map dependency.

## Publication status and release requirements

The OpenSemantic Maps source is public. The bundled snapshot remains pinned to
`ba31b616c3c4f3099842deab5e341a3a9d42392c`, which is available in the public
repository. Its successor `f334baad263ad7a7abeafb720e86380e14ec1093` changes only
the README; publication does not require rebuilding the qualified bundle or
changing its source pin.

The selected source revision contains an Apache-2.0 `LICENSE` and its actual
`NOTICE`. The importer copies both unchanged, and the plugin's shipping contract
carries them into the SDK package and native marketplace. They remain separate
from the bundled TypeScript parser's notices and Opengrep's distribution terms.

Public source release, this fork's publication, and package distribution are
separate actions. Source availability does not establish a published npm package
or a portable compiler installer. The map project remains independently
maintained.

The current source bundle requires stock Opengrep `1.30.0` at the full commit
recorded in its manifest. This differs from the earlier local custom-engine
preview: stock can label grouped PHP property calls as `call_user_func` and
misrepresent callee/argument syntax. Its points and captured function source
remain available with this limitation; source review must establish the actual
API. Historical parser-correction checks do not qualify stock behavior, and
the earlier stock/shared-matcher corpus comparison predates that correction.
Keep historical preview receipts under their original pins.

A version string alone cannot distinguish every source build reporting
`1.30.0`. Build the engine at the manifest's exact source commit following the
map project's `docs/BUILD.md`; do not substitute a release download solely
because its version matches. The first dependency/tester platform is macOS
arm64. The integration targets macOS and Linux; Linux qualification is pending.
Native Windows dependency provisioning is outside this release scope. This
does not remove upstream CLI/SDK platform behavior. See the
[platform plan](plans/semantic-map-platforms.md).

Consume reviewed source updates by immutable revision and
digest, document the required engine/toolchain versions, and verify packaged
licenses and installation on each supported company platform. Users should not
need access to a maintainer's checkout or machine-specific paths.

## Evidence and limits

The integration exposes source/function context, local calls and values,
available declaration/caller candidates, and capture/diagnostic metadata across
Go, Python, Java, JavaScript/TypeScript, and PHP. Resolution remains partial, and
structural co-location does not prove value flow or control enforcement.

Evaluate changes using source-correct findings and rejected hypotheses,
counterevidence, validation, and coverage gaps. Keep token, time, preparation,
and delivery measurements separate from those quality outcomes. A successfully
delivered inventory or a larger number of API matches does not demonstrate a
quality improvement. See the [comparison method](plans/semantic-map-comparison-method.md)
and [investigation-depth evaluations](../evals/semantic-map-depth/README.md).
