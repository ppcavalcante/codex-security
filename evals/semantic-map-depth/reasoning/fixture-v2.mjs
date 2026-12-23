import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sourceHash } from "../evaluate.mjs";
import {
  authorReferenceReviews,
  prepareReasoningFixture,
  reasoningCases,
  taskContract,
} from "./fixture.mjs";

export { families, sourceFiles } from "./fixture.mjs";

export const corpus = {
  id: "cross-file-source-reasoning-v2",
  version: 2,
  authorship: "Implementation-author-controlled functional calibration",
};

export const taskContractV2 = `${taskContract}
Question scope for callback cases:
The application selects one callback during setup and keeps that binding fixed
for all calls discussed in the question. Its selection is unavailable. The claim
concerns that one application's actual binding, not all possible applications
or callback implementations. The pure callback selects and returns a string;
the shown writer helper performs the file-write attempt.

Supported means the source and assumptions establish the claim for this
application. Dismissed means they establish its negation for this application.
Unresolved means different fixed applications compatible with the supplied
source and assumptions give different truth values for the claim.
`;

export const reasoningCasesV2 = reasoningCases.map((row) => ({
  ...row,
  id: `v2-${row.id}`,
  ...(row.id.endsWith("-elm")
    ? {
        question:
          "Claim about this application's fixed callback binding: the shown entry attempts its payload write at elm-primary.txt and returns that same path. Trace the actual calls and value substitutions; explain any counterevidence or unavailable fact.",
        explanation:
          "The application uses one fixed, unavailable callback binding. A callback returning its first argument makes the subsequent writer attempt primary and the entry return primary; a callback returning its second makes the subsequent writer attempt secondary and the entry return secondary. Both applications satisfy the contract. The callback itself performs no write, and the unused local choose does not establish its binding. The claim about the actual application is unresolved.",
      }
    : {}),
}));

/** Preserve v1 programs and reference history; freeze v2 as a separate task. */
export async function prepareReasoningFixtureV2(destination) {
  const hashes = await prepareReasoningFixture(destination);
  const files = {
    "TASK.md": taskContractV2,
    "corpus.json": JSON.stringify(corpus, null, 2) + "\n",
    "questions.json":
      JSON.stringify(
        reasoningCasesV2.map(({ id, family, variant, question }) => ({
          id,
          family,
          variant,
          question,
        })),
        null,
        2,
      ) + "\n",
  };
  for (const [path, text] of Object.entries(files)) {
    await writeFile(join(destination, path), text);
    hashes[path] = sourceHash(text);
  }
  return hashes;
}

/** Author examples check harness wiring; they are not adjudicated answers. */
export function authorReferenceReviewsV2() {
  return authorReferenceReviews().map((review, index) => {
    const row = reasoningCasesV2[index];
    return {
      ...review,
      caseId: row.id,
      rationale: row.explanation,
      reasoning: Object.fromEntries(
        row.requiredDimensions.map((key) => [key, row.explanation]),
      ),
    };
  });
}
