# First semantic-map tester setup

The first candidate targets macOS arm64. It integrates OpenSemantic Maps with
this fork's Codex plugin; it does not establish improved finding quality or
target-wide recall. Windows/Linux qualification is separate.

## Receive and install the candidate

Use the reviewed marketplace directory and its source/engine manifest from the
maintainer. Keep that entire directory in a durable location outside generated
`dist/` folders. Install the stock Opengrep build from source commit
`43622ac0bd991ed85b0de359f0b626241194c26f` separately, following the map project's
`docs/BUILD.md`. A downloaded release that prints `1.30.0` is not necessarily
that commit. Retain the source-build provenance with the executable.

Use an existing Codex CLI installation with local plugin support. From a shell
whose PATH includes the trusted engine directory, register the durable copy:

```sh
codex plugin marketplace add /absolute/path/to/durable/marketplace
codex plugin add codex-security@codex-security-local
```

Select the local fork and disable a competing copy of the same plugin for that
session. Start a fresh Codex session with the engine on its inherited PATH.
Hosts launched outside this shell need the same existing operator-owned engine
provisioning. Keep model/provider/authentication settings as they are; installing
this candidate does not require changing them.

The marketplace includes the map bundle, its exact source revision and its
`LICENSE`/`NOTICE`. Pattern-only use needs no access to the private map source
repository. A maintainer can build the marketplace from this checkout using
the existing [build and staging steps](../sdk/typescript/docs/semantic-maps.md#enable-the-fork-in-a-native-codex-session).
Registering a marketplace does not itself verify which cached plugin version a
fresh Codex session selects.

## Verify the actual session

Ask the enabled plugin to report semantic-map status for a small repository you
are authorized to inspect. Compare the loaded plugin version, artifact source
revision, required engine and available engine with the supplied candidate
manifest. The current source snapshot is
`ba31b616c3c4f3099842deab5e341a3a9d42392c`, with stock engine `1.30.0` at the
commit above. Status verifies the version string, while build provenance
establishes the engine source commit.

Then build an inventory for a small explicit source scope and query a relevant
function. Check its code, source hash, scope and freshness against the actual
file. Record missing/incorrect labels and unsupported relationships separately
from confirmed findings. Mapping is optional; a failure must not stop ordinary
source review.

Stock PHP parsing has a known limitation: `($object->callback)()` can acquire a
`call_user_func` label or inaccurate callee/argument syntax. Read the captured
function and separate compiler evidence before naming the actual API. The
previous custom-engine preview corrected this case; its results do not carry
over to this candidate.

## Test richer compiler context

Compiler enrichment needs separately provisioned trusted runtimes for Go,
JS/TS, Python, Java and PHP. The current local configuration is revision-specific;
its paths belong to the tester's machine, outside the target repository. Use
the existing [compiler setup and family-specific instructions](../sdk/typescript/docs/semantic-maps.md#local-compiler-proof).
The helper configures JS/TS and extracts pinned source; the other family runtime
fields require the additional provisioning documented there. It is not a
complete automatic five-language installer.

Confirm the actual compiler mode and available backends. A pattern-only run is
valid within its stated limits, but does not demonstrate declaration-binding,
method/receiver or compiler-diagnostic enrichment. For a fully provisioned
candidate, inspect source-bound bindings and value context in every family in
scope; missing frames do not prove absence of a call or control.

## Feedback and rollback

Send the maintainer the candidate version, source/engine provenance, platform,
actual mapping/compiler mode, reproduction steps and expected versus observed
behavior. Share target source or findings only through an approved private
channel. Record preparation failures and unresolved cases as well as successes.
Time and token usage describe cost; correctness and useful analysis depth are
the main evaluation outcomes.

Retain the prior durable marketplace and its matching engine/toolchain
configuration. Use the host's plugin selection to return to that version and
start a new session. Keep old source/configuration paths available for existing
or resumed workers. Installing this candidate does not migrate historical
inventories to a different source or engine.
