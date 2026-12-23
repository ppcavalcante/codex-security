import { isAbsolute, relative, resolve } from "node:path";
import { isWithin } from "../trusted-executable.js";
import { type Anchor, javascriptAnchor, javascriptAnchors } from "./anchors.js";
import { isTestSource, sha256, slash } from "./source.js";
import type {
  ApiResolution,
  FunctionSource,
  Label,
  MapDefinition,
  Point,
} from "./types.js";

import { expressRoutes } from "./routes.js";

interface Position {
  line: number;
  col?: number;
}
interface EnclosingContext {
  name?: string;
  kind?: string;
  start?: Position;
  end?: Position;
}
export interface EngineMatch {
  check_id: string;
  path: string;
  start: Position;
  end?: Position;
  extra: {
    lines?: string;
    enclosing_context?: EnclosingContext[];
    metavars?: Record<
      string,
      { abstract_content?: string; start?: Position; end?: Position }
    >;
  };
}

export function normalizePoints(
  matches: EngineMatch[],
  maps: MapDefinition[],
  inputRoot: string,
  sources: Map<string, Buffer>,
  overlays?: Map<string, Label & { map: string; origin: "compiler-overlay" }>,
  declarations: EngineMatch[] = [],
  resolutionSites: Pick<ApiResolution, "file" | "line">[] = [],
  sourceSites: EngineMatch[] = [],
) {
  const labels = new Map(
    maps.flatMap((map) =>
      Object.entries(map.labels).map(
        ([id, label]) =>
          [
            id,
            {
              ...label,
              map: map.id,
              origin: "map" as Point["labels"]["origin"],
            },
          ] as const,
      ),
    ),
  );
  for (const [id, label] of overlays ?? []) labels.set(id, label);
  const javascript = new Map<string, ReturnType<typeof javascriptAnchors>>();
  const functionSources = new Map<string, FunctionSource>();
  const points: Point[] = [],
    limitations: string[] = [];
  for (const [file, bytes] of sources)
    if (/\.(?:[cm]?[jt]s|[jt]sx)$/u.test(file)) {
      const parsed = javascriptAnchors(file, bytes.toString());
      javascript.set(file, parsed);
      if (parsed.diagnostics.length)
        limitations.push(
          `JavaScript/TypeScript syntax errors in ${file}; function anchors may be incomplete.`,
        );
    }
  function captureFunction(file: string, anchor: Anchor) {
    const key = JSON.stringify([file, anchor.line, anchor.column]);
    if (functionSources.has(key)) return;
    const bytes = sources.get(file)!;
    const text = bytes.toString();
    const parsed = javascript.get(file)!;
    const end = parsed.source.getLineAndCharacterOfPosition(anchor.end);
    const endLineStart = parsed.source.getPositionOfLineAndCharacter(
      end.line,
      0,
    );
    functionSources.set(key, {
      file,
      function: anchor.name,
      startLine: anchor.line,
      startColumn: anchor.column,
      endLine: end.line + 1,
      endColumn: Buffer.byteLength(text.slice(endLineStart, anchor.end)) + 1,
      fileSha256: sha256(bytes),
      code: text.slice(anchor.start, anchor.end),
    });
  }
  for (const site of resolutionSites) {
    const parsed = javascript.get(site.file);
    if (!parsed) continue;
    for (const anchor of parsed.anchors) {
      const end = parsed.source.getLineAndCharacterOfPosition(anchor.end);
      if (
        anchor.line <= site.line &&
        (end.line + 1 > site.line ||
          (end.line + 1 === site.line && end.character > 0))
      )
        captureFunction(site.file, anchor);
    }
  }
  function captureEngineFunction(file: string, context: EnclosingContext) {
    const { name, start, end } = context;
    if (!name || !start) return;
    const key = JSON.stringify([file, start.line, start.col]);
    if (functionSources.has(key)) return;
    const bytes = sources.get(file)!;
    function offset(position: Position | undefined) {
      if (
        !position ||
        !Number.isInteger(position.line) ||
        position.line < 1 ||
        !Number.isInteger(position.col) ||
        position.col! < 1
      )
        return undefined;
      let lineStart = 0;
      for (let line = 1; line < position.line; line++) {
        const newline = bytes.indexOf(10, lineStart);
        if (newline < 0) return undefined;
        lineStart = newline + 1;
      }
      const newline = bytes.indexOf(10, lineStart);
      const lineEnd = newline < 0 ? bytes.length : newline;
      const index = lineStart + position.col! - 1;
      return index <= lineEnd ? index : undefined;
    }
    const from = offset(start),
      to = offset(end);
    if (from === undefined || to === undefined || from >= to) {
      const message = `Function source unavailable at ${file}:${start.line}: the engine did not provide a complete captured function span.`;
      if (!limitations.includes(message)) limitations.push(message);
      return;
    }
    functionSources.set(key, {
      file,
      function: name,
      startLine: start.line,
      startColumn: start.col!,
      endLine: end!.line,
      endColumn: end!.col!,
      fileSha256: sha256(bytes),
      code: bytes.subarray(from, to).toString(),
    });
  }
  function selectedFile(match: EngineMatch) {
    const absolute = isAbsolute(match.path)
      ? match.path
      : resolve(inputRoot, match.path);
    if (!isWithin(inputRoot, absolute))
      throw new Error("Opengrep returned a point outside the source snapshot.");
    const file = slash(relative(inputRoot, absolute));
    const bytes = sources.get(file);
    if (!bytes)
      throw new Error(
        `Opengrep returned a point outside the selected source: ${file}`,
      );
    return { file, bytes };
  }
  for (const match of declarations) {
    const { file } = selectedFile(match);
    captureEngineFunction(file, {
      kind: "function",
      name: match.extra.metavars?.$F?.abstract_content,
      start: match.start,
      end: match.end,
    });
  }
  // Auxiliary syntax captures anchor functions without becoming API points.
  for (const match of sourceSites) {
    const { file, bytes } = selectedFile(match);
    const parsed = javascript.get(file);
    if (parsed) {
      const anchor = javascriptAnchor(
        parsed,
        bytes.toString(),
        match.start.line,
        match.start.col ?? 1,
      );
      if ("start" in anchor) captureFunction(file, anchor);
    } else
      for (const context of match.extra.enclosing_context ?? [])
        if (context.kind === "function") captureEngineFunction(file, context);
  }
  for (const match of matches) {
    const overlayIndex = match.check_id.indexOf("overlay-poi-");
    const rule = match.check_id.slice(
      overlayIndex >= 0 ? overlayIndex : match.check_id.indexOf("poi-"),
    );
    const label = labels.get(rule);
    if (!label)
      throw new Error(
        `Opengrep returned an unknown semantic-map rule: ${match.check_id}`,
      );
    const { file, bytes } = selectedFile(match);
    const context = match.extra.enclosing_context ?? [],
      enclosing = context[0];
    let name = enclosing?.name ?? null,
      line = enclosing?.start?.line ?? null;
    let column = enclosing?.start?.col ?? null,
      scope = enclosing?.kind ?? "package";
    const parsed = javascript.get(file);
    if (parsed) {
      const text = bytes.toString();
      const anchor = javascriptAnchor(
        parsed,
        text,
        match.start.line,
        match.start.col ?? 1,
      );
      name = anchor.name;
      line = anchor.line;
      column = anchor.column;
      scope = anchor.scope;
      if ("start" in anchor) captureFunction(file, anchor);
    } else if (
      file.endsWith(".go") &&
      !name &&
      match.extra.metavars?.$F &&
      match.extra.lines?.trimStart().startsWith("func")
    ) {
      name = match.extra.metavars.$F.abstract_content ?? null;
      line = match.start.line;
      scope = "function";
    } else if (file.endsWith(".go") && !name) {
      const lines = bytes.toString().split("\n");
      for (let index = match.start.line - 1; index >= 0; index--) {
        if (/^(?:func|var|const|type)\b/u.test(lines[index])) {
          const declaration = /^var\s+(\w+)\s*=/u.exec(lines[index]);
          if (declaration) {
            name = declaration[1];
            line = index + 1;
            scope = "package-var";
          }
          break;
        }
      }
    } else if (
      !name &&
      (file.endsWith(".py") || /\.(?:php|phtml)$/u.test(file))
    ) {
      name = file.endsWith(".py") ? "<module>" : "<file>";
      line = 1;
      scope = "module";
    }
    if (
      (file.endsWith(".java") || /\.(?:php|phtml)$/u.test(file)) &&
      scope === "class"
    ) {
      name = [
        ...context
          .filter((entry) => entry.kind === "class")
          .reverse()
          .map((entry) => entry.name),
        "<type>",
      ].join(".");
      scope = "type";
    }
    if (!parsed) {
      // Native function spans also distinguish declarations on the same line.
      // Older inventories retain their original anchors and remain readable.
      if (scope === "function" && enclosing)
        captureEngineFunction(file, enclosing);
      else column = null;
    }
    const where = {
      file,
      line: match.start.line,
      column: match.start.col ?? 1,
      endLine: match.end?.line ?? match.start.line,
      endColumn: match.end?.col ?? match.start.col ?? 1,
      function: name,
      functionLine: line,
      functionColumn: column,
      scope,
      test: isTestSource(file),
    };
    points.push({
      id: sha256(
        JSON.stringify([label.map, where, label.role, label.facet, label.api]),
      ),
      rule,
      map: label.map,
      where,
      labels: {
        role: label.role,
        facet: label.facet,
        api: label.api,
        origin: label.origin,
      },
      code: match.extra.lines ?? "",
    });
  }
  const unique = [
    ...new Map(points.map((point) => [point.id, point])).values(),
  ];
  const routes = javascript.size
    ? expressRoutes(unique, javascript, sources, captureFunction, (message) =>
        limitations.push(message),
      )
    : undefined;
  return {
    points: unique,
    ...(routes ? { expressRoutes: routes } : {}),
    functionSources: [...functionSources.values()],
    limitations,
  };
}
