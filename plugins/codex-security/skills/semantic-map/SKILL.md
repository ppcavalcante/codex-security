---
name: semantic-map
description: "Map or query the security-relevant structure of an authorized local codebase: inputs, consequential operations, checks, entrypoints, and their enclosing functions. Use for code orientation or to support another Codex workflow. Returns points of interest and coverage limits."
---

# Semantic map

If your reader opens one skill at a time, use `$codex-security:security-references` for plugin files outside this skill.

Read the workflow and delivery sections of [Semantic source inventory](../../references/semantic-maps.md), then use the semantic-map MCP tools for the user's authorized target and scope. Follow its language/evidence links as needed. Read long references in sections rather than one whole-file dump. Report the saved inventory ID, source snapshot, selected maps, freshness, useful queries, and coverage limitations. Investigate source evidence before making any security claim. Preserve the active workflow's policy, permissions, investigation allowance, and output contract.

Deliver evidence in focused packets: keep the successful structured reply, emit metadata separately, then emit one selected declaration or caller packet per outer reply as shown in [Deliver selected evidence](../../references/semantic-maps.md#deliver-selected-evidence). Preserve source hashes, full bindings, controls, values and gaps. Avoid printing whole batches or both MCP representations. Metadata and compact projections are distinct from inspected source; recover clipped evidence before relying on it. Use maps to settle an unanswered investigation question, rather than to meet a query count.

For value and receiver questions, select a full exact file/function review with `includeControls:true`. Inspect available `valueSites` alongside call bindings and caller source: identify assignment destinations and explicit returned expressions, then follow exact call-result links and callee declarations where supported. Verify substitutions, order, branches and receiver identity in source. Preserve binding/dispatch gaps; a result-use syntax link does not prove propagated values or a field mutation at runtime.

Keep authorized project/module context when preparing an inventory; focus later with query filters. Build paths are scope boundaries, so do not narrow them merely to select an interesting function or widen them to load an excluded dependency. Inspect `captureContext` and diagnostic text before interpreting empty compiler facts. File listing and backend availability do not establish complete resolution.

For investigations without a known entry point, start from the question and navigation rather than assuming a file. Follow source-bound helper and caller references across files, checking actual substitutions, receiver construction, order and exceptions. Seek counterevidence: a guard may apply to another value or branch, a helper may be a same-name distractor, and a caller may enforce the condition. State what supports the path, what disproves it, and which deployment or dispatch facts remain unavailable. Apply the same method across the supported language families; record only source-supported conclusions.
