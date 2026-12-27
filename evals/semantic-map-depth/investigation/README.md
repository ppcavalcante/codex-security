# Source investigation study

This is a new, implementation-author-controlled synthetic functional study.
Its references received a **separate Orca/Codex source assessment**,
including source findings frozen before author references were supplied. No
comparison reviewer outcome or independent authorship is established. It
neither retries nor completes earlier stopped production-source reviews.

There are twenty new multi-file cases, four for each family: Go, JS/TS, Python,
Java and PHP. JS/TS has two JavaScript and two TypeScript programs. Case IDs are
opaque, and question order is fixed by their ID hashes, independently of author
category/order or expected conclusion. The programs vary by family rather than
translating the same routing template five times.

| Family | Implementation selection                              | Value substitution                               | Effect/return ordering                                       | Unavailable application fact                      |
| ------ | ----------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------- |
| Go     | Type alias and concrete interface receiver            | Shared pointer field mutation                    | Named result changed by deferred closure                     | One fixed unknown concrete Writer                 |
| JS/TS  | Getter returns an imported callable                   | Closure reads mutated object state               | Finally mutates a returned object before its caller reads it | Declaration constrains an absent runtime selector |
| Python | Decorator replaces a file-writing function            | Shallow outer copy retains a nested record       | Context manager suppresses an exception after cleanup        | One fixed configured branch flag                  |
| Java   | Static overload selection despite runtime string type | Shared array swap and argument permutation       | Resource close throws before a pending return is delivered   | One fixed unknown Switch implementation           |
| PHP    | Class method overrides a trait method                 | An array copy retains an explicit reference cell | By-reference closure reads before/after finally mutation     | One fixed unavailable loop count                  |

These structures are intended to exercise source reasoning, not to guarantee a
harder benchmark or an advantage for maps. The claim is about each actual fixed
application under its written assumptions. Alternative compatible applications
justify unresolved conclusions; there is no hidden universal callback quantifier.

`cases.json` contains author references and meaningful source checkpoints.
It belongs to the trusted harness, outside reviewer targets. `fixture.mjs`
exports source files, case metadata, source-bound author examples and
`prepareInvestigationFixture(destination)`. Preparation writes only neutral
source, assumptions, questions, corpus identity and task instructions. References
and obligations are not copied into that target. Author examples test harness
wiring; matching them is not semantic adjudication.

Use the existing [source authoring brief](../reasoning/AUTHORING.md),
[assessment helpers](../reasoning/assessment.mjs) and
[actor/preparation/usage helpers](../values/README.md). Before model comparisons:

1. Retain the completed separate source assessment and its correction history.
   For any later source/reference change, repeat the relevant source review and
   refreeze before observing comparison reviewer results.
2. Record author/reviewer provenance. A fresh same-model conversation is a
   separate assessment, not independent human validation or independent authorship.
3. Freeze actual regular/fork payloads, engine/compiler pins, source/task hashes,
   model/reasoning/provider settings, order and preparation conditions. Keep
   optional use separate from an explicitly assisted treatment.
4. Verify source evidence is delivered for every configured family and report
   unresolved or partial bindings/diagnostics. Missing map facts are not proof
   of absence of a language behavior.
5. Use fresh reviewer conversations restricted to the neutral target, then assess
   their sealed responses against source with condition labels removed. Preserve
   citations and full reasoning; report disagreements per case and obligation.

The shared evaluator checks identities, exact snapshot citations and required
source coverage. It does not prove author or model reasoning true. Source syntax
and compiler checks likewise do not settle the claimed behaviors. No target
application, test or build should be executed during the study.

## Reference review and correction

A fresh Orca-launched Codex reviewer was configured with the author's observed
model/effort settings, `gpt-6.1-sol` / `high`. It first assessed all twenty
questions from source without the author answers; those findings and 66 exact
citations were frozen. Only then did it receive the author references and inspect
all 114 required checkpoints. It accepted nineteen references and requested one
checkpoint correction while retaining every conclusion label.

The Python decorator case `p-36ab` originally located a generic `return path`
anchor at line 5 inside the unused file writer. The intended evidence was the
selected nonwriting `memory` body at lines 8–9. Reference revision 2 uses a
unique multiline anchor for that complete body. Checkpoint construction rejects
ambiguous repeated anchors rather than silently selecting the first occurrence;
a regression covers this observed failure. Programs, questions, conclusions,
explanations and author example reviews are unchanged.

The same reviewer statically verified the correction and that the other nineteen
acceptances carry forward. Original findings, submitted references, assessments
and correction records remain separate local artifacts. Correction verification
did not inspect or execute the harness; its regression is a separate code check.
This process is a separate model assessment, not independent human validation.
No comparison condition or model-quality result follows from it.

## Preparation and next comparison

For map preparation, generate the neutral target outside the plugin, credential
and configured private state directories. Use the existing build tool with
`paths: ["source"]` and the five base maps: `go`, `javascript`, `python`, `java`
and `php`. This preserves supporting declarations and Go module metadata while
keeping author references outside the review target. Keep the runtime state
separate; do not weaken source-separation checks to scan a state directory.

Local installed-launcher qualification ran all five compiler backends and
reported every one of the twenty entry files as listed. Partial and unresolved
bindings remain visible, including getter/callable and decorated-function cases.
That is delivery/coverage evidence, not acceptance of the reference answers.
The initial state-overlapping setup refusal remains separate from the successful
preparation; no comparison reviewer was launched by either setup check.

Primary outcomes are correct substitutions and resource identity, supported
ordering/control explanations, counterevidence, errors and justified uncertainty.
Tokens and time describe cost. This study does not measure vulnerability recall,
security impact or general effectiveness; report another ceiling if one occurs.

Run the harness checks from the repository root:

```sh
node --test evals/semantic-map-depth/investigation/fixture.test.mjs
```
