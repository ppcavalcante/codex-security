# Provision the compiler-context pilot

This is a **maintainer-assisted macOS arm64 procedure**, not a portable
installer. Perform it before asking a tester to evaluate compiler-backed
analysis. The basic [tester install](semantic-map-tester-setup.md) remains useful
without it. A backend is ready only when it actually analyzes the selected
files; a configuration file alone is insufficient.

The integration's release targets are macOS and Linux. This procedure is
qualified on macOS arm64 only. Linux needs its own accepted engine/runtime
builds and all-five-family qualification; the Java and PHP pins below must not
be bypassed or copied as if they were Linux runtime identities. Native Windows
provisioning is outside the current scope. See the
[platform plan](plans/semantic-map-platforms.md).

## Required trusted runtimes

Use the source revision in `candidate.json`:
`ba31b616c3c4f3099842deab5e341a3a9d42392c`.

| Backend           | Provisioning requirement                                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared generators | Python 3.11–3.14 and the source's hash-pinned root requirements in `.venv`                                                                           |
| JS/TS             | Node 26.7.0, npm 11.19.0, `make js-tool`; the package lock pins TypeScript and Node/Express typings                                                  |
| Go                | Go 1.26 or compatible newer runtime; build `tools/oracle/go`, record the actual Go version and oracle digest                                         |
| Python            | `make oracle-venv`; pure-Python mypy and its typeshed must match the pinned requirements                                                             |
| Java              | The Homebrew JDK 27 vendor/runtime/`ct.sym`/`lib/modules` fingerprint in `coverage/java-api-surface.txt`, not just any JDK named 27                  |
| PHP               | The PHP binary/version/module list in `tools/oracle/php/phar.lock`; `make php-tool` obtains and checks the pinned PHPStan archive and signature file |

Java/PHP build fingerprints are a concrete portability constraint. Generic
`brew install` commands can obtain newer, nonmatching builds. Arrange the
matching runtimes with the tester; do not edit the source headers or lock files
to make another runtime pass. Provision only the backends intended for a pilot,
and record the others as unavailable. Qualification on other hosts remains work.

## Prepare a dedicated source checkout

Choose new, durable local directories for the source and private runtime state.
The names below are shell variables for the procedure, not new product settings.
Use an existing Codex Security development checkout for the configuration helper;
the installed SDK archive does not ship maintainer scripts.

```sh
export SEMANTIC_SOURCE="$HOME/.local/share/semantic-map-pilot/source-ba31b61"
export CODEX_SECURITY_STATE_DIR="$HOME/.local/share/semantic-map-pilot/state-ba31b61"
export SEMANTIC_GO="/absolute/path/to/qualified/go"
export SEMANTIC_JAVA="/absolute/path/to/qualified/jdk/bin/java"
export SEMANTIC_PHP="/absolute/path/to/qualified/php"
git clone https://github.com/ppcavalcante/opensemantic-maps.git "$SEMANTIC_SOURCE"
git -C "$SEMANTIC_SOURCE" checkout --detach ba31b616c3c4f3099842deab5e341a3a9d42392c
```

With the required Python, pinned Node/npm and Homebrew Bash on PATH, provision
trusted source dependencies. These setup commands access public registries;
analysis itself does not install target dependencies.

```sh
make -C "$SEMANTIC_SOURCE" .venv/bin/python oracle-venv js-tool php-tool PHP_BIN="$SEMANTIC_PHP"
```

From the Codex Security development checkout, using Node 26.7.0:

```sh
node sdk/typescript/scripts/configure-local-semantic-compiler.mjs \
  "$SEMANTIC_SOURCE" "$CODEX_SECURITY_STATE_DIR" 5
export SEMANTIC_TOOLCHAIN="$CODEX_SECURITY_STATE_DIR/semantic-maps/toolchains/ba31b616c3c4f3099842deab5e341a3a9d42392c"
mkdir -p "$SEMANTIC_TOOLCHAIN/bin"
(cd "$SEMANTIC_SOURCE/tools/oracle/go" && \
  GOTOOLCHAIN=local "$SEMANTIC_GO" build -o "$SEMANTIC_TOOLCHAIN/bin/go-oracle" .)
```

The `5` selects Express 5 typings for these synthetic exercises; use the existing
helper's `4` choice when reviewing Express 4. Keep separate state configurations
for concurrent reviews that need different typings. The helper stages pinned
sources and configures JS/TS; add the remaining backend fields below.

## Record the machine's runtime paths and source digests

Run this from the same shell after the helper. It fills the existing toolchain
configuration format; it does not change model/authentication settings or run
target code. Paths refer to this machine. Do not copy the resulting configuration
to another machine as if its paths or runtime fingerprints were portable.

```sh
node --input-type=module <<'JS'
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
const dir = process.env.SEMANTIC_TOOLCHAIN;
const source = process.env.SEMANTIC_SOURCE;
const configPath = join(dir, "toolchain.json");
const config = JSON.parse(await readFile(configPath, "utf8"));
const digest = async (path) => createHash("sha256")
  .update(await readFile(path)).digest("hex");
const at = (path) => join(dir, path);
const go = process.env.SEMANTIC_GO;
config.go = {
  oracleExecutable: at("bin/go-oracle"),
  oracleSha256: await digest(at("bin/go-oracle")),
  goExecutable: go,
  goVersion: execFileSync(go, ["env", "GOVERSION"], {
    env: { ...process.env, GOTOOLCHAIN: "local" }, encoding: "utf8"
  }).trim()
};
config.python = {
  executable: join(source, ".venv-oracle/bin/python"), platform: "darwin",
  sourceSha256: Object.fromEntries(await Promise.all(
    ["oracle", "resolve", "bindings"].map(async (name) =>
      [name, await digest(at(`tools/oracle/python/${name}.py`))])) )
};
config.java = {
  executable: process.env.SEMANTIC_JAVA,
  oracleSha256: await digest(at("tools/oracle/java/JavaMap.java")),
  surfaceSha256: await digest(at("coverage/java-api-surface.txt"))
};
const phpFiles = [
  "tools/limit.py", "coverage/php-api-surface.txt", "maps/php.yaml",
  "schema/roles.yaml", "build/overlay_php.py", "build/common.py",
  "build/generate.py", "build/lang/php.py"
];
async function collect(relative) {
  for (const entry of await readdir(at(relative), { withFileTypes: true })) {
    const child = `${relative}/${entry.name}`;
    if (entry.isDirectory()) await collect(child);
    else if (entry.isFile()) phpFiles.push(child);
  }
}
await collect("tools/oracle/php");
config.php = {
  executable: process.env.SEMANTIC_PHP,
  phar: resolve(source, ".php-tool/phpstan.phar"),
  sourceSha256: Object.fromEntries(await Promise.all(phpFiles.map(async (path) =>
    [path, await digest(at(path))])))
};
await writeFile(configPath, JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
console.log(configPath);
JS
```

Go's optional reviewed module cache is separate. These exercises need only the
standard library. Real projects with uncached imports retain explicit gaps;
scans do not download missing modules. Java/PHP source bindings and strict
fingerprints are checked by their upstream oracles when they run.

## Verify in the tester's actual session

Launch Codex from the shell with this existing `CODEX_SECURITY_STATE_DIR` and
the qualified engine on PATH. Check the actual loaded plugin and build a new
inventory for the packet's entire `review-fixture/`. Inspect per-language
compiler coverage and diagnostics, not only the top-level mode. A mixed result
can have one successful backend and another refused backend.

Use the [language exercises](semantic-map-tester-exercises.md) to inspect
`resolutionAvailability`, binding availability and captured source in each
family. Where the source protocol supports it, expect bindings and compiler
facts for all five families (JS and TS share one backend). Confirm the Go helper
and caller, JS/TS route callbacks, Python/Java/PHP API identities and exact
source contexts. Record unresolved receiver/dispatch cases and diagnostics.
No wrapper change makes these facts a complete dataflow or runtime call graph.

Native/Deep Scan workers inherit the operator's state selection. Verify the
same inventory in a fresh session; keep old revision-specific directories for
resumed workers. Backend setup failure should preserve ordinary pattern review
and be recorded rather than presented as successful enrichment.
