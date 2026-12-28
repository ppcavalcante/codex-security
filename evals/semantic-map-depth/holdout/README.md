# Binding evidence quality experiment

This experiment follows the completed five-family production integration. Its
primary outcome is correct source reasoning, including supported paths, valid
dismissals and genuine uncertainty. Evidence volume and token savings do not
substitute for that outcome. The earlier discovery corpus reached its ceiling
in every condition and is retained as historical calibration, not reused as a
new held-out test.

The planned conditions are:

| Condition             | Plugin                   | Compiler binding protocol | Evidence workflow                                          |
| --------------------- | ------------------------ | ------------------------- | ---------------------------------------------------------- |
| Regular               | Matched upstream release | Unavailable               | Common bounded source-review task                          |
| Fork without bindings | Current fork             | Not requested             | Explicit assisted workflow using available maps and source |
| Fork with bindings    | Identical current fork   | Version 1                 | Same assisted workflow                                     |

The last two conditions use byte-identical plugin payloads and pinned compiler
inputs. Their separate operator-owned toolchain configurations differ only by
the existing optional `bindingProtocolVersion` field. This is an experimental
ablation using existing configuration, not a new product flag, install default
or public CLI surface. State and source copies are separate. Shared installed
settings and earlier reports are preserved.

Before reviewer launch, freeze source, instructions, answer rubric, assessment
criteria, source hashes, plugin hashes, conditions, reviewer order, model,
reasoning effort and validation allowance. Case authorship must be recorded.
A separate author may prepare held-out cases only when that delegation is
explicitly authorized. An implementation author's own cases must be labeled
author-controlled; neither a fresh model conversation nor a hidden rubric makes
case authorship independent. No author or reviewer should inspect earlier
stopped audits or withheld narratives.

Keep all five language families equally represented. Cases should require exact
actual/formal substitutions, caller/control evidence, resource identity and
explicit handling of unsupported dispatch or unavailable deployment bindings.
The reviewer receives neutral source and a task contract, not expected answers,
source checkpoints, other results or the evaluator. Do not copy the existing
binding qualification fixture and call its reuse held-out evaluation.

Use a common task, model and reasoning effort in fresh conversations. Read-only
reviewers may inspect trusted plugin guidance and assigned source, but may not
execute target applications/tests/builds, install target dependencies, expand
scope, delegate or alter source, configuration or permissions. Stop an attempt
on actual required-operation denial or a withheld response; preserve its
incomplete status. A failed incidental shell staging write is distinct from a
denied source read and stays denied. No new hard token or wall-time cap is
introduced.

Build enhanced inventories sequentially with the predeclared five base-map
families. Record complete preparation overhead separately from warm review time.
Verify actual treatment delivery and absence: with protocol 1 enabled, selected
contexts can carry `callBindings`; with it omitted, those records are absent.
Missing delivery invalidates a claim about exposure to bindings, even if a run
returns correct answers. Optional or mandatory use must remain explicit in the
condition name and report.

`evidence.mjs` measures returned binding frames and reviewer-declared links to
specific query/frame pairs. It keeps native outer replies and owned CLI MCP
replies separate. Duplicate text/structured envelopes are deduplicated. Different
scoped versions of one frame remain distinct observations, and a complete
zero-arity frame is not mistaken for unresolved evidence. Counts and valid links
are delivery/bookkeeping measures, not correctness or effective-control proof.

CLI completion events are not a lossless capture of every MCP result. Codex can
replace a large event result with a bounded text preview of the serialized
envelope while returning the original object to the consumer. See the public
[Codex event-result handling](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/core/src/mcp_tool_call.rs).
Such a preview can contain a truncation marker inside JSON and cannot be parsed
as the original response. It does not by itself establish failed tool delivery.

`cliBindingEvidence.observability` reports query events with receipts, events
without observable receipts, failures and detected truncated previews separately.
Each declared link also reports whether its query and binding were observed.
The existing delivered booleans mean verified in the supplied records; false
means unobserved, not proof of absence from the runtime result. A binding missing
from an observed query is distinct from a query whose response is unobserved.
Never recover IDs from partial JSON, submitted arguments or model assertions.
Keep the original event record and the visibility limitation.

`transport.mjs` exports `nativeBindingEvidence(events, execution, reviews)` for
the owned native session's outer tool replies within its execution window. It
counts output truncation separately from direct MCP previews and reads complete
returned JSON records, including staged metadata and declaration emissions.
It does not reconstruct clipped JSON or recover receipts from arguments,
terminal output strings or identifiers in prose. Distinct packets for one query
remain separate observations, so a later metadata/preview packet cannot erase a
previous complete frame. A query receipt in a metadata header proves neither
source-body delivery nor inspection. Compare these results with direct MCP
execution evidence without adding overlapping counts.

A code-mode projection can preserve a query receipt but return only selected
binding fields. `projectedFrameObservations` retains those received previews
separately. Missing argument or association arrays remain unknown, and a declared
link with only that preview reports `binding-projection-observed`. A later preview
does not replace a complete frame already observed for the same query. These
previews do not establish full binding delivery or a complete zero-arity call.

For an end-to-end delivery check, compare a direct MCP response with access to
the full structured object through the installed Codex consumer. In code mode,
retain that object and display compact projections of the relevant fields rather
than dumping the entire response. Audit the executed projection and compare it
with the expected source-bound records; model prose alone is not a receipt.
Record this functional check separately from review quality and from historical
responses. It does not retroactively verify an unobserved historical query or
justify dropping diagnostic text or imposing new response caps.

Use `measureDepthRun` for original per-response token receipts and owned task
wall time. Report input, cached input, output and reasoning tokens without
counting reasoning twice; keep missing counters null and currency unavailable.
Preserve preparation, reviewers, assessment and failed attempts separately.

After freezing responses, assess anonymous review sets against identical source
in a separate conversation. Check citation hashes and source checkpoints using
the existing evaluator; judge semantic validity separately, including false
claims, missed registered operations, unsupported dismissals and incorrect
certainty. A same-model assessment is not independent human validation, and
response style can weaken variant blinding. Do not invent a composite score or
claim general effectiveness from a single controlled comparison.

Run the evidence-collector regressions from the repository root:

```sh
node --test evals/semantic-map-depth/holdout/evidence.test.mjs
```
