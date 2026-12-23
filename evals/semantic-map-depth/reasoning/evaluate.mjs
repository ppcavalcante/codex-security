import { evaluateDepthReviews } from "../evaluate.mjs";

/** Per-family results keep JS/TS as one family; variant results remain visible. */
export function evaluateReasoningReviews(
  cases,
  reviews,
  sources,
  adjudications = [],
) {
  const options = {
    claimScope:
      "the synthetic programs' write attempts and call/return order under declared assumptions",
  };
  const result = evaluateDepthReviews(
    cases,
    reviews,
    sources,
    adjudications,
    options,
  );
  return {
    ...result,
    variants: Object.fromEntries(
      [...new Set(cases.map((row) => row.variant))].map((variant) => [
        variant,
        evaluateDepthReviews(
          cases.filter((row) => row.variant === variant),
          reviews,
          sources,
          adjudications,
          options,
        ).summary,
      ]),
    ),
    authorship:
      "Implementation-author-controlled synthetic functional reasoning; not independent held-out security assessment.",
    limitations: [
      ...result.limitations,
      "All four source patterns have matched variants across families. Translation symmetry and author-controlled questions limit generalization.",
      "A reference response is harness data, never a measured reviewer outcome. Complete citations and declared dimensions do not establish correct reasoning.",
      "This corpus is separate from previous stopped production-source reviews and does not provide vulnerability-discovery or security-effectiveness results.",
    ],
  };
}
