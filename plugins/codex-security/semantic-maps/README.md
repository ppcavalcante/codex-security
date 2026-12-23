# Bundled semantic maps

Compressed parts honor the existing 150,000-byte tracked-plugin source import contract. The manifest records their order and the digest of the complete compressed payload.

This directory contains a compressed generated dependency artifact, not scan results. `manifest.json` identifies the source Git revision, pinned engine, compressed bundle digest, and API-coverage summaries. The bundle contains the generated rules, their labels, and the role/facet vocabulary from that snapshot. Edit the semantic-maps source and import a reviewed revision; do not hand-edit the generated files.

From the Codex Security repository root:

```sh
node sdk/typescript/scripts/import-semantic-maps.mjs /path/to/opengrep-semantic-maps REVISION
pnpm --dir sdk/typescript run build:plugin
```

The importer reads Git objects from the supplied local checkout. It runs no dependency build scripts and makes no network requests. Pattern-only package consumers do not need that checkout, Python, jq, Bash, or an OCaml toolchain. The optional local JS/TS compiler proof uses separately configured pinned oracle dependencies; see [the semantic-maps guide](../../../sdk/typescript/docs/semantic-maps.md#local-compiler-proof).

Install the exact Opengrep version in the manifest separately and put its executable on PATH, outside the target repository. Use its native distribution for macOS, Linux, or Windows; on Windows retain its companion DLLs beside `opengrep.exe`. The MCP status tool reports missing or mismatched installations. No engine is downloaded or updated during a scan.

The dependency is authored by the repository owner. Its source URL and exact revision are in the manifest. Public distribution must carry the dependency's actual published license and notices when that project is released; this local integration does not choose or invent a license for it. Opengrep is installed separately under its own distribution terms.
