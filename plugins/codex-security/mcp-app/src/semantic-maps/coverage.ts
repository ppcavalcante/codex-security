import type { Point, PointCounts } from "./types.js";

/** Count captured detections, never inferred recall or reviewed-code coverage. */
function countPoints(points: Point[]): PointCounts {
  const counts: PointCounts = {
    total: points.length,
    filesWithPoints: new Set(points.map((point) => point.where.file)).size,
    byOrigin: { map: 0, compilerOverlay: 0 },
    byRole: {},
    sourceFacets: {},
    sinkFacets: {},
  };
  for (const point of points) {
    const { role, facet, origin } = point.labels;
    counts.byOrigin[origin === "compiler-overlay" ? "compilerOverlay" : "map"]++;
    counts.byRole[role] = (counts.byRole[role] ?? 0) + 1;
    const facets =
      role === "source"
        ? counts.sourceFacets
        : role === "sink"
          ? counts.sinkFacets
          : undefined;
    if (facets) facets[facet] = (facets[facet] ?? 0) + 1;
  }
  return counts;
}

export function semanticMapPointCounts(points: Point[]) {
  return {
    all: countPoints(points),
    nonTest: countPoints(points.filter((point) => !point.where.test)),
  };
}
