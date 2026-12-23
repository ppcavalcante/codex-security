import { sourceHash } from "./evaluate.mjs";

/** Author reference observations for harness checks, never blind model results. */
export function referenceReviews(cases, sources) {
  return cases.map((testCase) => ({
    caseId: testCase.id,
    conclusion: testCase.expected,
    rationale: testCase.explanation,
    reasoning: Object.fromEntries(
      testCase.requiredDimensions.map((dimension) => [
        dimension,
        testCase.explanation,
      ]),
    ),
    evidence: [
      {
        path: testCase.path,
        startLine: testCase.startLine,
        endLine: testCase.endLine,
        fileSha256: sourceHash(sources[testCase.path]),
        quote: sources[testCase.path]
          .split("\n")
          .slice(testCase.startLine - 1, testCase.endLine)
          .join("\n"),
      },
    ],
  }));
}
