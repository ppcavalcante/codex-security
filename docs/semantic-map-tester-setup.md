# Install the semantic-map tester candidate

This is an assisted pilot for **macOS arm64**, using a supplied local plugin
marketplace. [OpenSemantic Maps](https://github.com/ppcavalcante/opensemantic-maps)
is public under Apache-2.0. The integration targets **macOS and Linux**;
Linux qualification and portable compiler provisioning remain work. Native
Windows is outside the current Semantic Maps release scope. See the
[platform plan](plans/semantic-map-platforms.md) for qualification gates.

| Mode             | Installation                                                | What to exercise                                                                                                               |
| ---------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Pattern mode     | This guide and the separately installed pinned engine       | API candidates, captured functions, source/sink/control queries, freshness and review workflow                                 |
| Compiler context | Pattern setup plus maintainer-provisioned matching backends | API resolution, available declaration/receiver/caller evidence and compiler diagnostics across Go, JS/TS, Python, Java and PHP |

Both modes use semantic maps. Installing the plugin alone does not provision
the optional compiler backends. Record the mode actually used.

## 1. Get the packet and prerequisites

Download the archive and checksum from the
[initial tester prerelease](https://github.com/ppcavalcante/codex-security/releases/tag/semantic-maps-pilot-20261228).
Use the installation, exercise and feedback guides inside that packet so they
match its recorded candidate. This is an assisted pilot; compiler provisioning
and a genuine second-machine installation are still tester outcomes.

The maintainer supplies `codex-security-testers-macos-arm64.tar.gz` and its
SHA-256 through the group's artifact channel, plus the qualified engine
separately or its build instructions. For the compiler-context pilot, arrange
matching runtimes using the [compiler handoff](semantic-map-tester-compiler-setup.md).

The packet contains `marketplace/`, `candidate.json`, the optional SDK/CLI
archive, `smoke-fixture/`, `review-fixture/`, and these guides. It contains no
engine executable or per-machine compiler configuration.

Check the host and existing tools:

```sh
uname -s
uname -m
node --version
codex --version
codex plugin --help
```

Expect `Darwin` and `arm64`. The SDK supports Node `^22.22.2`, `^24.15.0`
or `^26.0.0`; fresh local installation used Node 22.22.2 and Codex 0.180.0.
Your CLI must support the plugin commands below. Keep your existing Codex
login, provider and model settings.

## 2. Verify and extract into a durable directory

From the directory containing the downloaded packet:

```sh
shasum -a 256 codex-security-testers-macos-arm64.tar.gz
```

Compare with the maintainer's supplied digest before continuing. Choose a new
parent directory for each candidate so extraction preserves previous versions.
For this pilot:

```sh
mkdir -p "$HOME/.local/share/codex-security-testers/pilot-20261228"
tar -xzf codex-security-testers-macos-arm64.tar.gz \
  -C "$HOME/.local/share/codex-security-testers/pilot-20261228"
export TESTER_PACKET="$HOME/.local/share/codex-security-testers/pilot-20261228/codex-security-testers"
cat "$TESTER_PACKET/candidate.json"
```

`TESTER_PACKET` is a shell convenience for these instructions. Keep the entire
extracted directory outside generated `dist/` folders.

## 3. Put the qualified engine on PATH

The candidate requires stock Opengrep **1.30.0** built from
`43622ac0bd991ed85b0de359f0b626241194c26f`. Follow the public
[source-build instructions](https://github.com/ppcavalcante/opensemantic-maps/blob/ba31b616c3c4f3099842deab5e341a3a9d42392c/docs/BUILD.md)
if the maintainer has not provided the executable separately. A release download
that prints `1.30.0` is not necessarily that source commit.

Replace the example directory with your qualified executable's directory, then
use the same shell for installation and Codex startup:

```sh
export TESTER_ENGINE_DIR="/absolute/path/to/qualified/opengrep/bin"
export PATH="$TESTER_ENGINE_DIR:$PATH"
command -v opengrep
opengrep --version
shasum -a 256 "$TESTER_ENGINE_DIR/opengrep"
```

Expect `1.30.0`. Retain the source commit/build receipt and binary digest. The
packet's engine digest identifies the maintainer's tested executable; an
independent rebuild needs its own provenance. Status checks the version string,
not how the executable was built. No engine is installed during scans.

## 4. Install and start the fork

```sh
codex plugin marketplace add "$TESTER_PACKET/marketplace"
codex plugin add codex-security@codex-security-local
codex plugin list --marketplace codex-security-local --json
```

Compare the candidate version with `candidate.json`. Enable the local fork and
disable a competing Codex Security copy for this session in your host's plugin
settings. Start a **new** session from this shell:

```sh
codex
```

Hosts launched another way must inherit the same engine PATH. Registering a
marketplace does not prove that an existing session selected the new plugin.
Check the loaded plugin identity in the fresh session as well as the artifact
provenance returned by its tools.

The SDK/CLI archive is optional for native Codex testing. To test its CLI too:

```sh
npm install --ignore-scripts --prefix "$TESTER_PACKET/cli" "$TESTER_PACKET/codex-security-candidate.tgz"
"$TESTER_PACKET/cli/node_modules/.bin/codex-security" --help
```

Installing the upstream package name from the registry selects the regular
upstream distribution. The packet's guides describe this pilot; the immutable
SDK archive retains the documentation from its recorded build commit.

## 5. Confirm the tools work before reviewing a real repository

Print the absolute smoke target path:

```sh
printf '%s\n' "$TESTER_PACKET/smoke-fixture"
```

Paste that path into this request in the fresh Codex session:

> Use the fork's semantic-map tools on `<absolute smoke target>`. Call
> `get_codex_security_semantic_map_status`, then
> `build_codex_security_semantic_map` for that target. Report the source pin,
> engine availability/version, actual compiler configuration and inventory ID.
> Query `kind: "points"` and inspect the captured function context for each of
> the six source files. Compare source hashes with the files. Do not execute
> these programs or treat these API matches as vulnerability findings.

Expected pattern-mode smoke result:

- Source revision `ba31b616c3c4f3099842deab5e341a3a9d42392c`, the engine above,
  and all 16 maps available.
- Six files: `example.go`, `example.js`, `example.ts`, `example.py`,
  `Example.java`, `example.php`; each has one mapped point and one captured
  function context. `candidate.json` records their hashes.
- Without compiler configuration, mode is `pattern-only`. This is expected,
  not a fully enriched result.
- A new session querying the saved inventory using the same private state root
  retains its captured source. File-writing examples are not security findings.

If tools are absent, check plugin selection and restart. If the engine is
unavailable, check PATH in the launching shell. If provenance differs, check
which cached candidate was loaded. Keep exact diagnostics in private feedback.

## 6. Exercise analysis depth and return feedback

Use the [review exercises](semantic-map-tester-exercises.md), covering every
supported family. The synthetic sources are in `review-fixture/` in the packet
and `examples/semantic-map-tester/` in this repository. Then select a real
repository and scope you are authorized to review. Mapping must lead to source
inspection, control analysis and validation or rejection of a hypothesis.

Stock PHP parsing can label `($object->callback)()` as `call_user_func` or
misrepresent callee/argument syntax. Read the captured source and separate
compiler evidence before naming the actual API.

Use the [feedback form](semantic-map-tester-feedback.md). Correctness, useful
depth, rejected hypotheses and validation matter most. Time and tokens describe
cost; lower cost is not the goal of the pilot.

Retain previous marketplaces and matching engine/toolchain configurations.
To stop using the fork, disable it in the host's plugin settings, enable the
regular plugin if desired, and start a fresh session. Keep toolchain paths
needed by existing or resumed workers. Historical inventories are not migrated
to another source or engine pin.

A fresh application environment on the maintainer's Mac has passed; a genuine
second-Mac installation is an explicit first-tester outcome. Installation and
inventory checks alone do not establish improved model analysis quality.
