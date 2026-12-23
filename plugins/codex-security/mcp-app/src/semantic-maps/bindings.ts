import { readFile } from "node:fs/promises";
import { isTestSource, sha256 } from "./source.js";
import type {
  CapturedSource,
  FunctionReference,
  FunctionSource,
} from "./types.js";

export interface BindingSpan {
  file: string;
  start: number;
  end: number;
}
export interface BindingDiagnostic {
  file: string | null;
  line?: number | null;
  column?: number | null;
  kind: string | null;
  message: string;
  position?: string;
}
export function createBindingDiagnosticCollection() {
  return { available: false, records: [] as BindingDiagnostic[] };
}
interface BindingDiagnosticContext {
  projectDiagnosticCount: number;
  records: BindingDiagnostic[];
}
export interface BindingFrame {
  language: string;
  backend: string;
  dispatch: string;
  receiver: string;
  receiverSource?: BindingSpan | null;
  diagnosticContext?: BindingDiagnosticContext;
  call: BindingSpan;
  arguments: { kind: string; name?: string | null; source: BindingSpan }[];
  target: null | {
    name: string;
    source: BindingSpan;
    parameters: { name: string; kind: string; source: BindingSpan }[];
  };
  gaps: string[];
}
export interface BindingSource extends CapturedSource {
  start: number;
  end: number;
}
export interface StaticBinding {
  schemaVersion: 1;
  id: string;
  language: string;
  backend: string;
  provenance: {
    sourceCommit: string;
    toolchainDigest: string;
    snapshot: string;
  };
  dispatch: string;
  receiver: string;
  receiverSource?: BindingSource | null;
  diagnosticContext?: BindingDiagnosticContext;
  call: BindingSource;
  arguments: { kind: string; name?: string | null; source: BindingSource }[];
  target: null | {
    name: string;
    source: BindingSource;
    parameters: { name: string; kind: string; source: BindingSource }[];
  };
  status: "bound" | "partial" | "unresolved";
  bindings: {
    argumentIndex: number;
    parameterIndex: number;
    parameterName: string;
    argument: BindingSource;
    parameter: BindingSource;
  }[];
  gaps: string[];
  functionCandidates: FunctionReference[];
}
export const bindingLimitations = [
  "Compiler bindings associate exact call syntax with a static project declaration. They do not prove execution, runtime function identity, value propagation or effective controls.",
  "Complete associations currently require exact positional arguments/formals with no modeled receiver. Named, default, optional, variadic, expanded and receiver forms remain explicit gaps. Missing frames do not establish absence of calls.",
  "Function candidates are source containment only. Binding evidence remains separate from API rows and syntax sites; a shared line or name is not an expression join.",
  "Method declaration candidates and written receiver/qualifier expressions support source review, not runtime dispatch or alias identity. They remain partial with no complete positional associations. Diagnostic context retains the project diagnostic count and available records for the call/target files; no local records does not clear a project-wide diagnostic gap.",
];

export async function readBindingFrames(
  file: string,
  language: string,
  diagnostics?: string[],
  compilerDiagnostics?: ReturnType<typeof createBindingDiagnosticCollection>,
): Promise<BindingFrame[]> {
  const doc = JSON.parse(await readFile(file, "utf8"));
  if (
    doc.schemaVersion !== 1 ||
    doc.language !== language ||
    !Array.isArray(doc.frames)
  )
    throw new Error(
      "Compiler binding sidecar has an incompatible schema or language.",
    );
  if (doc.frames.some((frame: BindingFrame) => frame.language !== language))
    throw new Error(
      "Compiler binding frame language differs from its sidecar.",
    );
  diagnostics?.push(
    ...(doc.diagnostics ?? []).map(
      (text: string) => `Binding evidence: ${text}`,
    ),
  );
  if (compilerDiagnostics && doc.compilerDiagnostics !== undefined) {
    compilerDiagnostics.available = true;
    compilerDiagnostics.records.push(...doc.compilerDiagnostics);
  }
  return doc.frames.map((frame: BindingFrame) => ({
    ...frame,
    ...(doc.compilerDiagnostics !== undefined
      ? {
          diagnosticContext: {
            projectDiagnosticCount: doc.compilerDiagnostics.length,
            records: doc.compilerDiagnostics.filter(
              (record: BindingDiagnostic) =>
                record.file !== null &&
                (record.file === frame.call.file ||
                  record.file === frame.target?.source.file),
            ),
          },
        }
      : {}),
  }));
}

function bindingSourceCapture(contents: Map<string, Buffer>) {
  const captured = new Map<
    string,
    { bytes: Buffer; hash: string; starts: number[] }
  >();
  const capture = (span: BindingSpan): BindingSource => {
    let file = captured.get(span.file);
    if (!file) {
      const bytes = contents.get(span.file);
      if (!bytes)
        throw new Error("Binding source is outside the captured file set.");
      const starts = [0];
      for (let i = 0; i < bytes.length; i++)
        if (bytes[i] === 10) starts.push(i + 1);
      file = { bytes, starts, hash: sha256(bytes) };
      captured.set(span.file, file);
    }
    if (
      !Number.isInteger(span.start) ||
      !Number.isInteger(span.end) ||
      span.start < 0 ||
      span.end <= span.start ||
      span.end > file.bytes.length
    )
      throw new Error("Invalid compiler binding byte span.");
    const position = (offset: number) => {
      let lo = 0,
        hi = file!.starts.length;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (file!.starts[mid] <= offset) lo = mid;
        else hi = mid;
      }
      return { line: lo + 1, column: offset - file!.starts[lo] + 1 };
    };
    const start = position(span.start),
      end = position(span.end);
    return {
      ...span,
      startLine: start.line,
      startColumn: start.column,
      endLine: end.line,
      endColumn: end.column,
      fileSha256: file.hash,
      code: file.bytes.subarray(span.start, span.end).toString(),
    };
  };
  return capture;
}

/** Retain compiler-selected declaration bodies even when no pattern/API lead captures them. */
export function captureBindingFunctions(
  frames: BindingFrame[],
  contents: Map<string, Buffer>,
  bodies: FunctionSource[],
): FunctionSource[] {
  const capture = bindingSourceCapture(contents);
  const key = (body: FunctionSource) =>
    JSON.stringify([
      body.file,
      body.fileSha256,
      body.startLine,
      body.startColumn,
      body.endLine,
      body.endColumn,
    ]);
  const seen = new Set(bodies.map(key));
  const declarations = new Set<string>();
  const result = [...bodies];
  for (const frame of frames) {
    if (!frame.target || !contents.has(frame.target.source.file)) continue;
    const id = JSON.stringify(frame.target.source);
    if (declarations.has(id)) continue;
    declarations.add(id);
    const {
      start: _start,
      end: _end,
      ...source
    } = capture(frame.target.source);
    const body = { ...source, function: frame.target.name };
    const identity = key(body);
    if (seen.has(identity)) continue;
    seen.add(identity);
    result.push(body);
  }
  return result;
}

export function resolveBindings(
  frames: BindingFrame[],
  contents: Map<string, Buffer>,
  bodies: FunctionSource[],
  provenance: StaticBinding["provenance"],
): StaticBinding[] {
  const capture = bindingSourceCapture(contents);
  const inside = (inner: BindingSource, outer: BindingSource) =>
    inner.file === outer.file &&
    inner.start >= outer.start &&
    inner.end <= outer.end;
  const records = frames.map((frame): StaticBinding => {
    const call = capture(frame.call);
    const receiverSource = frame.receiverSource
      ? capture(frame.receiverSource)
      : frame.receiverSource;
    if (receiverSource && !inside(receiverSource, call))
      throw new Error("Binding receiver is outside its exact call.");
    const args = frame.arguments.map((arg) => ({
      ...arg,
      source: capture(arg.source),
    }));
    const outside = frame.target && !contents.has(frame.target.source.file);
    const target =
      frame.target && !outside
        ? {
            ...frame.target,
            source: capture(frame.target.source),
            parameters: frame.target.parameters.map((param) => ({
              ...param,
              source: capture(param.source),
            })),
          }
        : null;
    if (args.some((arg) => !inside(arg.source, call)))
      throw new Error("Binding argument is outside its exact call.");
    if (
      target?.parameters.some((param) => !inside(param.source, target.source))
    )
      throw new Error("Binding parameter is outside its exact declaration.");
    const gaps = [...frame.gaps];
    if (outside) gaps.push("callee-declaration-outside-capture");
    if (!target) gaps.push("callee-declaration-unresolved");
    if (frame.dispatch !== "static-declaration" || frame.receiver !== "none")
      gaps.push("receiver-or-dispatch-unmodeled");
    if (target?.parameters.some((p) => p.kind !== "positional"))
      gaps.push("non-positional-parameters-unmodeled");
    if (args.some((a) => a.kind !== "positional"))
      gaps.push("named-or-expanded-arguments-unmodeled");
    if (target && args.length !== target.parameters.length)
      gaps.push("argument-parameter-count-not-exact");
    const complete = target !== null && gaps.length === 0;
    const refs = bodies
      .filter(
        (body) =>
          body.file === call.file &&
          (body.startLine < call.startLine ||
            (body.startLine === call.startLine &&
              body.startColumn <= call.startColumn)) &&
          (body.endLine > call.endLine ||
            (body.endLine === call.endLine &&
              body.endColumn >= call.endColumn)),
      )
      .map((body) => ({
        file: body.file,
        function: body.function,
        functionLine: body.startLine,
        functionColumn: body.startColumn,
        test: isTestSource(body.file),
      }));
    return {
      schemaVersion: 1,
      id: sha256(
        JSON.stringify([
          frame.language,
          provenance.snapshot,
          call.fileSha256,
          call.file,
          call.start,
          call.end,
        ]),
      ),
      language: frame.language,
      backend: frame.backend,
      provenance,
      dispatch: target ? frame.dispatch : "unresolved",
      receiver: target ? frame.receiver : "unresolved",
      ...(frame.receiverSource !== undefined ? { receiverSource } : {}),
      ...(frame.diagnosticContext
        ? {
            diagnosticContext: {
              ...frame.diagnosticContext,
              records: frame.diagnosticContext.records.filter(
                (record) =>
                  record.file === call.file ||
                  record.file === target?.source.file,
              ),
            },
          }
        : {}),
      call,
      arguments: args,
      target,
      status: complete ? "bound" : target ? "partial" : "unresolved",
      bindings: complete
        ? args.map((arg, i) => ({
            argumentIndex: i,
            parameterIndex: i,
            parameterName: target!.parameters[i].name,
            argument: arg.source,
            parameter: target!.parameters[i].source,
          }))
        : [],
      gaps: [...new Set(gaps)],
      functionCandidates: refs,
    };
  });
  return records.sort(
    (a, b) =>
      a.call.file.localeCompare(b.call.file) ||
      a.call.start - b.call.start ||
      a.call.end - b.call.end,
  );
}

export function scopeBindings(
  records: StaticBinding[],
  allowed: (file: string) => boolean,
): StaticBinding[] {
  return records
    .filter((row) => allowed(row.call.file))
    .map((row) => {
      const scoped =
        !row.target || allowed(row.target.source.file)
          ? row
          : {
              ...row,
              target: null,
              status: "unresolved" as const,
              dispatch: "unresolved",
              receiver: "unresolved",
              bindings: [],
              gaps: [...row.gaps, "callee-declaration-outside-scope"],
            };
      return scoped.diagnosticContext
        ? {
            ...scoped,
            diagnosticContext: {
              ...scoped.diagnosticContext,
              records: scoped.diagnosticContext.records.filter(
                (record) => record.file !== null && allowed(record.file),
              ),
            },
          }
        : scoped;
    });
}
