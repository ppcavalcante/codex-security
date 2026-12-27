# Bundled semantic maps

Compressed parts honor the existing 150,000-byte tracked-plugin source import contract. The manifest records their order and the digest of the complete compressed payload.

This directory contains a compressed generated dependency artifact, not scan results. `manifest.json` identifies the source Git revision, pinned engine, compressed bundle digest, and API-coverage summaries. The bundle contains the generated rules, their labels, and the role/facet vocabulary from that snapshot. Edit the semantic-maps source and import a reviewed revision; do not hand-edit the generated files.

From the Codex Security repository root:

```sh
node sdk/typescript/scripts/import-semantic-maps.mjs /path/to/opensemantic-maps REVISION
pnpm --dir sdk/typescript run build:plugin
```

The importer reads Git objects from the supplied local checkout. It runs no dependency build scripts and makes no network requests. Pattern-only package consumers do not need that checkout, Python, jq, Bash, or an OCaml toolchain. Optional compiler context uses separately configured pinned oracle dependencies; see [Semantic source inventory](../references/semantic-maps.md).

Build Opengrep from the exact source commit in the manifest and put its executable on PATH, outside the target repository. A release download can report `1.30.0` without containing that source commit; version output alone does not establish build provenance. The source dependency's `docs/BUILD.md` describes the build. Its current release scope is macOS arm64; Linux/Windows qualification remains separate. The MCP status tool checks availability and the version string, not source provenance. No engine is downloaded or updated during a scan.

The dependency's source is public at [OpenSemantic Maps](https://github.com/ppcavalcante/opensemantic-maps) under Apache-2.0. Its exact source revision is in the manifest. The importer copies that revision's `LICENSE` and `NOTICE` unchanged into this directory, and the plugin and SDK ship both files. They describe the map dependency separately from the bundled TypeScript parser's license and notices. Opengrep is installed separately under its own distribution terms.
