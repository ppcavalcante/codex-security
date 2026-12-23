import { createHash } from "node:crypto";
const hash = (value) => createHash("sha256").update(value).digest("hex");

/** Admit source coordinates; symbol correctness comes from the named backend. */
export function admitBindingFrame(frame, sources, provenance = {}) {
  const capture = (span) => {
    const text = sources[span?.file];
    if (typeof text !== "string")
      throw new Error("Binding source is outside the captured file set");
    const bytes = Buffer.from(text);
    if (
      !Number.isInteger(span.start) ||
      !Number.isInteger(span.end) ||
      span.start < 0 ||
      span.end <= span.start ||
      span.end > bytes.length
    )
      throw new Error("Invalid binding byte span");
    return {
      ...span,
      fileSha256: hash(bytes),
      code: bytes.subarray(span.start, span.end).toString(),
    };
  };
  const call = capture(frame.call);
  const arguments_ = frame.arguments.map((arg) => ({
    ...arg,
    source: capture(arg.source),
  }));
  const target = frame.target
    ? {
        ...frame.target,
        source: capture(frame.target.source),
        parameters: frame.target.parameters.map((param) => ({
          ...param,
          source: capture(param.source),
        })),
      }
    : null;
  const inside = (inner, outer) =>
    inner.file === outer.file &&
    inner.start >= outer.start &&
    inner.end <= outer.end;
  if (arguments_.some((arg) => !inside(arg.source, call)))
    throw new Error("Argument source is outside its exact call");
  if (target?.parameters.some((param) => !inside(param.source, target.source)))
    throw new Error("Parameter source is outside its exact declaration");
  const gaps = [...(frame.gaps ?? [])];
  if (!target) gaps.push("callee-declaration-unresolved");
  if (frame.dispatch !== "static-declaration" || frame.receiver !== "none")
    gaps.push("receiver-or-dispatch-unmodeled");
  if (target?.parameters.some((p) => p.kind !== "positional"))
    gaps.push("non-positional-parameters-unmodeled");
  if (arguments_.some((a) => a.kind !== "positional"))
    gaps.push("named-or-expanded-arguments-unmodeled");
  if (target && arguments_.length !== target.parameters.length)
    gaps.push("argument-parameter-count-not-exact");
  const complete = target !== null && gaps.length === 0;
  const bindings = !complete
    ? []
    : arguments_.map((arg, index) => ({
        argumentIndex: index,
        parameterIndex: index,
        argument: arg.source,
        parameter: target.parameters[index].source,
        parameterName: target.parameters[index].name,
      }));
  const snapshot = hash(
    JSON.stringify(
      Object.entries(sources)
        .sort()
        .map(([file, text]) => [file, hash(text)]),
    ),
  );
  return {
    schemaVersion: 1,
    language: frame.language,
    backend: frame.backend,
    provenance,
    snapshot,
    dispatch: frame.dispatch,
    receiver: frame.receiver,
    call,
    arguments: arguments_,
    target,
    status: complete ? "bound" : target ? "partial" : "unresolved",
    bindings,
    gaps: [...new Set(gaps)],
    id: hash(
      JSON.stringify([
        frame.language,
        snapshot,
        call.fileSha256,
        call.file,
        call.start,
        call.end,
      ]),
    ),
    limitations: [
      "Static declaration and argument/formal associations do not prove execution, runtime function identity, value propagation or effective controls.",
      "The prototype supports exact positional frames only. Named/default/variadic and receiver dispatch remain explicit gaps.",
    ],
  };
}

/** A worker can retain its call source without receiving an off-scope callee. */
export function scopeBindingFrames(records, files) {
  const allowed = new Set(files);
  return records
    .filter((row) => allowed.has(row.call.file))
    .map((row) => {
      if (!row.target || allowed.has(row.target.source.file)) return row;
      return {
        ...row,
        target: null,
        status: "unresolved",
        receiver: "unresolved",
        dispatch: "unresolved",
        bindings: [],
        gaps: ["callee-declaration-outside-scope"],
      };
    });
}
