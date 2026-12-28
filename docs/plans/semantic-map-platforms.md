# Semantic Maps platform qualification

Release targets: **macOS and Linux**. Native Windows dependency provisioning is
outside the current scope. This scopes the fork's Semantic Maps distribution
work; it does not remove upstream CLI/SDK Windows behavior or add runtime
platform restrictions.

| Environment    | Current evidence                                                                                                                          | Release status                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| macOS arm64    | Fresh local native installation, six-file pattern/source/restart smoke, packaged MCP integration and configured five-family compiler lane | Assisted tester pilot; independent-machine installation remains a tester outcome |
| Linux          | Unix launcher paths and dependency configuration exist; a Linux arm64 container runtime is available for qualification                    | Next qualification target; no Linux tester candidate yet                         |
| Native Windows | No qualification of this dependency distribution; current compiler provisioning includes Unix-specific tooling                            | Outside this release scope                                                       |

## Qualify the dependency before broadening the pilot

Use the exact engine source commit and map revision in the candidate manifest.
Record the Linux distribution, architecture, tool versions, build receipts and
binary digests. A macOS executable or matching version string does not qualify
a Linux build. Container results establish only the tested Linux environment,
not every distribution, architecture or desktop host.

Keep the current map/engine pins until a reviewed canonical update is accepted.
Map sources, oracle behavior and runtime lock changes belong in OpenSemantic
Maps; engine changes belong in the engine project. Do not patch consumer copies
or loosen fingerprint checks to make qualification pass.

## Pattern-mode gate

1. Provision the pinned Linux engine separately, with supported Node, Git and
   the native Codex CLI. Record architecture and executable provenance.
2. Install the candidate marketplace in isolated local state, verify the
   selected plugin and call its actual MCP launcher.
3. Exercise Go, JavaScript, TypeScript, Python, Java and PHP synthetic sources.
   Verify inventory scope, point/function evidence, complete selected source
   and hashes, stale-source behavior and saved queries after restart.
4. Verify the native lifecycle and scoped fresh/resumed workers under the
   intended permissions, with per-scan settings isolated. Do not run target
   programs, builds or dependency installers during source review.

## Compiler-context gate

Qualify **all five compiler families**. Language availability is separate from
host qualification; supporting Linux must not drop Java or PHP to make a
smaller subset appear complete. Partial backend availability remains explicit
in coverage, and ordinary pattern/source review remains usable.

- Go: native oracle build and runtime identity; module snapshots, declaration
  references, bindings, callers and offline missing-dependency behavior.
- JS/TS: pinned Node/TypeScript/typings; Express-major selection, source-bound
  declarations and route/callback context.
- Python: pinned pure-Python mypy/typeshed and the intended analysis platform;
  resolutions, bindings and exact diagnostic messages.
- Java: a Linux runtime fingerprint accepted by the canonical oracle/surface.
  The current surface records a particular Homebrew JDK 27 fingerprint;
  a different vendor/runtime/module build is not implicitly equivalent.
- PHP: a Linux runtime identity accepted by the canonical lock, including its
  binary digest/version/modules, pinned PHPStan and stubs. The current lock
  records a particular macOS build. Its process supervisor uses Unix APIs,
  which also need Linux checks.

Repeat the configured five-family MCP lane and selected-evidence delivery tests
with the Linux runtimes. Retain compiler errors, missing dependencies and
partial/unresolved bindings. Check exact captured source and diagnostic
preservation; these results alone do not prove security-analysis quality.

## Publication gate

Publish a separately identified Linux candidate only after its declared gates
pass. Provide Linux installation and compiler instructions, checksums and
actual architecture coverage. Keep the existing macOS pilot/tag/assets
immutable. Independent Linux tester installation is a separate outcome from
container qualification. Evaluate finding correctness, counterevidence and
validation separately; time and tokens remain descriptive costs.
