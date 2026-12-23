import type { BindingFrame } from "./bindings.js";
import {
  readBindingFrames,
  createBindingDiagnosticCollection,
} from "./bindings.js";
import { readFile } from "node:fs/promises";
import { delimiter, dirname, join, relative, resolve } from "node:path";
import { parse } from "yaml";
import { isWithin } from "../trusted-executable.js";
import { runEngine } from "./engine.js";
import { privateDirectory, privateFile } from "./storage.js";
import { isTestSource, sha256, slash } from "./source.js";
import type { Toolchain } from "./compiler.js";
import type { EngineMatch } from "./normalize.js";
import type {
  ApiResolution,
  FunctionSource,
  GoCall,
  GoCoverage,
  Label,
  MapDefinition,
} from "./types.js";

export const goDeclarationRule = "semantic-go-declaration";
export const goResolutionLimitations = [
  "Go API forms call/ref/write describe resolved uses, including named type conversions classified as call. The lit/key forms record named-type composite literals or allocations and written identifier keys; decl records a declaration with a recognized parameter signature. These line-level identities are not exact expression spans, project call edges, runtime reachability or dataflow.",
  "Catalog labels are possible roles, not detected security operations. A ref is not a call. Function candidates mean structural line containment; nested closures and declaration initializers require source review.",
  "Go oracle facts cover the captured modules, available offline dependencies and selected GOOS/GOARCH only; _test.go files are not checked by this oracle.",
  "The pinned oracle can classify undotted module paths as standard-library packages and omit their local edges.",
  "Static edges are declaration references, not call-site spans or runtime reachability. Calls inside nested closures can be attributed to their enclosing named function. Interface dispatch, function values and unsupported generic-call forms are not resolved.",
];

export async function goOracle(
  options: {
    config: Toolchain;
    maps: MapDefinition[];
    files: string[];
    compilerInputs: { path: string; sha256: string }[];
    root: string;
    sourceRoot: string;
    environment: NodeJS.ProcessEnv;
    signal?: AbortSignal;
  },
  execute: typeof runEngine = runEngine,
) {
  const compilerDiagnosticEvidence = createBindingDiagnosticCollection();
  const bindingFrames: BindingFrame[] | undefined =
    options.config.bindingProtocolVersion === 1 ? [] : undefined;
  const { config, root, sourceRoot, signal } = options,
    tool = config.go;
  const maps = options.maps.filter((map) => map.language === "go");
  if (
    !tool ||
    !maps.length ||
    !options.files.some((file) => file.endsWith(".go"))
  )
    return undefined;
  if (sha256(await readFile(tool.oracleExecutable)) !== tool.oracleSha256)
    throw new Error(
      "Go oracle executable does not match the operator-owned toolchain digest.",
    );
  const cache = join(root, "go-cache"),
    modules = tool.moduleCache ?? join(root, "go-modules"),
    temporary = join(root, "go-tmp");
  for (const directory of [cache, modules, temporary])
    await privateDirectory(directory);
  const env: NodeJS.ProcessEnv = Object.fromEntries(
    [
      "PATH",
      "HOME",
      "USERPROFILE",
      "SystemRoot",
      "WINDIR",
      "TMP",
      "TEMP",
      "LANG",
      "LC_ALL",
      "GOOS",
      "GOARCH",
    ].flatMap((key) =>
      options.environment[key] === undefined
        ? []
        : [[key, options.environment[key]!]],
    ),
  );
  env.PATH = [dirname(tool.goExecutable), env.PATH]
    .filter(Boolean)
    .join(delimiter);
  Object.assign(env, {
    GOENV: "off",
    GOWORK: "off",
    GOTOOLCHAIN: "local",
    CGO_ENABLED: "0",
    GOPROXY: "off",
    GOSUMDB: "off",
    GONOPROXY: "",
    GONOSUMDB: "",
    GOPRIVATE: "",
    GOVCS: "*:off",
    GOTELEMETRY: "off",
    GOFLAGS: "-mod=readonly",
    GOCACHE: cache,
    GOMODCACHE: modules,
    GOTMPDIR: temporary,
  });
  const packages = new Set<string>();
  for (const map of maps)
    for (const rule of map.rules)
      for (const row of parse(rule.yaml).rules ?? [])
        if (
          typeof row.metadata?.pkg === "string" &&
          row.metadata.pkg.split("/")[0].includes(".")
        )
          packages.add(row.metadata.pkg);
  env.ORACLE_EXT = [...packages].sort().join(",");
  const version = await execute(
    tool.goExecutable,
    ["env", "GOVERSION"],
    sourceRoot,
    env,
    signal,
  );
  if (version.code !== 0 || version.stdout.trim() !== tool.goVersion)
    throw new Error(
      `Go ${tool.goVersion} is required; found ${version.stdout.trim()}: ${version.stderr}`,
    );
  const coverage: GoCoverage = {
    analyzedModules: 0,
    checkedFiles: [],
    staticReferences: 0,
    apiUses: 0,
    diagnostics: "",
    limitations: [...goResolutionLimitations],
  };
  const apiRows: Pick<ApiResolution, "api" | "form" | "file" | "line">[] = [];
  const rows: string[] = [],
    calls: GoCall[] = [],
    allowedFiles = new Set(options.files);
  const moduleFiles = options.compilerInputs.filter((file) =>
    /(?:^|\/)go\.mod$/u.test(file.path),
  );
  if (!moduleFiles.length)
    coverage.limitations.push(
      "No go.mod was captured within the assigned source scope; Go compiler analysis was not run.",
    );
  function local(prefix: string, file: string) {
    const path = resolve(sourceRoot, prefix, file);
    if (!isWithin(sourceRoot, path))
      throw new Error("Go oracle returned a path outside the captured source.");
    return slash(relative(sourceRoot, path));
  }
  for (const [moduleIndex, moduleFile] of moduleFiles.entries()) {
    const prefix = dirname(moduleFile.path),
      cwd = join(sourceRoot, prefix);
    const manifest = await execute(
      tool.goExecutable,
      ["mod", "edit", "-json"],
      cwd,
      env,
      signal,
    );
    coverage.diagnostics += manifest.stderr;
    if (manifest.code !== 0) {
      coverage.limitations.push(
        `Go module ${moduleFile.path} could not be parsed; compiler facts are unavailable for it.`,
      );
      continue;
    }
    const replacements = JSON.parse(manifest.stdout).Replace ?? [];
    if (
      replacements.some(
        (item: { New: { Path: string; Version?: string } }) =>
          !item.New.Version &&
          !isWithin(sourceRoot, resolve(cwd, item.New.Path)),
      )
    ) {
      coverage.limitations.push(
        `Go module ${moduleFile.path} references a local replacement outside the captured source; its oracle was not run.`,
      );
      continue;
    }
    const listing = await execute(
      tool.goExecutable,
      [
        "list",
        "-e",
        "-f",
        "{{if .Error}}{{.ImportPath}}: {{.Error.Err}}{{end}}{{range .DepsErrors}}{{.ImportStack}}: {{.Err}}{{end}}",
        "./...",
      ],
      cwd,
      env,
      signal,
    );
    coverage.diagnostics += listing.stdout + listing.stderr;
    const bindingFile = join(root, `go-bindings-${moduleIndex}.json`);
    const result = await execute(
      tool.oracleExecutable,
      [
        ...(options.config.bindingProtocolVersion === 1
          ? ["--bindings", bindingFile]
          : []),
        "./...",
      ],
      cwd,
      env,
      signal,
    );
    coverage.diagnostics += result.stderr;
    await privateFile(
      join(root, `go-oracle-${moduleIndex}.tsv`),
      result.stdout,
    );
    if (result.code !== 0) {
      coverage.diagnostics += result.stdout;
      coverage.limitations.push(
        `Go oracle failed for ${moduleFile.path} (exit ${result.code}); compiler facts are unavailable for it.`,
      );
      continue;
    }
    coverage.analyzedModules++;
    if (bindingFrames) {
      const moduleDiagnosticEvidence = createBindingDiagnosticCollection();
      const frames = await readBindingFrames(
        bindingFile,
        "go",
        coverage.limitations,
        moduleDiagnosticEvidence,
      );
      const remap = (span: BindingFrame["call"]) => ({
        ...span,
        file: local(prefix, span.file),
      });
      if (moduleDiagnosticEvidence.available) {
        compilerDiagnosticEvidence.available = true;
        compilerDiagnosticEvidence.records.push(
          ...moduleDiagnosticEvidence.records.map((record) => ({
            ...record,
            file: record.file === null ? null : local(prefix, record.file),
          })),
        );
      }
      for (const frame of frames) {
        const call = remap(frame.call);
        if (!allowedFiles.has(call.file)) continue;
        bindingFrames.push({
          ...frame,
          call,
          ...(frame.receiverSource
            ? { receiverSource: remap(frame.receiverSource) }
            : {}),
          ...(frame.diagnosticContext
            ? {
                diagnosticContext: {
                  ...frame.diagnosticContext,
                  records: frame.diagnosticContext.records.map((record) => ({
                    ...record,
                    file:
                      record.file === null ? null : local(prefix, record.file),
                  })),
                },
              }
            : {}),
          arguments: frame.arguments.map((arg) => ({
            ...arg,
            source: remap(arg.source),
          })),
          target: frame.target
            ? {
                ...frame.target,
                source: remap(frame.target.source),
                parameters: frame.target.parameters.map((param) => ({
                  ...param,
                  source: remap(param.source),
                })),
              }
            : null,
        });
      }
    }
    for (const line of result.stdout.split("\n").filter(Boolean)) {
      const columns = line.split("\t");
      if (columns[0] === "#call") {
        const address = /^(.*):(\d+)$/u.exec(columns[1]);
        if (!address)
          throw new Error("Go oracle returned an invalid declaration address.");
        const callee = {
            file: local(prefix, address[1]),
            line: Number(address[2]),
          },
          caller = {
            file: local(prefix, columns[2]),
            line: Number(columns[3]),
          };
        if (!allowedFiles.has(caller.file) || !allowedFiles.has(callee.file))
          continue;
        calls.push({ caller, callee });
        columns[1] = `${callee.file}:${callee.line}`;
        columns[2] = caller.file;
      } else if (columns[0] === "#fact") {
        columns[2] = local(prefix, columns[2]) || ".";
      } else {
        columns[2] = local(prefix, columns[2]);
        if (!allowedFiles.has(columns[2]))
          throw new Error(
            "Go oracle checked a file outside the captured source selection.",
          );
        if (columns[0] === "#file") coverage.checkedFiles.push(columns[2]);
        else {
          const line = Number(columns[3]);
          if (
            !["call", "ref", "write", "lit", "key", "decl"].includes(
              columns[1],
            ) ||
            !Number.isInteger(line) ||
            line < 1
          )
            throw new Error("Go oracle returned an invalid API use.");
          apiRows.push({
            api: columns[0],
            form: columns[1] as ApiResolution["form"],
            file: columns[2],
            line,
          });
          coverage.apiUses++;
        }
      }
      rows.push(columns.join("\t"));
    }
  }
  coverage.checkedFiles = [...new Set(coverage.checkedFiles)].sort();
  coverage.staticReferences = calls.length;
  const tsv = join(root, "go-oracle.tsv");
  await privateFile(tsv, rows.join("\n") + "\n");
  const configs: string[] = [],
    labels = new Map<
      string,
      Label & { map: string; origin: "compiler-overlay" }
    >();
  if (coverage.analyzedModules) {
    const overlay = await execute(
      config.pythonExecutable,
      [
        join(config.sourceDirectory, "build/overlay.py"),
        "--root",
        sourceRoot,
        tsv,
        ...maps.map((map) =>
          join(config.sourceDirectory, "maps", map.id + ".yaml"),
        ),
      ],
      config.sourceDirectory,
      { ...env, PYTHONDONTWRITEBYTECODE: "1" },
      signal,
    );
    coverage.diagnostics += overlay.stderr;
    if (!(overlay.code === 1 && overlay.stderr.includes("no overlay rules"))) {
      if (overlay.code !== 0)
        throw new Error(
          `Go overlay generation failed (exit ${overlay.code}): ${overlay.stderr}`,
        );
      const file = join(root, "go-overlay.yaml");
      await privateFile(file, overlay.stdout);
      configs.push("--config", file);
      for (const rule of parse(overlay.stdout).rules) {
        const metadata = rule.metadata,
          map = maps.find(
            (map) =>
              metadata.map === map.id ||
              metadata.map.endsWith(`/maps/${map.id}.yaml`) ||
              metadata.map === `maps/${map.id}.yaml`,
          );
        if (!map) throw new Error("Go overlay returned an unknown map.");
        labels.set(rule.id, {
          role: metadata.role,
          facet: metadata.facet,
          api: metadata.api,
          map: map.id,
          origin: "compiler-overlay",
        });
      }
    }
    const declarations = join(root, "go-declarations.yaml");
    await privateFile(
      declarations,
      JSON.stringify({
        rules: [
          {
            id: goDeclarationRule,
            languages: ["go"],
            message: "Captured Go function declaration",
            severity: "INFO",
            pattern: "func $F(...) { ... }",
          },
        ],
      }),
    );
    configs.push("--config", declarations);
  }
  return {
    configs,
    labels,
    calls,
    coverage,
    apiRows,
    bindingFrames: coverage.analyzedModules ? bindingFrames : undefined,
    bindingDiagnostics: compilerDiagnosticEvidence.available
      ? compilerDiagnosticEvidence.records
      : undefined,
  };
}

export function resolveGoCalls(
  calls: GoCall[],
  declarations: EngineMatch[],
  sources: FunctionSource[],
  sourceRoot: string,
): GoCall[] {
  const records = declarations.flatMap((declaration) => {
    const file = slash(
      relative(sourceRoot, resolve(sourceRoot, declaration.path)),
    );
    const source = sources.find(
      (source) =>
        source.file === file &&
        source.startLine === declaration.start.line &&
        source.startColumn === declaration.start.col,
    );
    const name = declaration.extra.metavars?.$F as
      { start?: { line: number } } | undefined;
    return source
      ? [{ source, nameLine: name?.start?.line ?? source.startLine }]
      : [];
  });
  return calls.map((call) => {
    const endpoint = (site: GoCall["caller"], callee: boolean) => {
      const found = records.filter(
        (record) =>
          record.source.file === site.file &&
          (callee ? record.nameLine : record.source.startLine) === site.line,
      );
      if (found.length !== 1) return site;
      const source = found[0].source;
      return {
        ...site,
        reference: {
          file: source.file,
          function: source.function,
          functionLine: source.startLine,
          functionColumn: source.startColumn,
          test: isTestSource(source.file),
        },
      };
    };
    const caller = endpoint(call.caller, false),
      callee = endpoint(call.callee, true);
    return {
      caller,
      callee,
      ...(!caller.reference || !callee.reference
        ? {
            unresolved:
              "The oracle declaration address has no unique captured function; same-line or missing declarations require source review.",
          }
        : {}),
    };
  });
}
