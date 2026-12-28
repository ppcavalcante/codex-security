# Semantic source inventory

Use the model-visible semantic-map tools when a structural inventory helps the authorized workflow: repository orientation, discovery, triage, a fix, or fix verification. They are also available without a managed security scan. Continue the source review if the optional engine or map is unavailable; record the resulting coverage limit. Do not install dependencies during an offline scan.

The current dependency uses stock Opengrep 1.30.0 at the manifest's source commit. Its PHP parser can lower grouped property invocations such as `($object->callback)()` into `call_user_func` or method expressions. A resulting named API label or callee/argument capture can misidentify the written syntax. Inspect the complete captured function and separate compiler facts before identifying the API; do not assume the previous local custom-engine correction is present. Source and engine provenance, API-surface coverage and historical corpus recall do not establish target-wide completeness.

An owned native Standard conversation start begins optional mapping in the background; a later context call joins pending preparation. SDK-registered scans and other managed workflows start mapping when authoritative context is loaded. Managed scan context starts optional mapping in the background when no preparation is pending and returns `status: preparing` with a `preparationId` immediately. Begin source review using the authoritative target and scope; mapping readiness never gates it. Deep Scan gives fresh and resumed workers the same preparation ID within the existing discovery budget. SDK prompts defer heavy preparation until managed context is loaded or mapping is requested. Standalone validation, patching and policy work request mapping when it helps; patch completion does not force another build. Optional failure never stops source review. Canonical reports retain host-owned mapping limits and completion-time freshness, and completed evidence remains unchanged after remediation.

Ready context summarizes matching function counts and source/sink/control facets by file and composition kind. This navigation declares `includeControls: true`: sink and entrypoint groups remain visible even when local checks are recorded, and its counts describe operations to investigate rather than missing checks. At a useful checkpoint after initial source orientation, check readiness and use the threat model and file facets to choose unanswered security questions. First query a relevant kind and file with `view: "navigation"` and `includeControls: true`. This returns compact rows with exact function anchors, lead IDs, point/control counts and role facets, without code. Copy an exact returned function into a full query for selected evidence; do not guess names for exports. The default `view: "full"` retains full point records and separate local `controls`. Continue other review if preparation is still pending. The saved inventory retains the complete function index, source evidence and diagnostics. Ordinary queries carry coverage counts and limitations, with a `details` reference to retrieve full diagnostics through `get_codex_security_semantic_map_status({targetPath,inventoryId})`. No diagnostic text is redacted or discarded. Seed counts do not establish exhaustive review coverage; continue the broader source review, including controls and code outside those groups.

When a preparation ID was supplied, later call status or query with `{targetPath,preparationId}`. Both return promptly with `preparing` while work continues; query runs against the saved inventory once ready. Continue other review work rather than polling repeatedly or launching another build. These calls retain worker target/scope binding. Preparation lives in its existing MCP host and is cancelled when that host closes or its discovery signal is cancelled. If the host exits before persisting a result, status reports it unavailable; reload managed context to restart, or request current mapping within the assigned scope. Completion can seal `preparing` without waiting, and a later ready result never rewrites that sealed report.

1. If no host preparation was supplied, call `get_codex_security_semantic_map_status` with the authorized absolute `targetPath` to inspect dependencies. With `preparationId`, it checks background readiness. With `inventoryId`, it returns full unabridged coverage, diagnostics and the function index.
2. Call `build_codex_security_semantic_map` with the same target and the exact authorized `paths` and `excludePaths`. Omit paths only for an authorized whole-target review. `maps` optionally selects map IDs from status. Unchanged source, scope, maps, and compiler configuration reuse the same immutable inventory; edits create a new ID. The engine scans a private copy of the selected current files; Git targets use tracked and non-ignored untracked paths. Source links are skipped. No network, model request, project build, or repository script runs.

Build scope and review focus serve different purposes. Keep authorized project/module source and required in-scope compiler inputs in the inventory, then focus using query `path` and `function`. Narrowing build paths to entry files can remove supporting declarations, Go module files or Python stubs. A focused query cannot restore excluded context. Do not expand an assigned scope to repair compiler errors; use source and explicit uncertainty when supporting inputs are outside it.

Full file reviews with `includeControls:true` return `captureContext` when the selected file is captured, even if no primary lead or function body matches. It reports the file hash, captured same-language source count, captured function count, extra compiler-input capture/count, whether the backend listed the file, available binding counts for that file, and project/local diagnostic counts. A listed file or available backend is not successful type resolution. An empty binding list is not proof of no calls. Unknown historical metadata stays `null`; extra compiler-input counts describe the recorded Go module/Python stub inputs, not an inferred dependency closure. Worker scope filters source/input metadata before counting, and saved snapshots retain their historical hashes. Navigation and ordinary queries do not add this context. Full diagnostic text remains in the existing diagnostic contexts and inventory details. 3. Retain `inventoryId`, `targetPath`, `snapshot`, freshness, and coverage. Query with `query_codex_security_semantic_map`; filter by `role`, `facet`, exact `api`, literal file/directory `path`, or exact `function`. `kind` is `points` by default, or `source-sink`, `sink-sanitizer`, `entrypoint-guard`. Page selected queries with `offset` and `limit` (defaults 0 and 50) as needed for the investigation; `nextOffset` identifies remaining results, not completed review. Tests are omitted unless `includeTests: true`. 4. Share the question, ID, target, authorized scope, snapshot, and relevant query with assigned investigators; include `includeControls: true` for control review. Deep Scan worker tools bind the target and intersect the request with their coordinator-supplied scope, including resumed workers. A saved inventory survives MCP restart. Check freshness on reuse; rebuild after relevant edits. A stale query describes historical source. Omit `inventoryId` to prepare or reuse current source within the worker’s bound scope; supplying an ID always queries that saved snapshot.

## Deliver selected evidence

In code orchestration, retain the successful structured reply in `store` and emit metadata separately from selected declarations. Emit one selected declaration or caller packet per outer reply, preserving its source, hashes, controls, full argument/formal bindings, values and gaps. Printing an entire batch or both MCP representations can truncate evidence even when every query succeeds. Coverage summaries retain backend limitations at their most specific available level; parent arrays omit identical inherited copies. Full inventory details remain unchanged.

For example, set `targetPath`, `inventoryId`, `file` and `functionName` from the authorized target and exact returned references. Use the query tool's discovered name if its namespace differs. This first call retains the full reply and emits metadata and source identities, without declaration bodies:

```js
const reply =
  await tools.mcp__codex_security__query_codex_security_semantic_map({
    targetPath,
    inventoryId,
    kind: "sink-sanitizer",
    path: file,
    function: functionName,
    includeControls: true,
  });
store("semanticReview", reply);
if (reply.isError) {
  text(reply);
} else {
  const data = reply.structuredContent;
  const fields = [
    "results",
    "functionContexts",
    "resolutionFunctionContexts",
    "callSources",
    "resolutionSources",
    "callbackSources",
    "bindingDiagnosticContexts",
  ];
  const header = Object.fromEntries(
    Object.entries(data).filter(([key]) => !fields.includes(key)),
  );
  text({
    ...header,
    results: [],
    emission: "metadata-only",
    selections: fields.flatMap((field) =>
      (data[field] ?? []).map((value, index) => {
        const source = value.source ?? value.reference ?? value;
        return {
          field,
          index,
          language: value.language,
          reference: value.reference,
          source: {
            file: source.file,
            function: source.function,
            startLine: source.startLine ?? source.functionLine,
            startColumn: source.startColumn ?? source.functionColumn,
            endLine: source.endLine,
            endColumn: source.endColumn,
            fileSha256: source.fileSha256,
          },
        };
      }),
    ),
  });
}
```

After checking the returned file, declaration bounds and hash, select its actual `field` and `index` from that header. Set `selection` to that checked entry, for example `{field: "results", index: 0}`. Run it in a separate outer call. It emits the original record unchanged under its original collection, so a helper is not relabeled as a primary lead:

```js
const data = load("semanticReview").structuredContent;
const { field, index } = selection;
const packet = {
  queryReceipt: data.queryReceipt,
  inventoryId: data.inventoryId,
  snapshot: data.snapshot,
  emission: { field, index },
  results: [],
};
packet[field] = [data[field][index]];
text(packet);
```

A metadata header or source reference does not establish that its declaration was inspected. Follow relevant callers, helper returns and deduplicated source tables with their returned references. A selected context can contain many incoming callers and exceed one outer reply. Inspect its keys and array counts in storage before emitting it. For a large context, use an exact component path inside the selected record, for example `["callBindings", 0]` for one complete binding frame, `["callerBindingContexts", 0, "callers", 0]` for one caller, or `["source"]` for its body. If that caller is also large, select its body or a complete binding through a deeper path. Emit each component in a separate outer call:

```js
const data = load("semanticReview").structuredContent;
const { field, index } = selection;
const record = data[field][index];
const value = componentPath.reduce((part, key) => part[key], record);
const source = record.source ?? record.reference ?? record;
text({
  queryReceipt: data.queryReceipt,
  inventoryId: data.inventoryId,
  snapshot: data.snapshot,
  results: [],
  emission: { field, index, componentPath, partialRecord: true },
  selectedRecord: {
    language: record.language,
    reference: record.reference,
    source: {
      file: source.file,
      function: source.function,
      startLine: source.startLine ?? source.functionLine,
      startColumn: source.startColumn ?? source.functionColumn,
      endLine: source.endLine,
      endColumn: source.endColumn,
      fileSha256: source.fileSha256,
    },
  },
  fragment: value,
});
```

`fragment` is the unchanged value at that original path, not a complete declaration packet. Missing sibling fields remain uninspected, not empty. A complete binding frame retains its original arguments, target parameters, associations and gaps; do not replace it with an ID/status preview. Inspect the selected source body, relevant controls, caller bindings, returned values and counterevidence through their own paths. `resolutionFunctionContexts` identify declarations by `reference`; their bodies can be separate entries in `resolutionSources`. Select a `bindingDiagnosticContexts` entry for its full diagnostic text; a large entry can be emitted one `records` item at a time through the same component recipe. Retain the original receipt and exact component path with every fragment. The stored full reply stays unchanged. Fragment receipts do not establish full-record delivery, and the complete-packet collector does not reconstruct full frames from partial fragments.

Retain the full error reply and continue the active workflow under its existing mapping-failure policy. A later compact projection does not prove that earlier clipped fields were delivered. Choose queries to resolve the investigation question, rather than to satisfy a query count or one-query-per-language target.

## Record investigated leads

When host preparation already supplied an inventory, reuse it and start with selected leads in the assigned scope. Each composition group and its navigation entry have the same `leadId`, derived from source snapshot, query kind, and function identity. Query the group's kind, file and exact returned function with the default full view to retrieve its points. Issue navigation and selected evidence queries separately from large source-output commands. When using code orchestration, follow [Deliver selected evidence](#deliver-selected-evidence): retain the structured reply and emit metadata separately from selected evidence, without printing both MCP representations. For an error reply, retain the full reply and diagnostic text. Each successful query returns `queryReceipt` with a unique `id`, inventory/snapshot, query filters, returned count, and returned lead IDs. A receipt records returned data, not source access or validation.

For a lead you actually investigate, add the following optional `semanticMap` data to its existing `reviewState.surfaces` row through the normal scan-draft tool. Copy IDs from the returned results. Retain the investigation question, normal disposition and source-backed decision in `notes`. Ask which attacker-controlled value can reach the sensitive operation and which control protects that value on that path. Read callers and middleware where enforcement may occur outside the function. Reconcile overlapping observations in the same surface.

```json
{
  "label": "Command input in the selected handler",
  "disposition": "no_issue_found",
  "notes": "Question: can an arbitrary command selector reach invocation? The selector is checked against a fixed allowlist before invocation.",
  "semanticMap": {
    "inventoryId": "<inventoryId>",
    "leadId": "<leadId>",
    "queryIds": ["<queryReceipt.id>"],
    "evidence": [
      {
        "path": "src/handler.ts",
        "startLine": 12,
        "role": "sink",
        "explanation": "Invocation uses the checked command selector."
      }
    ],
    "controls": "The allowlist check at src/handler.ts:8 rejects unsupported selectors before invocation.",
    "findingRuleIds": []
  }
}
```

Evidence roles describe source, sink, caller or control. Explain relevant controls, their absence and counterevidence; do not infer them from map labels. Use `reported` only with actual findings and their `ruleId` values in `findingRuleIds`. Use `rejected` for a disproved candidate, `no_issue_found` for an investigated safe lead, and `needs_follow_up` for unresolved work. Preserve the trail through checkpoints, worker handoff and reduction; reuse saved surface IDs when updating a decision. A deliberately independent baseline reviewer retains its independent instructions.

Only selected investigations need rows. Do not copy every seed into the ledger or fetch the entire inventory to fill it. This optional tracking must not block source review or completion. Finalization preserves recorded trails under the sealed manifest's `extensions.semanticMapReview`, labelled `reviewer-declared`, and renders them in the report. Source evidence, controls, and decisions remain reviewer claims; the local comparison helper separately checks links to query receipts delivered in the original task's native logs. Missing, truncated, or older receipts remain unavailable, not proof of no mapping use.

Use source-sink to select functions for investigation. Its default sources are http-request, cli-arg, env, and ipc; `allSources: true` includes network, file-read, database, and deserialized outputs. A single dual-role call does not intersect itself. By default, sink-sanitizer and entrypoint-guard identify functions without a recorded sanitizer or guard. The optional `includeControls` defaults to false and preserves these absence semantics and response shapes. Set `includeControls: true` for investigation: those kinds return matching sinks/entrypoints even when checks exist, and every composition returns separate `controls` containing all recorded same-function guards and sanitizers. Role/facet/API filters select the operation points; the controls are retained independently for inspection. Point queries are unchanged. The receipt records the option, pagination still applies to groups, and the same function/kind/snapshot keeps the same lead ID. Recorded checks are not matched to values or paths: a check may protect another value, run too late or apply on another branch. An empty local controls list does not account for caller or middleware enforcement. Do not treat either result as a security verdict.

Read the source, callers, enforcement point, and counterevidence before making a claim. POIs are not findings, proof of a flow, or evidence that a control is missing. Keep them out of imported vulnerability records. Do not filter them by confidence or translate informational rule severity into vulnerability severity. Discovery and validation retain their existing evidence criteria.

For diff review, inventory only the selected current paths; inspect deleted source at the requested baseline separately. For patching or verification, rebuild after edits and verify the actual changed behavior. A disappearing POI does not prove a fix.

The result reports its actual mode. Pattern-only mode has no compiler-derived type facts or overlays. Configured compiler backends can enrich Go, JS/TS, Python, Java and PHP with their available API identities, bindings and diagnostics. Inspect each family's actual coverage and [compiler evidence contract](semantic-map-compiler-evidence.md); backend availability does not establish complete resolution. The oracles read the private source snapshot and trusted toolchain inputs, without running target scripts or installing target dependencies. Unresolved imports and native diagnostics remain coverage gaps. JS/TS uses a bundled syntax parser for function spans, including function columns; it does not load a project's tsconfig or execute its code. Zero unreviewed symbols describes the enumerated API surface, not complete call-site recall. The result retains unsupported files, missing anchors, engine errors and skipped paths. Historical corpus measurements, particularly overlay-assisted recall, do not establish recall on this target. C# has no bundled map yet.

## Compact navigation

`query_codex_security_semantic_map` accepts optional `view: "navigation"`; the default `"full"` preserves existing result shapes and evidence. Composition navigation returns `leadId`, file/function anchors, `pointCount`, `roles` facet lists and, with `includeControls`, `controlCount` and `controls` facet lists. Point navigation retains the point ID, rule/map, labels and locations without code. Filters, group identity, freshness, receipts and pagination are unchanged; the response declares the navigation view and its receipt records the option. Navigation is a selection aid, not source evidence. Full queries and stored inventories retain all source records, and full diagnostics remain in status.

For example, first request a page of `source-sink` navigation for `src/handlers.ts`. Then copy the selected row's exact `function` into a full query for that file. Keep both receipts if both informed the investigation. Do not infer safety from an empty result or map labels.

## Express route context

Use `query_codex_security_semantic_map` with `kind: "routes"` for authorization or route-reachability questions. Start with `view: "navigation"` and the literal registration file `path`, or use the exact returned callback `path` and `function` to find its registrations. With a function selector, the path filters the callback declaration; the returned registration can be in another captured file within the authorized scope. Without a function selector, paths match registration or resolved callback files. `role`, `facet` and `api` select the mapped registration operation. Existing pagination and test filters apply. The default query kind remains `points`.

Full rows carry stable `leadId` values, mapped `pointIds`/`apis`, method, path expression/literal, captured registration `source` and ordered `callbacks`. Array paths and argument indexes retain declared callback ordering. Direct references carry their exact file/function anchors; unresolved references retain their expression and reason. `callbackSources` returns captured declaration bodies once per reply, omitting code already inside a registration or delivered function. Navigation omits code and callback expressions. Function composition navigation also reports `registeredRoutes`; a selected full function composition includes related `routeContexts` and callback sources automatically.

The runtime starts only from mapped Express HTTP registration calls. It uses the existing TypeScript dependency with an in-memory source host to follow direct declarations, local constants, captured module imports and literal callback arrays. It runs no project code, tsconfig, plugins or dependency installation, and reads no files beyond the already captured snapshot for symbol lookup. Files are treated as Node modules; global script concatenation and project-specific module aliases are not modeled. Factories, mutable references, external code absent from the capture and dynamic expressions remain source questions. A callback name does not establish authentication or authorization.

These facts are route-local references, not a proven runtime call chain or dataflow. Global `app.use` middleware, mounted router prefixes, conditional registration and unmodeled mutations require separate review. A literal path is a registration path, not necessarily a complete public URL. Missing relationships do not prove a handler is unreachable or unprotected. Scope filters can hide a registration or callback body; ask the coordinator for needed supporting scope through the normal workflow. The tool does not expand worker permissions.

Facts and callback bodies belong to the same immutable snapshot and retain its freshness. A new normalization cache identity creates current inventories without rewriting older ones. A `routes` query against an older inventory explicitly reports missing relationship facts. Only returned contexts inform a recorded investigation; do not enumerate every route just to fill the review ledger.

## Selected function source

A full composition query with both a literal file `path` and exact `function` returns an additional `source` object when a newly built Go, Python, Java, JS/TS or PHP inventory has that function's captured body. It contains `file`, `function`, `startLine`, `startColumn`, `endLine`, `endColumn`, `fileSha256`, and `code`. Columns count UTF-8 bytes and the end location is exclusive. The code starts at the function syntax node; for an exported arrow it starts at the parameters rather than the assignment. The reply's inventory/snapshot and freshness apply to this body too.

Read this body to inspect the selected operation and its surrounding checks before requesting the same function again. Follow callers, imports and middleware with focused source reads when needed. This is source context, not a call graph, dataflow result or evidence that a control protects the operation.

Matched functions and directly referenced route callbacks are stored once per file/anchor from captured source bytes. JS/TS uses the existing syntax parser; Go, Python, Java and PHP use the native engine's enclosing-function spans. Newly built inventories retain available function columns to distinguish same-line declarations. Missing or invalid native spans are reported as coverage limitations; no body is guessed from nearby braces or indentation. No repository code or project config runs. Navigation, point queries and composition queries without both selectors retain their existing output without function bodies. Module-level points, incomplete engine spans and older inventories retain their point snippets without a `source` body. The next preparation uses the new normalization cache identity; previously saved inventories and sealed reports remain unchanged. An explicit old inventory query remains historical; source edits never replace its body with current source. Normal worker target and file-scope restrictions still apply.

Background preparation records `preparationStartedAt` and `preparationCompletedAt` on its persisted result. They describe the recorded preparation, including cache checks/reuse, rather than isolated engine time. A sealed pending report has no completion timestamp added afterward.

## Per-language capability coverage

New inventories include `coverage.languages`: selected map IDs, supported file count, captured function count, whether compiler overlays ran, and available relationship kinds for each language family. Ordinary coverage summaries retain these details. Counts describe captured facts, not audited functions or recall.

JS/TS compiler overlays and direct Express route relationships, Go compiler overlays/static declaration references, Python/Java API-resolution facts, and PHP API/type facts with scoped overlays have distinct capabilities. Captured function bodies alone do not imply compiler or relationship support for a language. Missing compiler or relationship support is distinct from finding no relevant operation in the source.

## Compiler and binding reference

The detailed backend contracts are in [Compiler and binding evidence](semantic-map-compiler-evidence.md). Select the relevant language or evidence section; read long references in sections so outer tool replies retain the needed text. The following topic links preserve the existing navigation anchors.

## Go oracle and static declaration references

See [Go oracle and static declaration references](semantic-map-compiler-evidence.md#go-oracle-and-static-declaration-references).

## Python API resolution

See [Python API resolution](semantic-map-compiler-evidence.md#python-api-resolution).

## Java API resolution and suppression syntax

See [Java API resolution and suppression syntax](semantic-map-compiler-evidence.md#java-api-resolution-and-suppression-syntax).

## PHP compiler facts

See [PHP compiler facts](semantic-map-compiler-evidence.md#php-compiler-facts).

## Balanced language coverage

See [Balanced language coverage](semantic-map-compiler-evidence.md#balanced-language-coverage).

## Shared API evidence across all five families

See [Shared API evidence across all five families](semantic-map-compiler-evidence.md#shared-api-evidence-across-all-five-families).

### Reviewing selected API leads

See [Reviewing selected API leads](semantic-map-compiler-evidence.md#reviewing-selected-api-leads).

### Call-site and argument source

See [Call-site and argument source](semantic-map-compiler-evidence.md#call-site-and-argument-source).

### Static declaration and positional bindings

See [Static declaration and positional bindings](semantic-map-compiler-evidence.md#static-declaration-and-positional-bindings).

### Following helper declarations

See [Following helper declarations](semantic-map-compiler-evidence.md#following-helper-declarations).

### Method declarations, receivers and diagnostics

See [Method declarations, receivers and diagnostics](semantic-map-compiler-evidence.md#method-declarations-receivers-and-diagnostics).

### Assignment destinations and returned values

See [Assignment destinations and returned values](semantic-map-compiler-evidence.md#assignment-destinations-and-returned-values).
