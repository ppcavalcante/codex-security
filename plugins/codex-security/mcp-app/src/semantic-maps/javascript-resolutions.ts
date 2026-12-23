import type {
  ApiResolution,
  FunctionSource,
  JavascriptResolution,
  MapDefinition,
} from "./types.js";
import { resolveApiSources } from "./resolution-source.js";
export const javascriptResolutionLimitations = [
  "JS/TS API forms call/new/read/write/event retain the pinned Node/Express oracle's classifications. A read of a function value is not a call, and an event classification does not establish handler execution.",
  "Rows have API/form/file/line precision, not exact expressions or call counts. Express shape tags follow the oracle's priority when multiple uses share a row. Literal argument indexes are syntax markers shared by every call/new of that API on the line, not safe-input verdicts.",
  "Dependency-receiver markers describe typing provenance, not loaded target code. Catalog labels are possible API roles, not detected security operations. Function candidates mean structural line containment and can include outer declarations.",
  "Some uses, including function-value references, can be omitted by this pinned oracle without a gap row. Zero reported gaps does not establish complete resolution.",
  "Project configuration/plugins and target dependencies are not loaded. Semantic-error files can retain facts; unknown imports and other diagnostics remain gaps. These identities do not establish project call edges, execution, dataflow or enforced controls.",
];
type Row = Pick<ApiResolution, "api" | "form" | "file" | "line"> & {
  oracleShape?: string;
};
const key = (api: string, file: string, line: number) =>
  JSON.stringify([api, file, line]);
export function readJavascriptResolutions(text: string, files: string[]) {
  const selected = new Set(files),
    checkedFiles = new Set<string>(),
    rows: Row[] = [],
    literalArguments = new Map<string, number[]>(),
    dependencyReceivers = new Set<string>();
  for (const row of text.split("\n").filter(Boolean)) {
    const [api, form, file, position, extra] = row.split("\t");
    // These rows include pinned typing files and non-source origins. They stay in
    // the existing diagnostic channel, rather than becoming source API facts.
    if (["#node", "#typings", "#count", "#unresolved", "#fact"].includes(api))
      continue;
    const line = Number(position);
    if (!selected.has(file) || !Number.isInteger(line) || line < 1)
      throw new Error(
        `JavaScript oracle returned a site outside selected source: ${row}`,
      );
    if (api === "#file") checkedFiles.add(file);
    else if (api === "#framework")
      dependencyReceivers.add(key(form, file, line));
    else if (api === "#literal") {
      const indexes = (extra ?? "").split(",").map(Number);
      if (
        !extra ||
        indexes.some((index) => !Number.isInteger(index) || index < 0)
      )
        throw new Error(`Invalid JavaScript literal-argument row: ${row}`);
      literalArguments.set(key(form, file, line), indexes);
    } else if (
      !api.startsWith("#") &&
      ["call", "new", "read", "write", "event"].includes(form)
    ) {
      if (extra && !extra.startsWith("shape="))
        throw new Error(`Unknown JavaScript API row suffix: ${row}`);
      rows.push({
        api,
        form: form as Row["form"],
        file,
        line,
        ...(extra ? { oracleShape: extra.slice("shape=".length) } : {}),
      });
    } else throw new Error(`Unknown JavaScript oracle row: ${row}`);
  }
  return {
    rows,
    checkedFiles: [...checkedFiles].sort(),
    literalArguments,
    dependencyReceivers,
  };
}
export function resolveJavascriptApis(
  facts: ReturnType<typeof readJavascriptResolutions>,
  maps: MapDefinition[],
  contents: Map<string, Buffer>,
  bodies: FunctionSource[],
): JavascriptResolution[] {
  return resolveApiSources(
    facts.rows,
    maps,
    contents,
    bodies,
    "javascript",
  ).map((row, index) => ({
    ...row,
    language: "javascript",
    ...(facts.rows[index].oracleShape
      ? { oracleShape: facts.rows[index].oracleShape }
      : {}),
    literalArgumentIndexes:
      row.form === "call" || row.form === "new"
        ? (facts.literalArguments.get(key(row.api, row.file, row.line)) ?? [])
        : [],
    dependencyReceiver: facts.dependencyReceivers.has(
      key(row.api, row.file, row.line),
    ),
  }));
}
