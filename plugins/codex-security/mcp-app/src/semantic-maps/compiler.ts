import {
  readBindingFrames,
  createBindingDiagnosticCollection,
} from "./bindings.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { privateDirectory, privateFile } from "./storage.js";
import { runEngine } from "./engine.js";
import { sha256 } from "./source.js";
import { readJavascriptResolutions } from "./javascript-resolutions.js";
import type { Label, MapDefinition } from "./types.js";

/** Local, operator-owned configuration; never loaded from the scanned repository. */
export interface Toolchain {
  sourceCommit: string;
  bindingProtocolVersion?: 1;
  sourceDirectory: string;
  toolDirectory: string;
  nodeExecutable: string;
  pythonExecutable: string;
  expressMajor: 4 | 5;
  php?: {
    executable: string;
    phar: string;
    sourceSha256: Record<string, string>;
  };
  java?: {
    executable: string;
    oracleSha256: string;
    surfaceSha256: string;
  };
  python?: {
    executable: string;
    platform: string;
    sourceSha256: { oracle: string; resolve: string; bindings?: string };
  };
  go?: {
    oracleExecutable: string;
    oracleSha256: string;
    goExecutable: string;
    goVersion: string;
    moduleCache?: string;
  };
}
export async function compilerToolchain(state: string, sourceCommit: string) {
  // Keep different plugin releases usable in the same account, including
  // servers still using the legacy configuration during a local upgrade.
  for (const file of [
    join(state, "semantic-maps", "toolchains", sourceCommit, "toolchain.json"),
    join(state, "semantic-maps", "toolchain.json"),
  ]) {
    try {
      const text = await readFile(file, "utf8");
      return { config: JSON.parse(text) as Toolchain, digest: sha256(text) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return undefined;
}

export async function compilerOverlay(
  options: {
    toolchain: NonNullable<Awaited<ReturnType<typeof compilerToolchain>>>;
    sourceCommit: string;
    maps: MapDefinition[];
    files: string[];
    root: string;
    sourceRoot: string;
    environment: NodeJS.ProcessEnv;
    signal?: AbortSignal;
  },
  execute: typeof runEngine = runEngine,
) {
  const { config, digest } = options.toolchain;
  if (config.sourceCommit !== options.sourceCommit)
    throw new Error(
      "Compiler toolchain and bundled maps must use the same source commit.",
    );
  const maps = options.maps.filter((map) =>
    ["javascript", "javascript-ext-express"].includes(map.id),
  );
  const files = options.files.filter((file) =>
    /\.(?:[cm]?[jt]s|[jt]sx)$/u.test(file),
  );
  if (!maps.length || !files.length) return undefined;
  const list = join(options.root, "compiler-files.txt");
  await privateFile(list, files.join("\n") + "\n");
  const deps = join(options.root, "compiler-dependencies");
  await privateDirectory(deps);
  const base = join(
    config.sourceDirectory,
    "coverage/javascript-api-surface.txt",
  );
  const express = join(
    config.sourceDirectory,
    "coverage/javascript-ext-express-api-surface.txt",
  );
  const env = Object.fromEntries(
    ["PATH", "HOME", "LANG"].flatMap((key) =>
      options.environment[key] === undefined
        ? []
        : [[key, options.environment[key]!]],
    ),
  );
  const result = await execute(
    config.nodeExecutable,
    [
      join(config.sourceDirectory, "tools/oracle/javascript/jsmap.js"),
      "oracle",
      "--tool",
      config.toolDirectory,
      "--surface",
      base,
      ...(maps.some((map) => map.id === "javascript-ext-express")
        ? ["--surface", express, "--express", String(config.expressMajor)]
        : []),
      "--root",
      options.sourceRoot,
      "--files",
      list,
      "--deps",
      deps,
      ...(config.bindingProtocolVersion === 1
        ? ["--bindings", join(options.root, "javascript-bindings.json")]
        : []),
    ],
    config.sourceDirectory,
    env,
    options.signal,
  );
  if (result.code !== 0)
    throw new Error(
      `JavaScript compiler oracle failed (exit ${result.code}): ${result.stderr}`,
    );
  const tsv = join(options.root, "compiler-oracle.tsv");
  await privateFile(tsv, result.stdout);
  const resolutionFacts = readJavascriptResolutions(result.stdout, files);
  const configs: string[] = [];
  const labels = new Map<
    string,
    Label & { map: string; origin: "compiler-overlay" }
  >();
  let diagnostics = result.stderr;
  for (const map of maps) {
    const expressMap = map.id === "javascript-ext-express";
    const overlay = await execute(
      config.pythonExecutable,
      [
        join(config.sourceDirectory, "build/overlay_javascript.py"),
        "--root",
        options.sourceRoot,
        "--surface",
        expressMap ? express : base,
        ...(expressMap ? ["--base", base] : []),
        "--entries",
        join(config.sourceDirectory, "maps", `${map.id}.yaml`),
        tsv,
      ],
      config.sourceDirectory,
      { ...env, PYTHONDONTWRITEBYTECODE: "1" },
      options.signal,
    );
    diagnostics += overlay.stderr;
    // The pinned generator explicitly uses exit 1 for a valid empty overlay.
    if (overlay.code === 1 && overlay.stderr.includes("no overlay rules"))
      continue;
    if (overlay.code !== 0)
      throw new Error(
        `Compiler overlay generation failed (exit ${overlay.code}): ${overlay.stderr}`,
      );
    const path = join(options.root, `${map.id}-overlay.yaml`);
    await privateFile(path, overlay.stdout);
    configs.push("--config", path);
    const document = parse(overlay.stdout);
    for (const rule of document.rules)
      labels.set(rule.id, {
        role: rule.metadata.role,
        facet: rule.metadata.facet,
        api: rule.metadata.api,
        map: map.id,
        origin: "compiler-overlay",
      });
  }
  const bindingDiagnostics: string[] = [];
  const compilerDiagnosticEvidence = createBindingDiagnosticCollection();
  return {
    configs,
    labels,
    resolutionFacts,
    bindingFrames:
      config.bindingProtocolVersion === 1
        ? await readBindingFrames(
            join(options.root, "javascript-bindings.json"),
            "javascript",
            bindingDiagnostics,
            compilerDiagnosticEvidence,
          )
        : undefined,
    bindingDiagnostics: compilerDiagnosticEvidence.available
      ? compilerDiagnosticEvidence.records
      : undefined,
    coverage: {
      sourceCommit: config.sourceCommit,
      toolchainDigest: digest,
      expressMajor: config.expressMajor,
      overlayRules: labels.size,
      diagnostics,
      resolutionDiagnostics: result.stdout
        .split("\n")
        .filter((line) => /^#(?:count|unresolved|typings|node)\t/u.test(line)),
      limitations: [
        ...bindingDiagnostics,
        "Compiler enrichment covers JavaScript/TypeScript Node and the configured Express typings only. Project tsconfig plugins and dependency code are not executed or loaded; unresolved imports remain coverage gaps.",
      ],
    },
  };
}
