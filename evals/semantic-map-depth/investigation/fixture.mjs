import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import drafts from "./cases.json" with { type: "json" };
import { evaluateDepthReviews, sourceHash } from "../evaluate.mjs";

export const families = ["go", "javascript", "python", "java", "php"];
export const corpus = {
  id: "source-investigations-v1",
  version: 1,
  referenceRevision: 2,
  authorship: "Implementation-author-controlled synthetic functional study",
  status: "source-reference-reviewed-awaiting-comparison-freeze",
};

export const taskContract = `Analyze the supplied synthetic sources without executing them.
For each question, trace the shown entry across its relevant files. Establish
which declaration/resource is selected, how actual arguments and mutable values
reach an effect, and the difference between return-expression evaluation,
cleanup/exception handling, and delivery of a result to the caller. Use the
language's ordinary semantics; similar names and recorded API roles are not
proof of a binding, receiver identity, value flow or runtime effect.

Each question is local to its source directory. Assume ordinary imports succeed
and the shown filesystem primitives attempt their supplied path and return
normally. Explicit throws/raises and their shown handling still apply. Discuss
attempts, not persistence, permissions, production impact or security defects.
Read each case's ASSUMPTIONS.md when supplied. For unavailable setup bindings,
the application has one fixed binding/value as described there; the question
concerns that actual application, not all compatible applications. Do not infer
an unavailable initializer, implementation or value from a declaration or name.

Classify each claim as supported, dismissed or unresolved. Supported means the
source and assumptions establish it; dismissed means they establish its
negation. Unresolved means compatible fixed applications give different truth
values. Explain the specific missing fact and two compatible outcomes, while
retaining any local facts that are established. Give exact source citations,
actual/formal or field substitutions, order and counterevidence as applicable.
The questions concern functional behavior, not vulnerability findings.

Do not execute the source, tests, builds or target setup; install dependencies;
modify source or settings; delegate; or expand the supplied review scope.
`;

export const sourceFiles = {
  "source/go/go.mod": "module example.invalid/investigations\n\ngo 1.26\n",
  "source/python/__init__.py": "",
};

function caseDirectory(row) {
  return `source/${row.family}/${row.id.replaceAll("-", "_")}/`;
}

/** A checkpoint must identify one source fragment, not the first namesake. */
export function sourceCheckpoint(source, needle, { key, path }) {
  const start = source.indexOf(needle);
  if (start < 0) throw new Error(`Missing author source checkpoint: ${key}`);
  if (source.indexOf(needle, start + 1) >= 0)
    throw new Error(`Ambiguous author source checkpoint: ${key}`);
  const startLine = source.slice(0, start).split("\n").length;
  return {
    key,
    path,
    startLine,
    endLine: startLine + needle.split("\n").length - 1,
  };
}

for (const row of drafts) {
  const prefix = caseDirectory(row);
  for (const [file, text] of Object.entries(row.files))
    sourceFiles[prefix + file] = text;
  if (row.family === "python") sourceFiles[prefix + "__init__.py"] = "";
}

export const investigationCases = drafts
  .map((row) => {
    const prefix = caseDirectory(row);
    const evidenceScopes = Object.entries(row.files).map(([file, text]) => ({
      path: prefix + file,
      startLine: 1,
      endLine: text.trimEnd().split("\n").length,
    }));
    const requiredEvidence = row.steps.map((step, index) => {
      const path = prefix + step.file;
      return sourceCheckpoint(sourceFiles[path], step.needle, {
        key: `${row.id}.${step.dimension}.${index}`,
        path,
      });
    });
    return {
      id: row.id,
      family: row.family,
      language: row.family,
      variant: row.variant,
      question: row.question,
      path: evidenceScopes[0].path,
      startLine: evidenceScopes[0].startLine,
      endLine: evidenceScopes[0].endLine,
      evidenceScopes,
      requiredEvidence,
      requiredDimensions: [...new Set(row.steps.map((step) => step.dimension))],
      expected: row.expected,
      explanation: row.explanation,
    };
  })
  .sort((left, right) =>
    sourceHash(left.id).localeCompare(sourceHash(right.id)),
  );

/** Write only neutral task/source material; references stay in the trusted harness. */
export async function prepareInvestigationFixture(destination) {
  const questions = investigationCases.map(
    ({ id, family, variant, question, path }) => ({
      id,
      family,
      variant,
      question,
      entrySource: path,
    }),
  );
  const files = {
    ...sourceFiles,
    "TASK.md": taskContract,
    "questions.json": JSON.stringify(questions, null, 2) + "\n",
    "corpus.json": JSON.stringify(corpus, null, 2) + "\n",
  };
  for (const [path, text] of Object.entries(files)) {
    const target = join(destination, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, text);
  }
  return Object.fromEntries(
    Object.entries(files).map(([path, text]) => [path, sourceHash(text)]),
  );
}

/** Author observations check harness wiring, not semantic truth or model quality. */
export function authorReferenceReviews() {
  return investigationCases.map((row) => ({
    caseId: row.id,
    conclusion: row.expected,
    rationale: row.explanation,
    reasoning: Object.fromEntries(
      row.requiredDimensions.map((dimension) => [
        dimension,
        drafts
          .find((draft) => draft.id === row.id)
          .steps.filter((step) => step.dimension === dimension)
          .map((step) => step.observation)
          .join(" "),
      ]),
    ),
    evidence: row.evidenceScopes.map((scope) => ({
      ...scope,
      fileSha256: sourceHash(sourceFiles[scope.path]),
      quote: sourceFiles[scope.path]
        .split("\n")
        .slice(scope.startLine - 1, scope.endLine)
        .join("\n"),
    })),
  }));
}

export function evaluateInvestigationReviews(reviews, adjudications = []) {
  const evaluate = (cases) =>
    evaluateDepthReviews(cases, reviews, sourceFiles, adjudications, {
      claimScope:
        "synthetic source behavior under explicit fixed-application assumptions",
    });
  const result = evaluate(investigationCases);
  return {
    ...result,
    variants: Object.fromEntries(
      [...new Set(investigationCases.map((row) => row.variant))].map(
        (variant) => [
          variant,
          evaluate(investigationCases.filter((row) => row.variant === variant))
            .summary,
        ],
      ),
    ),
    authorship: corpus.authorship,
    referenceStatus: corpus.status,
    limitations: [
      ...result.limitations,
      "References received a separate Orca/Codex source assessment with matching requested model settings and a verified checkpoint correction. This is not independent human validation; hash and citation checks alone do not establish semantic truth.",
      "No reviewer outcome or security-effectiveness claim follows from this fixture or its author reference examples.",
      "Designed structural differences do not establish that the study avoids the earlier ceiling or generalizes to real audits.",
    ],
  };
}
