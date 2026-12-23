import {
  readBindingFrames,
  createBindingDiagnosticCollection,
} from "./bindings.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Toolchain } from "./compiler.js";
import { runEngine } from "./engine.js";
import { privateDirectory, privateFile } from "./storage.js";
import { sha256 } from "./source.js";
import { resolveApiSources } from "./resolution-source.js";
import type {
  ApiResolution,
  FunctionSource,
  JavaCoverage,
  JavaResolution,
  JavaSuppression,
  MapDefinition,
} from "./types.js";

export const javaDeclarationRule = "semantic-java-declaration";
export const javaResolutionLimitations = [
  "Java facts resolve JDK API call/ref/write uses at file/line precision for the exact JDK fingerprint and release 27. Repeated API/form uses on a line are deduplicated; these are not call counts or exact expression spans.",
  "Shape sets join by API/file/line, not by an exact expression or form. Multiple shapes can describe different uses on one line. These facts are not project call edges, dataflow or runtime reachability.",
  "Catalog labels describe possible API roles, not detected security operations. A method reference is not a call. Function candidates mean structural line containment, including outer declarations; initializers, annotations and nested declarations require source review.",
  "Suppression spans record syntactic SuppressFBWarnings declarations, literal keys and other-value counts. They do not prove annotation identity, suppression effect, protection or a vulnerability; error files can retain these syntax facts.",
  "Only captured Java source and the pinned JDK are available. Project dependencies, build configuration, source-path discovery, annotation processors and compiler plugins are not loaded, installed or executed. module-info.java is counted but not analyzed.",
  "Files with compiler errors supply no API facts. API coverage reports error categories and positions; a qualified optional binding sidecar also retains available project diagnostic messages. Zero gap rows does not establish complete resolution.",
];
type Row = Pick<ApiResolution, "api" | "form" | "file" | "line">;

export async function javaOracle(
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
  const runtime = options.config.java;
  const files = options.files.filter((file) => file.endsWith(".java"));
  if (
    !runtime ||
    !files.length ||
    !options.maps.some((map) => map.language === "java")
  )
    return undefined;
  const oracle = join(
    options.config.sourceDirectory,
    "tools/oracle/java/JavaMap.java",
  );
  const surface = join(
    options.config.sourceDirectory,
    "coverage/java-api-surface.txt",
  );
  const surfaceBytes = await readFile(surface);
  if (
    sha256(await readFile(oracle)) !== runtime.oracleSha256 ||
    sha256(surfaceBytes) !== runtime.surfaceSha256
  )
    throw new Error(
      "Java oracle or API surface digest differs from its pinned toolchain.",
    );
  const fingerprint = surfaceBytes
    .toString()
    .split("\n")
    .find((line) => line.startsWith("# jdk-fingerprint: "))
    ?.slice("# jdk-fingerprint: ".length);
  if (!fingerprint)
    throw new Error("Pinned Java surface has no JDK fingerprint.");
  const list = join(options.root, "java-files.txt"),
    empty = join(options.root, "java-empty-classpath"),
    spans = join(options.root, "java-spans.tsv"),
    shapes = join(options.root, "java-shapes.tsv");
  await privateDirectory(empty);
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
    runtime.executable,
    [
      "--class-path",
      empty,
      "--add-exports",
      "jdk.compiler/com.sun.tools.javac.code=ALL-UNNAMED",
      oracle,
      "oracle",
      "--root",
      options.sourceRoot,
      "--files",
      list,
      "--classpath",
      "",
      "--jars",
      empty,
      "--surface",
      surface,
      "--spans",
      spans,
      "--shapes",
      shapes,
      ...(options.config.bindingProtocolVersion === 1
        ? ["--bindings", join(options.root, "java-bindings.json")]
        : []),
    ],
    options.root,
    environment,
    options.signal,
  );
  await privateFile(join(options.root, "java-oracle.tsv"), result.stdout);
  const coverage: JavaCoverage = {
    checkedFiles: [],
    resolvedApiUses: 0,
    counts: {},
    resolutionDiagnostics: [],
    shapeKinds: [],
    suppressionDeclarations: 0,
    diagnostics: result.stderr,
    limitations: [...javaResolutionLimitations],
  };
  const rows: Row[] = [],
    suppressions: Omit<JavaSuppression, "fileSha256">[] = [];
  const siteShapes = new Map<string, string[]>();
  const key = (api: string, file: string, line: number) =>
    JSON.stringify([api, file, line]);
  const selected = new Set(files);
  function site(file: string, line: number) {
    if (!selected.has(file) || !Number.isInteger(line) || line < 1)
      throw new Error(
        `Java oracle returned a site outside selected source: ${file}:${line}`,
      );
  }
  if (result.code !== 0) {
    coverage.limitations.push(
      `Java oracle failed (exit ${result.code}); no partial resolution or sidecar facts are used. Inspect diagnostics.`,
    );
  } else {
    let fingerprints = 0;
    for (const row of result.stdout.split("\n").filter(Boolean)) {
      const [api, form, file, lineText] = row.split("\t");
      if (api === "#jdk") {
        if (++fingerprints !== 1 || form !== fingerprint)
          throw new Error(
            "Java oracle JDK fingerprint differs from the pinned surface.",
          );
        coverage.jdkFingerprint = form;
        continue;
      }
      const line = Number(lineText);
      site(file, line);
      if (api === "#file") coverage.checkedFiles.push(file);
      else if (api === "#count") {
        coverage.counts[form] = (coverage.counts[form] ?? 0) + 1;
        coverage.resolutionDiagnostics.push(row);
      } else if (["call", "ref", "write"].includes(form))
        rows.push({ api, form: form as Row["form"], file, line });
      else throw new Error(`Unknown Java oracle row: ${row}`);
    }
    if (fingerprints !== 1)
      throw new Error("Java oracle output has no JDK fingerprint.");
    const [shapeHeader, ...shapeRows] = (await readFile(shapes, "utf8"))
      .trimEnd()
      .split("\n");
    if (!shapeHeader.startsWith("#shapes\t"))
      throw new Error("Java oracle shapes header is missing.");
    coverage.shapeKinds = shapeHeader.slice("#shapes\t".length).split(",");
    for (const row of shapeRows.filter(Boolean)) {
      const [api, shape, file, lineText] = row.split("\t"),
        line = Number(lineText);
      site(file, line);
      if (!coverage.shapeKinds.includes(shape))
        throw new Error(`Unknown Java API shape: ${shape}`);
      const identity = key(api, file, line),
        values = siteShapes.get(identity) ?? [];
      values.push(shape);
      siteShapes.set(identity, values);
    }
    const [spanHeader, ...spanRows] = (await readFile(spans, "utf8"))
      .trimEnd()
      .split("\n");
    if (spanHeader !== "#spans\t1")
      throw new Error("Java oracle suppression spans header is missing.");
    for (const row of spanRows.filter(Boolean)) {
      const [file, start, end, level, keys, other] = row.split("\t");
      const startLine = Number(start),
        endLine = Number(end),
        otherValues = Number(other);
      site(file, startLine);
      site(file, endLine);
      if (
        endLine < startLine ||
        !["type", "member"].includes(level) ||
        !Number.isInteger(otherValues) ||
        otherValues < 0
      )
        throw new Error(`Invalid Java suppression span: ${row}`);
      suppressions.push({
        file,
        startLine,
        endLine,
        level: level as JavaSuppression["level"],
        keys: keys === "-" ? [] : keys.split(","),
        otherValues,
      });
    }
    coverage.checkedFiles = [...new Set(coverage.checkedFiles)].sort();
    coverage.resolvedApiUses = rows.length;
    coverage.suppressionDeclarations = suppressions.length;
  }
  const declaration = join(options.root, "java-declarations.yaml");
  await privateFile(
    declaration,
    JSON.stringify({
      rules: [
        {
          id: javaDeclarationRule,
          languages: ["java"],
          severity: "INFO",
          message: "Captured Java method declaration",
          "pattern-either": [
            { pattern: "$RET $F(...) { ... }" },
            { pattern: "$F(...) { ... }" },
          ],
        },
      ],
    }),
  );
  const compilerDiagnosticEvidence = createBindingDiagnosticCollection();
  return {
    rows,
    siteShapes,
    suppressions,
    coverage,
    configs: ["--config", declaration],
    succeeded: result.code === 0,
    bindingFrames:
      result.code === 0 && options.config.bindingProtocolVersion === 1
        ? await readBindingFrames(
            join(options.root, "java-bindings.json"),
            "java",
            coverage.limitations,
            compilerDiagnosticEvidence,
          )
        : undefined,
    bindingDiagnostics: compilerDiagnosticEvidence.available
      ? compilerDiagnosticEvidence.records
      : undefined,
  };
}

export function resolveJavaApis(
  facts: NonNullable<Awaited<ReturnType<typeof javaOracle>>>,
  maps: MapDefinition[],
  contents: Map<string, Buffer>,
  bodies: FunctionSource[],
) {
  const files = new Map<string, { hash: string; lines: number }>();
  const info = (file: string) => {
    let value = files.get(file);
    if (!value) {
      const bytes = contents.get(file)!;
      value = {
        hash: sha256(bytes),
        lines: bytes.toString().split("\n").length,
      };
      files.set(file, value);
    }
    return value;
  };
  const suppressions: JavaSuppression[] = facts.suppressions.map((span) => {
    const file = info(span.file);
    if (span.endLine > file.lines)
      throw new Error(`Java suppression outside captured file: ${span.file}`);
    return { ...span, fileSha256: file.hash };
  });
  const resolutions: JavaResolution[] = resolveApiSources(
    facts.rows,
    maps,
    contents,
    bodies,
    "java",
  ).map((row) => ({
    ...row,
    language: "java",
    shapes:
      facts.siteShapes.get(JSON.stringify([row.api, row.file, row.line])) ?? [],
    suppressionContexts: suppressions.filter(
      (span) =>
        span.file === row.file &&
        span.startLine <= row.line &&
        span.endLine >= row.line,
    ),
  }));
  return { resolutions, suppressions };
}
