# Exercise semantic maps during source review

Use the installed candidate from the [setup guide](semantic-map-tester-setup.md).
The packet's `review-fixture/` contains the same synthetic source as
`examples/semantic-map-tester/` in the repository. Do not execute these programs.

## Inspect a lead, not just a list of matches

Give Codex the absolute fixture directory and this request:

> Review only `<absolute review-fixture>` using the fork's semantic-map tools.
> Build an inventory including supporting declarations and the Go module file.
> Record the actual compiler backends and their diagnostics. Use navigation to
> select a source/sink question in each language folder, then query the exact
> returned file/function with full evidence and `includeControls: true`.
> Inspect captured source and available resolutions, call/value sites, bindings
> and callers. Explain what is established and what remains unknown. Do not
> execute the samples. A source/sink co-occurrence is not a vulnerability verdict.

Existing tool calls follow this sequence:

1. `build_codex_security_semantic_map` with the fixture as `targetPath`.
2. `query_codex_security_semantic_map` with its `inventoryId`,
   `kind: "source-sink"`, `view: "navigation"`, `includeControls: true`.
3. Copy an exact returned `path` and `function` into a full query. Do not guess
   the engine's function display name. Narrow to one language folder at a time.
4. Inspect source, `valueSites`, `callSites` and available binding or resolution
   contexts. Follow exact captured references when provided; read supporting
   source when the map cannot resolve it.
5. Record a conclusion with source evidence, counterevidence and unresolved
   conditions. Missing facts are coverage gaps, not proof of safety or a defect.

Pattern mode exercises the same source review workflow. It does not supply all
compiler facts below. In particular, the TypeScript alias/generic example can
lack a source/sink group until the Node/Express oracle adds type-based rules;
inspect source even when navigation has no group.

## Language exercises

| Folder       | Source question                                                                                  | Additional compiler evidence to inspect                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `go`         | Follow environment input through `choose` to `os.WriteFile`; find the `bridge` caller.           | API resolutions, direct declaration references, local bindings and captured helper/caller source; include `go.mod` and both `.go` files.    |
| `python`     | Follow `os.getenv` through imported `ports.choose` to `Path.write_text`.                         | mypy API forms and available static declaration bindings; distinguish a project-helper reference from a proven runtime call path.           |
| `java`       | Follow `System.getenv` through `Ports.choose` to `Files.writeString`.                            | javac identities, method shapes, available declaration/receiver candidates and diagnostics; include both Java files.                        |
| `php`        | Follow `getenv` through `choose` to `file_put_contents`.                                         | PHPStan API forms, available static bindings, applicable receiver/type overlays and diagnostic gaps; no Composer/autoload execution.        |
| `javascript` | Inspect ordered route callbacks; follow environment input through the imported helper to `exec`. | Express registration/callback context, API resolution and available helper bindings. The no-op middleware is not authorization.             |
| `typescript` | Follow an aliased Express `Request` through a generic helper to process execution.               | Type-based overlay source recovery, exact declaration references and captured route context. Pattern recall and enriched recall may differ. |

Use `kind: "resolutions"` for API forms. Configured Go and JS/TS binding
sidecars can supply rows too; check `resolutionAvailability` instead of assuming
an older inventory has them. Use `kind: "calls"` for Go declaration references
and `kind: "routes"` for JS/TS Express registrations. Relationship support
varies by family; none is a complete runtime call graph.

For environment-input examples, explain who could control the process
environment and what trust-boundary facts would be needed. No real deployment
or vulnerable application is supplied by these fixtures.

## Locally verified exercise expectations

Using the supplied candidate and these exact sources, the packaged MCP transport
returned one source/sink group for each Go, Python, Java, PHP and JavaScript
handler in pattern mode. The TypeScript alias/generic handler had no group.
With all five compiler backends provisioned from the public pinned source, all
six handlers returned a group, a bound `choose` helper in its supporting file,
and a local value site linked to that binding. Source hashes matched the files.
Go returned two static declaration references; JS/TS returned two Express route
registrations. Saved bindings survived an MCP restart, and an edited disposable
source retained its stale historical inventory while producing a new snapshot.

These are repeatable expectations for the synthetic exercises, not coverage or
security-quality guarantees for another repository. The checks reused trusted
host runtimes on the maintainer's Mac. They did not execute target programs or
run a model review; a second-machine installation and actual model assessment
remain tester outcomes.

## Verify scope and freshness

On a disposable copy, build a scoped inventory and record its ID. Edit a
selected source file as part of your authorized test. Query the old ID: it
should retain original captured source and report stale freshness. Prepare
current source without forcing the historical ID and confirm the new snapshot
reflects the edit. Preserve the packet's original fixture hashes.

Repeat a saved scoped query in a new session using the same state root. Compare
the inventory and captured source. A narrow review may omit a caller or helper;
that is a scope limitation, not permission to inspect unrelated paths.

## Evaluate a real review

Choose an authorized repository and scope. Record the question and why the map
selected the function. Look for an attacker-controlled entry, transformations,
enforcement in callers or middleware, the sensitive operation, prerequisites
and counterevidence. Validate or reject each lead from source. Keep a useful
rejected hypothesis alongside any confirmed finding in the feedback.

For a comparison with the regular plugin, use the same source revision, scope,
model/settings and objective in independent fresh sessions. Record which run
had compiler enrichment and which backends actually ran. Compare validated
findings, incorrect claims, useful rejected hypotheses, evidence depth and
coverage gaps. Time and tokens are costs, not the success criterion. A fixture
or larger point count alone cannot demonstrate better security analysis.
