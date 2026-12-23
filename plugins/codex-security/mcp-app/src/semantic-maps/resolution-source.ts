import { isTestSource, sha256 } from "./source.js";
import type {
  ApiResolution,
  FunctionSource,
  Label,
  MapDefinition,
} from "./types.js";

export function resolveApiSources(
  rows: Pick<ApiResolution, "api" | "form" | "file" | "line">[],
  maps: MapDefinition[],
  contents: Map<string, Buffer>,
  bodies: FunctionSource[],
  language: string,
): ApiResolution[] {
  const catalog = new Map<string, Map<string, Label>>();
  for (const map of maps.filter((map) => map.language === language))
    for (const label of Object.values(map.labels)) {
      const labels = catalog.get(label.api) ?? new Map<string, Label>();
      labels.set(JSON.stringify(label), label);
      catalog.set(label.api, labels);
    }
  const files = new Map<
    string,
    { lines: string[]; hash: string; bodies: FunctionSource[] }
  >();
  return rows.map((row) => {
    let file = files.get(row.file);
    if (!file) {
      const bytes = contents.get(row.file)!;
      file = {
        lines: bytes.toString().split("\n"),
        hash: sha256(bytes),
        bodies: bodies.filter((body) => body.file === row.file),
      };
      files.set(row.file, file);
    }
    const { lines } = file;
    if (row.line > lines.length)
      throw new Error(
        `API resolution line outside captured file: ${row.file}:${row.line}`,
      );
    const code = lines[row.line - 1];
    return {
      ...row,
      test: isTestSource(row.file),
      catalogLabels: [...(catalog.get(row.api)?.values() ?? [])],
      source: {
        file: row.file,
        startLine: row.line,
        startColumn: 1,
        endLine: row.line,
        endColumn: Buffer.byteLength(code) + 1,
        fileSha256: file.hash,
        code,
      },
      functionCandidates: file.bodies
        .filter(
          (body) =>
            body.file === row.file &&
            body.startLine <= row.line &&
            (body.endLine > row.line ||
              (body.endLine === row.line && body.endColumn > 1)),
        )
        .map((body) => ({
          file: body.file,
          function: body.function,
          functionLine: body.startLine,
          functionColumn: body.startColumn,
          test: isTestSource(body.file),
        })),
    };
  });
}
