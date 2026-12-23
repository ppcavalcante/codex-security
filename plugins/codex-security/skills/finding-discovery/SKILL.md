---
name: finding-discovery
description: Use when Codex is already in the finding-discovery phase of a security scan or the user explicitly asks to discover candidate security findings in a repository or code change. Do not use as the primary trigger for full PR, commit, branch, patch, or repository scans.
---

# Security Finding Discovery

Identify technically plausible security vulnerabilities in the authorized source, using the threat model and applicable security policy. Discovery preserves evidence for later validation; it does not decide final severity.

If your reader opens one skill at a time, use `$codex-security:security-references` for plugin files outside this skill.

Read `../../references/artifact-storage.md` before saving output and `../../references/security-guidance.md` before source review. Resolve applicable policy for each reviewed path, including delegated assignments. Honor explicit input and output paths; ask for an explicitly required input only when its absence prevents the requested analysis.

## Review the assigned source

Use [Semantic source inventory](../../references/semantic-maps.md) when supplied or when structured POIs help select review targets. Begin source orientation while preparation runs; check readiness at a useful review checkpoint. When ready, use the file-level source/sink/control facets and threat model to select unanswered security questions in scope. First query the kind and file with `view: "navigation"` and `includeControls: true`; copy an exact returned function into a full query for selected evidence. Keep map queries separate from large source-output commands. For a selected function in Go, Python, Java, JS/TS or PHP, inspect the full query's captured `source` body when supplied before rereading the same span. For authorization or route reachability questions, use `kind: "routes"` navigation to select a registration or lookup the selected handler by its exact returned file/function. Inspect the full route registration and ordered callback sources, retaining unresolved references; selected full function queries also supply captured route context. Then inspect callers, middleware and any missing source context to test whether a recorded check protects the relevant operation, value and path. Retain the question and its source-backed disposition on the existing review surface; carry the inventory, lead and query receipt IDs through handoff. Mapping is optional; pending preparation and unsupported code still need ordinary source review. Keep a deliberately independent baseline reviewer blind to map-selected leads.

Use the caller's inventory, authorized scope, and candidate output contract. For a standalone diff discovery request without a supplied inventory, follow the [standalone diff worklist](../security-scan/references/scan-artifacts-and-ledger.md) for changed files, receipts and the discovery report. For a standalone repository request, review the requested scope directly and return candidates with coverage limitations.

For a diff, inspect the actual changed behavior, including deleted files at the baseline revision. Follow supporting code far enough to understand the affected boundary; expand to sibling callers when a changed shared control affects them. Do not broaden into an unrelated repository audit.

For Go with a configured oracle, use `kind: "calls"` to inspect static declaration references and captured `callSources`; selected full function queries also attach `callContexts`. Check per-language compiler coverage, unresolved addresses and offline dependency gaps. These references can omit dynamic calls and include nested-closure references, so validate actual execution and controls in source.

For credentials in source, apply [Secrets Exposed In Source](../../references/core-scan.md#secrets-exposed-in-source), including the scan's reporting preferences, in each assignment. A diff that only removes a credential does not introduce that exposure.

## Evidence Criteria

- Trace attacker-controlled input or a privileged operation through the closest relevant control to the sink and security impact. Explain why the control is absent, bypassable, or applied to the wrong value or boundary.
- Check runtime reachability and deployment assumptions. Record effective guards and containment as counterevidence; a safe sibling implementation does not establish that the candidate path is safe.
- Preserve the root-control location as well as entrypoints, wrappers, concrete implementations, and sinks needed to understand the claim. When the claim covers several implementations, inspect those implementations rather than asserting that all are affected.
- Keep independently reachable vulnerable instances addressable. Merge duplicate observations of the same source/control/sink/impact instead of splitting cosmetic variants; retain all affected locations and original candidate IDs when merging.
- Follow explicit user or advisory seeds to their exact source and control. Record the evidence that supports, disproves, or leaves the seed unresolved; a nearby issue in the same family does not close it. Use only authorized source material and do not fetch advisory links without permission.
- Distinguish concrete security impact from maintainability or robustness concerns. A crash, dangerous API, optional feature, or missing check is a lead, not a finding by itself. Carry plausible candidates with explicit proof gaps to validation rather than inventing evidence or discarding them for lack of a runnable reproduction.

Divide independent review assignments among available workers when useful, with the target, scope, relevant policy/model, and required result fields. The parent reviews unassigned work and reconciles duplicates. Do not repeat validation or attack-path phases inside discovery.

## Candidate Output

<!-- finding-chains -->
For standalone discovery, the parent reads [Construct vulnerability chains](../../references/chain-findings.md) after gathering the leads. Include the resulting sequences in the candidate output for later validation and grading.
<!-- /finding-chains -->

For each candidate, retain:

- Stable candidate ID and title; preserve supplied seed or ledger IDs and advisory references.
- Affected file/line locations, labeling `entrypoint/wrapper`, `root_control`, `sink`, and `concrete_implementation` where useful.
- Attacker-controlled source, closest control, sink or broken control, plausible impact, and the source evidence connecting them.
- Counterevidence, deployment preconditions, unresolved questions, and what validation needs to establish.
- CWE IDs when known, otherwise an empty list.
- For repository or scoped-path instances, an instance key `<family>:<file>:<line>` when required by the caller.
- For diff findings, `relevant_lines` only where relevant buggy behavior overlaps the diff.

Finish when assigned source review and concrete follow-ups are accounted for. Record unfinished review honestly. If no plausible candidates remain, return that result with the actual reviewed scope and limitations.

When Python compiler coverage reports resolved API uses, inspect `kind: "resolutions"` on the semantic-map query tool for relevant files or selected functions. Preserve call/write/ref/value forms and review captured lines and candidate function bodies; catalog labels and structural candidates do not prove execution, dataflow or a vulnerability.

When Java compiler coverage is available, use `kind: "resolutions"` to inspect JDK API identities and original call/ref/write forms. Review captured lines, structural function candidates and available shapes; a method reference is not a call and line-level shapes are not exact call sites. Treat suppression contexts as unverified annotation syntax, including when retained from error files. Inspect compiler.java gaps and resolutionAvailability before using absent rows as evidence.

Use the same source, control, scope and freshness review standards across Go, JS/TS, Python, Java and PHP. Inspect per-language coverage and the available relationship contracts rather than assuming equivalent features or recall. PHP resolution rows retain call/ref/write and literal include-operand syntax; typed facts feed scoped overlays. Markers do not establish safety, and omitted first-class callable forms remain gaps. Shared integration changes must retain evidence and existing capabilities for all five families.

Use `kind: "resolutions"` consistently across Go, JS/TS, Python, Java and PHP when compiler facts are available. Preserve original forms, including Go ref and JS/TS read/new/event. Inspect captured source and catalog-label semantics before treating an API use as an operation. Check per-family availability and gaps; source context can exist without POIs, and older inventories do not gain facts retroactively. Keep Go call edges and Express routes distinct from API identities.
