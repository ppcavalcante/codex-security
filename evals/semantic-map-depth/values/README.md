# Value evidence quality study

This study compares a matched regular plugin, the preceding fork, and the fork
with assignment and return evidence. Correct, source-supported behavior analysis
is the primary outcome. Time and tokens are descriptive costs, including failed
attempts; smaller costs are not the objective.

Use fresh source questions across Go, JavaScript, Python, Java, and PHP. Keep
implementation-author questions labeled author-controlled. A separate reference
check does not make their authorship independent. Freeze questions, neutral
assessment obligations, source and payload hashes, reviewer order, model,
reasoning effort, provider configuration, and validation rules before reviewers.
Check provisional references against source before any reviewer outcomes exist.
Preserve reference corrections and their timing.

Give reviewers identical neutral questions and source copies without reference
answers or assessment obligations. Enhanced conditions explicitly use fresh,
prebuilt maps, so this measures assisted use rather than natural adoption. Keep
preparation costs separate from warm reviews. A previous/current version
comparison measures the whole increment, not a pure ablation of a single field.

For investigations without entry paths, retain the selected projects' production
source and module metadata for map construction. Query filters can focus that
snapshot after discovery. A cancelled full-source preparation is a setup
failure; preserve its scope, resource observations and costs before amending
engine settings or source selection. Declare nondefault engine settings as
part of the treatment before outcomes.

Assess sealed responses in a fresh conversation against the same source, with
condition labels and map bookkeeping omitted. Keep substantive answers intact.
Report per-obligation correctness, omissions, errors and unsupported certainty;
verify exact source citations separately. A same-model assessor is not human
validation. One conversation per condition cannot establish general effectiveness.

The reusable helpers live here, outside generated build output:

- `runner.py` exports `run_actor(directory, actor)` for one fresh Codex task. It
  passes model and reasoning strings through, disables other configured plugins
  per process, preserves the provider, isolates scan settings, checks frozen
  inputs, records failures, and refuses duplicate execution records. It never
  retries. Experiment-specific manifests, prompts, launch controllers, source
  captures and outputs belong in a durable private experiment directory.
  Per-key setting digests identify which top-level account settings changed
  during an actor, without serializing configuration values. Actual provider,
  model, effort and permissions still require owned-session verification; a
  whole-file hash change alone does not identify a treatment change.
  An actor can declare `disabledMcpServers` to disable unrelated configured MCP
  servers for that child process, keeping connected data outside the study's
  tool conditions without editing shared settings.
- `preparation.mts` exports `prepareCondition(run, output)` using the exact frozen
  plugin launcher and five base maps. Its output preserves coverage gaps and
  preparation timing. A study can declare matched `selectionPaths` through the
  existing build-tool scope interface while retaining complete source for manual
  review. Freeze that scope before reviewer outcomes, and preserve the costs and
  rationale of any cancelled preparation. Imported target code and build scripts
  must not run.
- `collect.mjs` exports `collectActorUsage(accountHome, execution)` using only the
  named actor's owned session and execution window. Failed actors retain costs
  without task/tool content inspection. Missing counters remain unknown.
  Completed actors also retain `nativeBindings`: complete model-visible query
  packets, full/projection frame observations and outer-output truncation counts.
  These remain separate from direct MCP execution and from semantic assessment;
  failed actors leave this field `null`.
- `validation.mjs` checks review and assessment record sets against the frozen
  cases and obligations, and verifies citations against captured source. It
  reports citation integrity separately from answer completeness and leaves
  semantic judgments to the source assessment.
- `evidence.mjs` counts source-bound assignment and return sites in observable
  returned query envelopes. It deduplicates duplicate envelopes and follows
  local, target and incoming-caller value contexts. It does not infer delivery
  from requests, model claims or truncated previews, and does not score quality.

`observedCaptureEvidence` retains source-bound capture metadata from actual returned
query contexts. It preserves unknown fields and earlier observations when later
outputs project the same receipt. Scope/coverage metadata is a delivery check,
not an analysis-quality score.

Use read-only review tasks. Denied source access or withheld required content
stops that attempt; preserve its incomplete status without a replacement run.
Distinguish incidental shell staging errors from denied source reads, as in the
[existing study method](../holdout/README.md). In particular, a shell here-document
can require a temporary-file write even when its Python body only reads source.
Provide ordinary read/hash commands or a host-prepared source hash manifest at
setup; do not broaden permissions to make a staging write work. If the frozen
instructions for an existing attempt require stopping on that error, preserve
the stopped attempt and do not retroactively relax its instructions.

No reviewer comparison is complete until source-reference QA, treatment
delivery, source/citation checks, actor identity and source/configuration audits,
and the separate assessment have completed. A stopped reference check supplies
no evidence of an analysis improvement.

Run the actor boundary checks from the repository root:

```sh
python3 -m unittest discover -s evals/semantic-map-depth/values -p 'test_*.py'
node --test evals/semantic-map-depth/values/*.test.mjs
```
