import {
  readBindingFrames,
  createBindingDiagnosticCollection,
} from "./bindings.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Toolchain } from "./compiler.js";
import { runEngine } from "./engine.js";
import { privateFile } from "./storage.js";
import { sha256 } from "./source.js";
import { resolveApiSources } from "./resolution-source.js";
import type {
  FunctionSource,
  MapDefinition,
  PythonCoverage,
  PythonResolution,
} from "./types.js";

export const pythonDeclarationRule = "semantic-python-declaration";
export const pythonResolutionLimitations = [
  "Python facts identify standard-library APIs at file/line precision for Python 3.14 and the configured platform. Multiple uses of an API/form on one line are deduplicated; these are not call counts or exact expression spans.",
  "Catalog labels describe possible API roles, not a detected security operation. ref/value/write rows must not be treated as calls. Resolution facts are not POIs, project call edges, dataflow or runtime reachability.",
  "Function candidates are structural line containment only, including enclosing declarations; decorators, defaults, annotations and nested closures can execute in another context. A candidate does not establish execution in that function.",
  "The pinned oracle does not expose every mypy diagnostic. Zero gap rows does not establish type correctness or complete API resolution.",
  "Only captured Python files and in-scope local stubs are available. Third-party dependencies and project mypy configuration/plugins are not loaded, target code is not executed, and unresolved/unchecked sites remain coverage gaps.",
];

export async function pythonOracle(
  options: {
    config: Toolchain;
    maps: MapDefinition[];
    files: string[];
    root: string;
    sourceRoot: string;
    environment: NodeJS.ProcessEnv;
    signal?: AbortSignal;
  },
  execute: typeof runEngine = runEngine,
) {
  const runtime = options.config.python;
  const files = options.files.filter((file) => file.endsWith(".py"));
  if (
    !runtime ||
    !files.length ||
    !options.maps.some((map) => map.language === "python")
  )
    return undefined;
  const directory = join(options.config.sourceDirectory, "tools/oracle/python");
  for (const name of [
    "oracle",
    "resolve",
    ...(options.config.bindingProtocolVersion === 1
      ? ["bindings" as const]
      : []),
  ] as const)
    if (
      sha256(await readFile(join(directory, `${name}.py`))) !==
      runtime.sourceSha256[name]
    )
      throw new Error(
        `Python oracle ${name}.py digest differs from its pinned toolchain.`,
      );
  const list = join(options.root, "python-files.txt");
  await privateFile(list, files.join("\n") + "\n");
  const environment = Object.fromEntries(
    [
      "PATH",
      "HOME",
      "USERPROFILE",
      "SystemRoot",
      "WINDIR",
      "TMP",
      "TEMP",
      "TMPDIR",
      "LANG",
      "LC_ALL",
    ].flatMap((key) =>
      options.environment[key] === undefined
        ? []
        : [[key, options.environment[key]!]],
    ),
  );
  // Isolated Python omits the script directory; explicitly add only the trusted
  // pinned oracle directory, never the source snapshot or inherited PYTHONPATH.
  const result = await execute(
    runtime.executable,
    [
      "-I",
      "-B",
      "-c",
      'import runpy, sys; directory = sys.argv.pop(1); sys.path.insert(0, directory); runpy.run_path(directory + "/oracle.py", run_name="__main__")',
      directory,
      "--root",
      options.sourceRoot,
      "--files",
      list,
      "--platform",
      runtime.platform,
      ...(options.config.bindingProtocolVersion === 1
        ? ["--bindings", join(options.root, "python-bindings.json")]
        : []),
    ],
    options.root,
    environment,
    options.signal,
  );
  await privateFile(join(options.root, "python-oracle.tsv"), result.stdout);
  const coverage: PythonCoverage = {
    platform: runtime.platform,
    checkedFiles: [],
    resolvedApiUses: 0,
    counts: {},
    resolutionDiagnostics: [],
    diagnostics: result.stderr,
    limitations: [...pythonResolutionLimitations],
  };
  const rows: {
    api: string;
    form: PythonResolution["form"];
    file: string;
    line: number;
  }[] = [];
  if (result.code !== 0) {
    coverage.limitations.push(
      `Python oracle failed (exit ${result.code}); no partial resolution facts are used. Inspect diagnostics.`,
    );
  } else {
    const selected = new Set(files);
    for (const row of result.stdout.split("\n").filter(Boolean)) {
      const [api, form, file, lineText] = row.split("\t");
      const line = Number(lineText);
      if (!selected.has(file) || !Number.isInteger(line) || line < 1)
        throw new Error(
          `Python oracle returned a row outside selected source: ${row}`,
        );
      if (api === "#file") coverage.checkedFiles.push(file);
      else if (api === "#count") {
        coverage.counts[form] = (coverage.counts[form] ?? 0) + 1;
        coverage.resolutionDiagnostics.push(row);
      } else if (["call", "write", "ref", "value"].includes(form))
        rows.push({ api, form: form as PythonResolution["form"], file, line });
      else throw new Error(`Unknown Python oracle row: ${row}`);
    }
    coverage.checkedFiles = [...new Set(coverage.checkedFiles)].sort();
    coverage.resolvedApiUses = rows.length;
  }
  const declaration = join(options.root, "python-declarations.yaml");
  await privateFile(
    declaration,
    JSON.stringify({
      rules: [
        {
          id: pythonDeclarationRule,
          languages: ["python"],
          severity: "INFO",
          message: "Captured Python declaration",
          pattern: "def $F(...):\n  ...",
        },
      ],
    }),
  );
  const compilerDiagnosticEvidence = createBindingDiagnosticCollection();
  return {
    rows,
    coverage,
    configs: ["--config", declaration],
    bindingFrames:
      result.code === 0 && options.config.bindingProtocolVersion === 1
        ? await readBindingFrames(
            join(options.root, "python-bindings.json"),
            "python",
            coverage.limitations,
            compilerDiagnosticEvidence,
          )
        : undefined,
    bindingDiagnostics: compilerDiagnosticEvidence.available
      ? compilerDiagnosticEvidence.records
      : undefined,
  };
}

export function resolvePythonApis(
  rows: NonNullable<Awaited<ReturnType<typeof pythonOracle>>>["rows"],
  maps: MapDefinition[],
  contents: Map<string, Buffer>,
  bodies: FunctionSource[],
): PythonResolution[] {
  return resolveApiSources(rows, maps, contents, bodies, "python");
}
