import {
  readBindingFrames,
  createBindingDiagnosticCollection,
} from "./bindings.js";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parse } from "yaml";
import type { Toolchain } from "./compiler.js";
import { runEngine } from "./engine.js";
import { privateDirectory, privateFile } from "./storage.js";
import { sha256 } from "./source.js";
import { resolveApiSources } from "./resolution-source.js";
import type {
  ApiResolution,
  FunctionSource,
  Label,
  MapDefinition,
  PhpCoverage,
  PhpResolution,
} from "./types.js";

export const phpDeclarationRule = "semantic-php-declaration";
export const phpSourceFiles = [
  "tools/limit.py",
  "tools/oracle/php/launch.py",
  "tools/oracle/php/bootstrap.php",
  "tools/oracle/php/phpstan.neon.tmpl",
  "tools/oracle/php/phar.lock",
  ...["Oracle", "SiteRule", "Syntax", "Tsv"].map(
    (name) => `tools/oracle/php/src/${name}.php`,
  ),
  ...["modules", "constructs", "streams", "removals", "paths"].map(
    (name) => `tools/oracle/php/${name}.tsv`,
  ),
  "coverage/php-api-surface.txt",
  "maps/php.yaml",
  "schema/roles.yaml",
  "build/overlay_php.py",
  "build/common.py",
  "build/generate.py",
  "build/lang/php.py",
];
export const phpResolutionLimitations = [
  "PHP facts resolve built-in API and syntax call/ref/write uses at file/line precision with the pinned PHPStan/stubs and configured PHP runtime. Repeated API/form uses on one line are deduplicated; these are not exact expression spans or call counts.",
  "Some first-class callable syntax, such as strlen(...), can be omitted by this pinned oracle without a gap row. Zero reported gaps does not establish complete resolution.",
  "Catalog labels describe possible API roles, not detected security operations. A reference is not a call. Function candidates mean structural containment, including outer declarations; closures, traits and dynamic dispatch require source review.",
  "Literal include-operand markers report syntax, not safe paths or trustworthy file contents. Receiver/class facts select file-scoped overlay rules, not project call edges, dataflow or runtime reachability.",
  "Only captured PHP source and pinned stubs are analyzed. Target Composer configuration, autoloaders, vendor code, plugins and application code are not loaded or executed. Missing supporting files and dynamic callees remain gaps.",
  "API coverage retains categorized gaps and selected extension stderr; a qualified optional binding sidecar also retains available PHPStan diagnostic messages. Files with internal/rule errors can retain facts; inspect coverage rather than assuming a clean type check. Its Unix launcher and runtime pins require separate qualification on other hosts.",
];
type Row = Pick<ApiResolution, "api" | "form" | "file" | "line">;

export async function phpOracle(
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
  const runtime = options.config.php,
    files = options.files.filter((file) => /\.(?:php|phtml)$/u.test(file));
  if (
    !runtime ||
    !files.length ||
    !options.maps.some((map) => map.language === "php")
  )
    return undefined;
  // The pinned launcher writes its run tree relative to itself. Copy its exact
  // inputs so concurrent inventories never share that mutable working directory.
  const tool = join(options.root, "php-tool");
  for (const path of [
    ...phpSourceFiles,
    ...(options.config.bindingProtocolVersion === 1
      ? ["tools/oracle/php/src/Bindings.php"]
      : []),
  ]) {
    const bytes = await readFile(join(options.config.sourceDirectory, path));
    if (sha256(bytes) !== runtime.sourceSha256[path])
      throw new Error(`PHP toolchain digest differs for ${path}.`);
    const destination = join(tool, path);
    await privateDirectory(dirname(destination));
    await privateFile(destination, bytes);
  }
  const lock = await readFile(join(tool, "tools/oracle/php/phar.lock"), "utf8");
  const pins = new Map(
    lock
      .split("\n")
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => {
        const index = line.indexOf(" ");
        return [line.slice(0, index), line.slice(index + 1)];
      }),
  );
  const list = join(options.root, "php-files.txt"),
    tsv = join(options.root, "php-oracle.tsv"),
    surface = join(tool, "coverage/php-api-surface.txt");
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
      "LANG",
      "LC_ALL",
    ].flatMap((key) =>
      options.environment[key] === undefined
        ? []
        : [[key, options.environment[key]!]],
    ),
  );
  const result = await execute(
    options.config.pythonExecutable,
    [
      "-I",
      "-B",
      join(tool, "tools/oracle/php/launch.py"),
      "oracle",
      "--php",
      runtime.executable,
      "--phar",
      runtime.phar,
      "--root",
      options.sourceRoot,
      "--files",
      list,
      "--surface",
      surface,
      "--out",
      tsv,
      ...(options.config.bindingProtocolVersion === 1
        ? ["--bindings", join(options.root, "php-bindings.json")]
        : []),
    ],
    options.root,
    environment,
    options.signal,
  );
  const coverage: PhpCoverage = {
    checkedFiles: [],
    resolvedApiUses: 0,
    receiverFacts: 0,
    classFacts: 0,
    literalIncludeOperands: 0,
    counts: {},
    resolutionDiagnostics: [],
    diagnostics: result.stderr,
    limitations: [...phpResolutionLimitations],
  };
  const rows: Row[] = [],
    literalIncludes = new Set<string>(),
    labels = new Map<
      string,
      Label & { map: string; origin: "compiler-overlay" }
    >(),
    configs: string[] = [];
  const identity = (api: string, file: string, line: number) =>
    JSON.stringify([api, file, line]);
  const selected = new Set(files);
  let overlayCompleted = false;
  if (result.code !== 0) {
    coverage.limitations.push(
      `PHP oracle failed (exit ${result.code}); no partial resolution or overlay facts are used. Inspect diagnostics.`,
    );
  } else {
    let bindings = 0;
    for (const text of (await readFile(tsv, "utf8"))
      .split("\n")
      .filter(Boolean)) {
      const [api, form, file, position, extra] = text.split("\t");
      if (api === "#phpstan") {
        if (
          ++bindings !== 1 ||
          form !== pins.get("phar-sha256") ||
          file !== pins.get("stubs-commit")
        )
          throw new Error(
            "PHP oracle binding differs from the pinned PHPStan/stubs.",
          );
        coverage.phpstanBinding = { pharSha256: form, stubsCommit: file };
        continue;
      }
      if (api === "#count" && file === "-" && position === "0") {
        coverage.counts[form] = (coverage.counts[form] ?? 0) + 1;
        coverage.resolutionDiagnostics.push(text);
        continue;
      }
      if (!selected.has(file))
        throw new Error(
          `PHP oracle returned a row outside selected source: ${text}`,
        );
      if (api === "#fact") {
        if (!["receiver", "class"].includes(form))
          throw new Error(`Unknown PHP type fact: ${text}`);
        if (form === "receiver") coverage.receiverFacts++;
        else coverage.classFacts++;
        continue;
      }
      const line = Number(position);
      if (!Number.isInteger(line) || line < 0)
        throw new Error(`Invalid PHP oracle position: ${text}`);
      if (api === "#file") coverage.checkedFiles.push(file);
      else if (api === "#count") {
        coverage.counts[form] = (coverage.counts[form] ?? 0) + 1;
        coverage.resolutionDiagnostics.push(text);
      } else if (api === "#literal") {
        if (line < 1 || extra !== "0")
          throw new Error(`Invalid PHP include marker: ${text}`);
        literalIncludes.add(identity(form, file, line));
      } else if (["call", "ref", "write"].includes(form) && line > 0)
        rows.push({ api, form: form as Row["form"], file, line });
      else throw new Error(`Unknown PHP oracle row: ${text}`);
    }
    if (bindings !== 1)
      throw new Error("PHP oracle output has no PHPStan binding.");
    coverage.checkedFiles = [...new Set(coverage.checkedFiles)].sort();
    coverage.resolvedApiUses = rows.length;
    coverage.literalIncludeOperands = literalIncludes.size;
    const overlay = await execute(
      options.config.pythonExecutable,
      [
        "-I",
        "-B",
        join(tool, "build/overlay_php.py"),
        "--root",
        options.sourceRoot,
        "--surface",
        surface,
        "--entries",
        join(tool, "maps/php.yaml"),
        tsv,
      ],
      options.root,
      environment,
      options.signal,
    );
    coverage.diagnostics += overlay.stderr;
    if (overlay.code === 0) {
      const path = join(options.root, "php-overlay.yaml");
      await privateFile(path, overlay.stdout);
      configs.push("--config", path);
      for (const rule of parse(overlay.stdout).rules)
        labels.set(rule.id, {
          role: rule.metadata.role,
          facet: rule.metadata.facet,
          api: rule.metadata.api,
          map: "php",
          origin: "compiler-overlay",
        });
      overlayCompleted = true;
    } else if (
      overlay.code === 1 &&
      overlay.stderr.includes("no overlay rules")
    )
      overlayCompleted = true;
    else
      coverage.limitations.push(
        `PHP overlay generation failed (exit ${overlay.code}); API facts and map patterns remain available. Inspect diagnostics.`,
      );
  }
  const declaration = join(options.root, "php-declarations.yaml");
  await privateFile(
    declaration,
    JSON.stringify({
      rules: [
        {
          id: phpDeclarationRule,
          languages: ["php"],
          severity: "INFO",
          message: "Captured PHP declaration",
          pattern: "function $F(...) { ... }",
        },
      ],
    }),
  );
  configs.push("--config", declaration);
  const compilerDiagnosticEvidence = createBindingDiagnosticCollection();
  return {
    rows,
    literalIncludes,
    labels,
    configs,
    coverage,
    overlayCompleted,
    succeeded: result.code === 0,
    bindingFrames:
      result.code === 0 && options.config.bindingProtocolVersion === 1
        ? await readBindingFrames(
            join(options.root, "php-bindings.json"),
            "php",
            coverage.limitations,
            compilerDiagnosticEvidence,
          )
        : undefined,
    bindingDiagnostics: compilerDiagnosticEvidence.available
      ? compilerDiagnosticEvidence.records
      : undefined,
  };
}
export function resolvePhpApis(
  facts: NonNullable<Awaited<ReturnType<typeof phpOracle>>>,
  maps: MapDefinition[],
  contents: Map<string, Buffer>,
  bodies: FunctionSource[],
): PhpResolution[] {
  return resolveApiSources(facts.rows, maps, contents, bodies, "php").map(
    (row) => ({
      ...row,
      language: "php",
      literalIncludeOperand: facts.literalIncludes.has(
        JSON.stringify([row.api, row.file, row.line]),
      ),
    }),
  );
}
