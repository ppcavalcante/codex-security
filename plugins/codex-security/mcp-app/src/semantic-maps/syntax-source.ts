import { isAbsolute, relative, resolve } from "node:path";
import { isWithin } from "../trusted-executable.js";
import { sha256, slash } from "./source.js";
import type { EngineMatch } from "./normalize.js";
import type { SourceSpan } from "./types.js";

/** Capture original bytes, not the engine's normalized metavariable text. */
export function syntaxSourceCapture(
  inputRoot: string,
  sources: Map<string, Buffer>,
  label: string,
  expression: string,
) {
  const files = new Map<
    string,
    { bytes: Buffer; starts: number[]; hash: string }
  >();
  return (match: EngineMatch) => {
    const absolute = isAbsolute(match.path)
      ? match.path
      : resolve(inputRoot, match.path);
    if (!isWithin(inputRoot, absolute))
      throw new Error(`${label} is outside the captured source.`);
    const file = slash(relative(inputRoot, absolute));
    let captured = files.get(file);
    if (!captured) {
      const bytes = sources.get(file);
      if (!bytes)
        throw new Error(`${label} is outside selected source: ${file}`);
      const starts = [0];
      for (let index = 0; index < bytes.length; index++)
        if (bytes[index] === 10) starts.push(index + 1);
      captured = { bytes, starts, hash: sha256(bytes) };
      files.set(file, captured);
    }
    const { bytes, starts, hash } = captured;
    function offset(position: EngineMatch["start"] | undefined) {
      if (
        !position ||
        !Number.isInteger(position.line) ||
        !Number.isInteger(position.col) ||
        position.line < 1 ||
        position.line > starts.length ||
        position.col! < 1
      )
        return undefined;
      const start = starts[position.line - 1];
      const end =
        starts[position.line] === undefined
          ? bytes.length
          : starts[position.line] - 1;
      const value = start + position.col! - 1;
      return value <= end ? value : undefined;
    }
    function capture(
      start: EngineMatch["start"] | undefined,
      end: EngineMatch["start"] | undefined,
    ): SourceSpan | undefined {
      const from = offset(start),
        to = offset(end);
      if (from === undefined || to === undefined || to < from) return;
      return {
        startLine: start!.line,
        startColumn: start!.col!,
        endLine: end!.line,
        endColumn: end!.col!,
        code: bytes.subarray(from, to).toString(),
      };
    }
    const span = capture(match.start, match.end);
    if (!span?.code)
      throw new Error(
        `Incomplete captured ${expression} expression: ${file}:${match.start.line}`,
      );
    const within = (inner: SourceSpan) =>
      (inner.startLine > span.startLine ||
        (inner.startLine === span.startLine &&
          inner.startColumn >= span.startColumn)) &&
      (inner.endLine < span.endLine ||
        (inner.endLine === span.endLine && inner.endColumn <= span.endColumn));
    return { source: { file, fileSha256: hash, ...span }, capture, within };
  };
}
