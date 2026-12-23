# Semantic-map ownership and distribution

## Recommendation: separate source, bundled runtime artifacts

Maintain OpenSemantic Maps as its own open-source project and include a pinned,
generated snapshot in this fork. Open-sourcing the source and shipping the
artifacts solve different needs and can be done together. This is a proposed
release model; it does not publish the source or select its license.

The map project should own its API vocabulary, role/facet definitions, map
sources, generators, coverage data, compiler-oracle sources, and their tests.
Codex Security should own workflow integration, authorized source capture,
normalization, queries, review handoff, and finding/report contracts.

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
package carry that generated artifact. Changes belong in canonical sources and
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

The map owner has authorized publishing this fork with its bundled generated
rules and vocabulary while preparing the separate source project for open
source. Publishing this snapshot does not change the source repository's
visibility or establish a license for that dependency.

The map owner needs to choose and publish the source license and actual
third-party notices. Generated rules, compiler-oracle code, and any redistributed
support files need terms that permit their intended distribution. Package those
actual license and notice files with the artifacts. Do not infer a dependency's
license from this fork's license or from Opengrep's terms.

Public source release, this fork's publication, and package distribution are
separate actions. Source publication and license/notice packaging remain
pending; do not describe the dependency as an already released open-source
package. The existing semantic-maps checkout remains independently maintained.

Once source releases exist, consume reviewed releases by immutable revision and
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
