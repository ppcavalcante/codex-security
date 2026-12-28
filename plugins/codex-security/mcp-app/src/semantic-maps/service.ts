import { randomUUID } from "node:crypto";
import { readFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { statePath } from "../workbench/state-path.js";
import { loadMapBundle } from "./artifact.js";
import { findEngine, runEngine } from "./engine.js";
import { normalizePoints } from "./normalize.js";
import {
  callSyntaxRules,
  isCallSyntaxMatch,
  resolveCallSites,
} from "./call-syntax.js";
import {
  valueSyntaxRules,
  isValueSyntaxMatch,
  resolveValueSites,
} from "./value-syntax.js";
import { semanticMapPointCounts } from "./coverage.js";
import { privateDirectory, privateFile } from "./storage.js";
import { parseInventory, serializeInventory } from "./inventory-storage.js";
import { inventorySeeds, queryInventory } from "./query.js";
import {
  resolveBindings,
  scopeBindings,
  captureBindingFunctions,
} from "./bindings.js";
import { compilerOverlay, compilerToolchain } from "./compiler.js";
import { goDeclarationRule, goOracle, resolveGoCalls } from "./go-oracle.js";
import {
  pythonDeclarationRule,
  pythonOracle,
  resolvePythonApis,
} from "./python-oracle.js";
import {
  javaDeclarationRule,
  javaOracle,
  resolveJavaApis,
} from "./java-oracle.js";
import { phpDeclarationRule, phpOracle, resolvePhpApis } from "./php-oracle.js";
import { resolveApiSources } from "./resolution-source.js";
import { resolveJavascriptApis } from "./javascript-resolutions.js";
import type { EngineMatch } from "./normalize.js";
import { readSemanticMapPreparation } from "./preparation.js";
import {
  captureSource,
  isTestSource,
  languageByExtension,
  normalizeScopePaths,
  semanticTarget,
  sha256,
} from "./source.js";
import type { Inventory, MapBundle, Query, Selection } from "./types.js";

export interface SemanticMapBinding {
  targetPath: string;
  paths?: string[];
  excludePaths?: string[];
}
const under = (file: string, prefix: string) =>
  prefix === "" ||
  prefix === "." ||
  file === prefix ||
  file.startsWith(prefix.replace(/\/$/u, "") + "/");

export class SemanticMaps {
  private bundle?: Promise<MapBundle>;
  private readonly environment: NodeJS.ProcessEnv;
  constructor(
    private readonly pluginRoot: string,
    private readonly configuredStateRoot?: string,
    private readonly binding?: SemanticMapBinding,
    environment: NodeJS.ProcessEnv = process.env,
  ) {
    this.environment = { ...environment };
  }
  private get stateRoot() {
    return (
      this.configuredStateRoot ?? statePath(this.pluginRoot).stateDirectory
    );
  }
  private artifact() {
    return (this.bundle ??= loadMapBundle(this.pluginRoot));
  }
  target(path: string) {
    const target = semanticTarget(
      path,
      this.pluginRoot,
      this.stateRoot,
      this.environment,
    );
    if (this.binding && target !== this.binding.targetPath)
      throw new Error(
        "Semantic-map target differs from the coordinator-bound worker target.",
      );
    return target;
  }

  private selection(target: string, selection: Selection) {
    if (this.binding) {
      const allowed = normalizeScopePaths(target, this.binding.paths);
      const requestedPaths = normalizeScopePaths(target, selection.paths);
      const paths = !allowed
        ? requestedPaths
        : !requestedPaths
          ? allowed
          : allowed.flatMap((bound) =>
              requestedPaths.flatMap((requested) =>
                under(requested, bound)
                  ? [requested]
                  : under(bound, requested)
                    ? [bound]
                    : [],
              ),
            );
      selection = {
        ...selection,
        paths,
        excludePaths: [
          ...(this.binding.excludePaths ?? []),
          ...(selection.excludePaths ?? []),
        ],
      };
    }
    return selection;
  }

  private scopedInventory(target: string, inventory: Inventory): Inventory {
    const allowed = normalizeScopePaths(target, this.binding?.paths);
    const excluded = normalizeScopePaths(target, this.binding?.excludePaths);
    const inScope = (file: string) =>
      (!allowed || allowed.some((path) => under(file, path))) &&
      !excluded?.some((path) => under(file, path));
    return this.binding
      ? {
          ...inventory,
          files: inventory.files.filter((source) => inScope(source.path)),
          compilerInputs: inventory.compilerInputs?.filter((source) =>
            inScope(source.path),
          ),
          points: inventory.points.filter((point) => inScope(point.where.file)),
          functionSources: inventory.functionSources?.filter((source) =>
            inScope(source.file),
          ),
          goResolutions: inventory.goResolutions?.filter((row) =>
            inScope(row.file),
          ),
          javascriptResolutions: inventory.javascriptResolutions?.filter(
            (row) => inScope(row.file),
          ),
          phpResolutions: inventory.phpResolutions?.filter((row) =>
            inScope(row.file),
          ),
          javaResolutions: inventory.javaResolutions?.filter((row) =>
            inScope(row.file),
          ),
          javaSuppressions: inventory.javaSuppressions?.filter((span) =>
            inScope(span.file),
          ),
          pythonResolutions: inventory.pythonResolutions?.filter((row) =>
            inScope(row.file),
          ),
          bindingDiagnosticContexts: inventory.bindingDiagnosticContexts?.map(
            (context) => ({
              ...context,
              records: context.records.filter(
                (record) => record.file !== null && inScope(record.file),
              ),
            }),
          ),
          callBindings: inventory.callBindings
            ? scopeBindings(inventory.callBindings, inScope)
            : undefined,
          callSites: inventory.callSites?.filter((site) =>
            inScope(site.source.file),
          ),
          valueSites: inventory.valueSites?.filter((site) =>
            inScope(site.source.file),
          ),
          goCalls: inventory.goCalls?.filter(
            (call) => inScope(call.caller.file) && inScope(call.callee.file),
          ),
          expressRoutes: inventory.expressRoutes
            ?.filter((route) => inScope(route.source.file))
            .map((route) => ({
              ...route,
              callbacks: route.callbacks.map((callback) => {
                if (!callback.reference || inScope(callback.reference.file))
                  return callback;
                const { reference: _, ...local } = callback;
                return {
                  ...local,
                  unresolved:
                    "Callback declaration is outside the assigned worker scope.",
                };
              }),
            })),
        }
      : inventory;
  }

  /** Reuse only an inventory of exactly this source, scope, and map release. */
  async ensure(
    targetPath: string,
    selection: Selection = {},
    signal?: AbortSignal,
  ) {
    const target = this.target(targetPath);
    const bundle = await this.artifact();
    // Missing optional tooling must not enumerate the target before failing.
    const engine = await findEngine(
      target,
      bundle.engine.version,
      signal,
      this.environment,
    );
    if (!engine.available)
      throw new Error(engine.reason || "Pinned Opengrep is unavailable.");
    selection = this.selection(target, selection);
    const toolchain = await compilerToolchain(
      this.stateRoot,
      bundle.source.commit,
    );
    const source = await captureSource(target, selection, bundle, signal, {
      environment: this.environment,
      goCompilerInputs: Boolean(toolchain?.config.go),
      pythonCompilerInputs: Boolean(toolchain?.config.python),
    });
    const key = sha256(
      JSON.stringify({
        // Isolate shared-diagnostic storage from caches read by older processes.
        // Explicit historical inventories remain readable without rewriting them.
        normalization: 14,
        target,
        selection,
        binding: this.binding,
        snapshot: source.snapshot,
        source: bundle.source,
        engine: bundle.engine,
        compiler: toolchain?.digest,
        ...(toolchain?.config.go
          ? {
              goPlatform: {
                GOOS: this.environment.GOOS,
                GOARCH: this.environment.GOARCH,
              },
            }
          : {}),
      }),
    );
    const cache = join(this.stateRoot, "semantic-maps", "cache", `${key}.json`);
    try {
      const { inventoryId } = JSON.parse(await readFile(cache, "utf8"));
      const saved = await this.readInventory(target, inventoryId);
      if (saved.snapshot === source.snapshot) {
        return {
          ...this.summary(saved),
          freshness: "current" as const,
          reused: true,
        };
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const built = await this.build(
      target,
      selection,
      signal,
      toolchain ?? null,
    );
    if (built.freshness === "current") {
      await privateDirectory(dirname(cache));
      const temporary = `${cache}.${randomUUID()}.tmp`;
      await privateFile(
        temporary,
        JSON.stringify({ inventoryId: built.inventoryId }),
      );
      await rename(temporary, cache);
    }
    return { ...built, reused: false };
  }

  async prepare(
    targetPath: string,
    selection: Selection = {},
    signal?: AbortSignal,
  ) {
    const inventory = await this.ensure(targetPath, selection, signal);
    // ensure already checks this source snapshot. Derive all seed kinds from
    // one immutable inventory instead of recapturing source for each kind.
    const saved = await this.readInventory(
      this.target(targetPath),
      inventory.inventoryId,
    );
    return {
      ...inventory,
      seeds: inventorySeeds(
        this.scopedInventory(this.target(targetPath), saved),
        { includeControls: true },
      ),
    };
  }

  async status(targetPath: string, signal?: AbortSignal) {
    const target = this.target(targetPath),
      bundle = await this.artifact();
    const { environment: _, ...engine } = await findEngine(
      target,
      bundle.engine.version,
      signal,
      this.environment,
    );
    const toolchain = await compilerToolchain(
      this.stateRoot,
      bundle.source.commit,
    );
    return {
      artifact: {
        source: bundle.source,
        engine: bundle.engine,
        maps: bundle.maps.map(({ id, language, coverage }) => ({
          id,
          language,
          coverage,
        })),
      },
      engine,
      mode: toolchain ? "compiler-enrichment-configured" : "pattern-only",
      compilerOverlays: Boolean(toolchain),
      compilerToolchain: toolchain
        ? {
            configured: true,
            sourceCommit: toolchain.config.sourceCommit,
            digest: toolchain.digest,
            languages: [
              "javascript",
              ...(toolchain.config.go ? ["go"] : []),
              ...(toolchain.config.python ? ["python"] : []),
              ...(toolchain.config.java ? ["java"] : []),
              ...(toolchain.config.php ? ["php"] : []),
            ],
          }
        : { configured: false },
      limitations: [
        "Corpus recall figures are historical measurements, not guarantees for this target.",
        "API coverage is distinct from call-site detection and label correctness.",
      ],
    };
  }

  async preparation(targetPath: string, preparationId: string) {
    const target = this.target(targetPath);
    const context = await readSemanticMapPreparation(
      this.stateRoot,
      preparationId,
    );
    if (context.targetPath !== target)
      throw new Error("Semantic preparation does not belong to this target.");
    if (context.status === "ready" && typeof context.inventoryId === "string") {
      const current = await this.query(targetPath, context.inventoryId, {
        limit: 1,
      });
      return {
        ...context,
        ...(this.binding && context.seeds
          ? {
              seeds: inventorySeeds(
                this.scopedInventory(
                  target,
                  await this.readInventory(target, context.inventoryId),
                ),
                { includeControls: true },
              ),
            }
          : {}),
        freshness: current.freshness,
        currentSnapshot: current.currentSnapshot,
      };
    }
    return context;
  }

  async details(targetPath: string, inventoryId: string, signal?: AbortSignal) {
    const inventory = await this.readInventory(
      this.target(targetPath),
      inventoryId,
    );
    const checked = await this.query(
      targetPath,
      inventoryId,
      { limit: 1 },
      signal,
    );
    return {
      ...this.summary(inventory),
      freshness: checked.freshness,
      currentSnapshot: checked.currentSnapshot,
      ...(inventory.bindingDiagnosticContexts !== undefined
        ? {
            bindingDiagnosticContexts: this.scopedInventory(
              this.target(targetPath),
              inventory,
            ).bindingDiagnosticContexts,
          }
        : {}),
      ...(inventory.javaSuppressions
        ? {
            javaSuppressions: this.scopedInventory(
              this.target(targetPath),
              inventory,
            ).javaSuppressions,
          }
        : {}),
      seeds: inventorySeeds(
        this.scopedInventory(this.target(targetPath), inventory),
        { includeControls: true },
      ),
    };
  }

  async build(
    targetPath: string,
    selection: Selection = {},
    signal?: AbortSignal,
    configuredToolchain?: Awaited<ReturnType<typeof compilerToolchain>> | null,
  ) {
    const target = this.target(targetPath),
      bundle = await this.artifact();
    selection = this.selection(target, selection);
    const engine = await findEngine(
      target,
      bundle.engine.version,
      signal,
      this.environment,
    );
    if (!engine.available || !engine.executable || !engine.environment)
      throw new Error(engine.reason || "Pinned Opengrep is unavailable.");
    const toolchain =
      configuredToolchain === undefined
        ? await compilerToolchain(this.stateRoot, bundle.source.commit)
        : configuredToolchain;
    const source = await captureSource(target, selection, bundle, signal, {
      environment: this.environment,
      goCompilerInputs: Boolean(toolchain?.config.go),
      pythonCompilerInputs: Boolean(toolchain?.config.python),
    });
    const id = randomUUID(),
      root = join(this.stateRoot, "semantic-maps", id),
      inputRoot = join(root, "source");
    await privateDirectory(inputRoot);
    for (const [file, contents] of source.contents) {
      const destination = join(inputRoot, file);
      await privateDirectory(dirname(destination));
      await privateFile(destination, contents);
    }
    const output = join(root, "opengrep.json"),
      configs: string[] = [];
    for (const [mapIndex, map] of source.maps.entries())
      for (const [ruleIndex, rule] of map.rules.entries()) {
        const file = join(root, `${mapIndex}-${ruleIndex}.yaml`);
        await privateFile(file, rule.yaml);
        configs.push("--config", file);
      }
    const syntaxRules = callSyntaxRules(source.maps.map((map) => map.language));
    if (syntaxRules.length) {
      const file = join(root, "call-syntax.yaml");
      await privateFile(file, JSON.stringify({ rules: syntaxRules }));
      configs.push("--config", file);
    }
    const valueRules = valueSyntaxRules(source.maps.map((map) => map.language));
    if (valueRules.length) {
      const file = join(root, "value-syntax.yaml");
      await privateFile(file, JSON.stringify({ rules: valueRules }));
      configs.push("--config", file);
    }
    const javascript = toolchain
      ? await compilerOverlay({
          toolchain,
          sourceCommit: bundle.source.commit,
          maps: source.maps,
          files: source.files.map((file) => file.path),
          root,
          sourceRoot: inputRoot,
          environment: this.environment,
          signal,
        })
      : undefined;
    const go = toolchain
      ? await goOracle({
          config: toolchain.config,
          maps: source.maps,
          files: source.files.map((file) => file.path),
          compilerInputs: source.compilerInputs ?? [],
          root,
          sourceRoot: inputRoot,
          environment: this.environment,
          signal,
        })
      : undefined;
    const python = toolchain
      ? await pythonOracle({
          config: toolchain.config,
          maps: source.maps,
          files: source.files.map((file) => file.path),
          root,
          sourceRoot: inputRoot,
          environment: this.environment,
          signal,
        })
      : undefined;
    const java = toolchain
      ? await javaOracle({
          config: toolchain.config,
          maps: source.maps,
          files: source.files.map((file) => file.path),
          root,
          sourceRoot: inputRoot,
          environment: this.environment,
          signal,
        })
      : undefined;
    const php = toolchain
      ? await phpOracle({
          config: toolchain.config,
          maps: source.maps,
          files: source.files.map((file) => file.path),
          root,
          sourceRoot: inputRoot,
          environment: this.environment,
          signal,
        })
      : undefined;
    const compiler =
      javascript || go || python || java || php
        ? {
            configs: [
              ...(javascript?.configs ?? []),
              ...(go?.configs ?? []),
              ...(python?.configs ?? []),
              ...(java?.configs ?? []),
              ...(php?.configs ?? []),
            ],
            labels: new Map([
              ...(javascript?.labels ?? []),
              ...(go?.labels ?? []),
              ...(php?.labels ?? []),
            ]),
            coverage: {
              sourceCommit: bundle.source.commit,
              toolchainDigest: toolchain!.digest,
              ...(javascript
                ? { expressMajor: javascript.coverage.expressMajor }
                : {}),
              bindingLanguages: [javascript, go, python, java, php].flatMap(
                (backend, index) =>
                  backend?.bindingFrames === undefined
                    ? []
                    : [["javascript", "go", "python", "java", "php"][index]],
              ),
              languages: [
                ...(javascript ? ["javascript"] : []),
                ...(go?.coverage.analyzedModules ? ["go"] : []),
                ...(python?.coverage.checkedFiles.length ? ["python"] : []),
                ...(java?.coverage.checkedFiles.length ? ["java"] : []),
                ...(php?.coverage.checkedFiles.length ? ["php"] : []),
              ],
              ...(go ? { go: go.coverage } : {}),
              ...(javascript
                ? {
                    javascript: {
                      checkedFiles: javascript.resolutionFacts.checkedFiles,
                      resolvedApiUses: javascript.resolutionFacts.rows.length,
                    },
                  }
                : {}),
              ...(python ? { python: python.coverage } : {}),
              ...(java ? { java: java.coverage } : {}),
              ...(php ? { php: php.coverage } : {}),
              overlayRules:
                (javascript?.labels.size ?? 0) +
                (go?.labels.size ?? 0) +
                (php?.labels.size ?? 0),
              diagnostics:
                (javascript?.coverage.diagnostics ?? "") +
                (go?.coverage.diagnostics ?? "") +
                (python?.coverage.diagnostics ?? "") +
                (java?.coverage.diagnostics ?? "") +
                (php?.coverage.diagnostics ?? ""),
              resolutionDiagnostics:
                javascript?.coverage.resolutionDiagnostics ?? [],
              limitations: [
                ...(javascript?.coverage.limitations ?? []),
                ...(go?.coverage.limitations ?? []),
                ...(python?.coverage.limitations ?? []),
                ...(java?.coverage.limitations ?? []),
                ...(php?.coverage.limitations ?? []),
              ],
            },
          }
        : undefined;
    const compilerEnriched = Boolean(
      javascript ||
      go?.coverage.analyzedModules ||
      python?.coverage.checkedFiles.length ||
      java?.coverage.checkedFiles.length ||
      php?.coverage.checkedFiles.length,
    );
    if (compiler) configs.push(...compiler.configs);
    let diagnostics = "",
      raw: {
        results: EngineMatch[];
        errors: unknown[];
        paths: { skipped: unknown[] };
      } = { results: [], errors: [], paths: { skipped: [] } };
    if (source.files.length) {
      await privateFile(output, "");
      const result = await runEngine(
        engine.executable,
        [
          "scan",
          // Full-map default parallelism exceeded 35 GiB in local qualification.
          // Keep the complete rule/source inputs with one matcher worker.
          "--jobs",
          "1",
          ...configs,
          "--taint-interfile",
          "--taint-interfile-depth=-1",
          "--taint-intrafile",
          "--dataflow-traces",
          "--output-enclosing-context",
          "--timeout",
          "0",
          "--json",
          "--quiet",
          "--output",
          output,
          "--",
          ...source.files.map(({ path }) => `./${path}`),
        ],
        inputRoot,
        engine.environment,
        signal,
      );
      diagnostics = result.stderr;
      try {
        raw = JSON.parse(await readFile(output, "utf8"));
      } catch (error) {
        throw new Error(
          `Opengrep did not produce a readable inventory (exit ${result.code}): ${result.stderr}`,
          { cause: error },
        );
      }
      if (result.code !== 0)
        throw new Error(
          `Opengrep failed with exit ${result.code}: ${result.stderr}\n${JSON.stringify(raw.errors)}`,
        );
    }
    signal?.throwIfAborted();
    const declarations = raw.results.filter(
      (match) =>
        match.check_id === goDeclarationRule ||
        match.check_id.endsWith("." + goDeclarationRule) ||
        match.check_id === pythonDeclarationRule ||
        match.check_id.endsWith("." + pythonDeclarationRule) ||
        match.check_id === javaDeclarationRule ||
        match.check_id.endsWith("." + javaDeclarationRule) ||
        match.check_id === phpDeclarationRule ||
        match.check_id.endsWith("." + phpDeclarationRule),
    );
    const syntaxMatches = raw.results.filter(isCallSyntaxMatch);
    const valueMatches = raw.results.filter(isValueSyntaxMatch);
    const normalized = normalizePoints(
      raw.results.filter(
        (match) =>
          !declarations.includes(match) &&
          !isCallSyntaxMatch(match) &&
          !isValueSyntaxMatch(match),
      ),
      source.maps,
      inputRoot,
      source.contents,
      compiler?.labels,
      declarations,
      javascript?.resolutionFacts.rows ?? [],
      [...syntaxMatches, ...valueMatches],
    );
    const bindingBackends = [javascript, go, python, java, php].filter(
      (backend) => backend?.bindingFrames !== undefined,
    );
    normalized.functionSources = captureBindingFunctions(
      bindingBackends.flatMap((backend) => backend!.bindingFrames!),
      source.contents,
      normalized.functionSources,
    );
    const callSites = syntaxRules.length
      ? resolveCallSites(
          syntaxMatches,
          inputRoot,
          source.contents,
          normalized.functionSources,
        )
      : undefined;
    const callBindings = bindingBackends.length
      ? resolveBindings(
          bindingBackends.flatMap((backend) => backend!.bindingFrames!),
          source.contents,
          normalized.functionSources,
          {
            sourceCommit: bundle.source.commit,
            toolchainDigest: toolchain!.digest,
            snapshot: source.snapshot,
          },
        )
      : undefined;
    const valueSites = valueRules.length
      ? resolveValueSites(
          valueMatches,
          inputRoot,
          source.contents,
          normalized.functionSources,
          callSites,
          callBindings,
        )
      : undefined;
    const current = await captureSource(target, selection, bundle, signal, {
      allowMissingPaths: true,
      environment: this.environment,
      goCompilerInputs: Boolean(toolchain?.config.go),
      pythonCompilerInputs: Boolean(toolchain?.config.python),
    });
    const javaFacts = java?.succeeded
      ? resolveJavaApis(
          java,
          source.maps,
          source.contents,
          normalized.functionSources,
        )
      : undefined;
    const inventory: Inventory = {
      schemaVersion: 1,
      id,
      targetPath: target,
      createdAt: new Date().toISOString(),
      selection,
      snapshot: source.snapshot,
      files: source.files,
      ...(source.compilerInputs !== undefined
        ? {
            compilerInputLanguages: [
              ...(toolchain?.config.go ? ["go"] : []),
              ...(toolchain?.config.python ? ["python"] : []),
            ],
          }
        : {}),
      ...(source.compilerInputs !== undefined
        ? { compilerInputs: source.compilerInputs }
        : {}),
      artifact: {
        source: bundle.source,
        engine: bundle.engine,
        maps: source.maps.map(({ id, coverage }) => ({ id, coverage })),
      },
      coverage: {
        mode: compilerEnriched ? "compiler-enriched" : "pattern-only",
        ...(compiler ? { compiler: compiler.coverage } : {}),
        supportedFiles: source.files.length,
        languages: [...new Set(source.maps.map((map) => map.language))].map(
          (language) => ({
            language,
            maps: source.maps
              .filter((map) => map.language === language)
              .map((map) => map.id),
            supportedFiles: source.files.filter(
              (file) =>
                languageByExtension[file.path.split(".").at(-1)!] === language,
            ).length,
            nonTestFiles: source.files.filter(
              (file) =>
                languageByExtension[file.path.split(".").at(-1)!] ===
                  language && !isTestSource(file.path),
            ).length,
            pointCounts: semanticMapPointCounts(
              normalized.points.filter(
                (point) =>
                  languageByExtension[point.where.file.split(".").at(-1)!] ===
                  language,
              ),
            ),
            capturedFunctions: normalized.functionSources.filter(
              (body) =>
                languageByExtension[body.file.split(".").at(-1)!] === language,
            ).length,
            ...(callSites
              ? {
                  callSyntaxSites: callSites.filter(
                    (site) => site.language === language,
                  ).length,
                }
              : {}),
            ...(valueSites
              ? {
                  valueSyntaxSites: valueSites.filter(
                    (site) => site.language === language,
                  ).length,
                }
              : {}),
            compilerOverlays: Boolean(
              (javascript && language === "javascript") ||
              (go?.coverage.analyzedModules && language === "go") ||
              (php?.overlayCompleted && language === "php"),
            ),
            ...(language === "go" && go
              ? { resolvedApiUses: go.apiRows.length }
              : {}),
            ...(language === "javascript" && javascript
              ? { resolvedApiUses: javascript.resolutionFacts.rows.length }
              : {}),
            ...(language === "python" && python
              ? { resolvedApiUses: python.coverage.resolvedApiUses }
              : {}),
            ...(language === "java" && java
              ? { resolvedApiUses: java.coverage.resolvedApiUses }
              : {}),
            ...(language === "php" && php
              ? { resolvedApiUses: php.coverage.resolvedApiUses }
              : {}),
            relationshipKinds:
              language === "javascript" &&
              source.maps.some((map) => map.id === "javascript-ext-express")
                ? ["express-route-callback"]
                : language === "go" && go?.coverage.analyzedModules
                  ? ["go-static-call"]
                  : [],
          }),
        ),
        unsupportedFiles: source.unsupportedFiles,
        skippedLinks: source.skippedLinks,
        unanchoredPoints: normalized.points.filter(
          (point) => !point.where.function,
        ).length,
        engineErrors: raw.errors ?? [],
        skippedFiles: raw.paths?.skipped ?? [],
        diagnostics,
        limitations: [
          ...(compiler
            ? compiler.coverage.limitations
            : [
                "No compiler-derived overlays are enabled; framework receiver and callback shapes can be missed.",
              ]),
          "API coverage does not measure call-site recall. Co-location is not proof of dataflow or a vulnerability.",
          "Per-language point counts describe captured detections, separately for all files and files not classified as tests. Compiler execution, generated overlay rules and API-resolution facts do not establish additional detected application operations; zero points do not establish safety or absence of input.",
          ...normalized.limitations,
          ...(source.snapshot !== current.snapshot
            ? [
                "Source changed during inventory creation; this inventory describes the captured snapshot.",
              ]
            : []),
        ],
      },
      points: normalized.points,
      functionSources: normalized.functionSources,
      ...(callSites ? { callSites } : {}),
      ...(valueSites ? { valueSites } : {}),
      ...(callBindings ? { callBindings } : {}),
      bindingDiagnosticContexts: [
        { language: "javascript", records: javascript?.bindingDiagnostics },
        { language: "go", records: go?.bindingDiagnostics },
        { language: "python", records: python?.bindingDiagnostics },
        { language: "java", records: java?.bindingDiagnostics },
        { language: "php", records: php?.bindingDiagnostics },
      ].flatMap(({ language, records }) =>
        records !== undefined
          ? [{ language, projectDiagnosticCount: records.length, records }]
          : [],
      ),
      expressRoutes: normalized.expressRoutes,
      ...(javascript
        ? {
            javascriptResolutions: resolveJavascriptApis(
              javascript.resolutionFacts,
              source.maps,
              source.contents,
              normalized.functionSources,
            ),
          }
        : {}),
      ...(go?.coverage.analyzedModules
        ? {
            goResolutions: resolveApiSources(
              go.apiRows,
              source.maps,
              source.contents,
              normalized.functionSources,
              "go",
            ).map((row) => ({ ...row, language: "go" as const })),
          }
        : {}),
      ...(php?.succeeded
        ? {
            phpResolutions: resolvePhpApis(
              php,
              source.maps,
              source.contents,
              normalized.functionSources,
            ),
          }
        : {}),
      ...(javaFacts
        ? {
            javaResolutions: javaFacts.resolutions,
            javaSuppressions: javaFacts.suppressions,
          }
        : {}),
      ...(python?.coverage.checkedFiles.length
        ? {
            pythonResolutions: resolvePythonApis(
              python.rows,
              source.maps,
              source.contents,
              normalized.functionSources,
            ),
          }
        : {}),
      ...(go?.coverage.analyzedModules
        ? {
            goCalls: resolveGoCalls(
              go.calls,
              declarations,
              normalized.functionSources,
              inputRoot,
            ),
          }
        : {}),
    };
    await privateFile(
      join(root, "inventory.tmp"),
      serializeInventory(inventory),
    );
    await rename(join(root, "inventory.tmp"), join(root, "inventory.json"));
    return {
      ...this.summary(inventory),
      freshness: source.snapshot === current.snapshot ? "current" : "stale",
    };
  }

  async query(
    targetPath: string,
    id: string,
    query: Query = {},
    signal?: AbortSignal,
  ) {
    const target = this.target(targetPath);
    const inventory = await this.readInventory(target, id);
    const current = await captureSource(
      target,
      inventory.selection,
      await this.artifact(),
      signal,
      {
        allowMissingPaths: true,
        environment: this.environment,
        goCompilerInputs:
          inventory.compilerInputLanguages?.includes("go") ??
          inventory.compilerInputs !== undefined,
        pythonCompilerInputs:
          inventory.compilerInputLanguages?.includes("python") ?? false,
      },
    );
    const scoped = this.scopedInventory(target, inventory);
    const result = queryInventory(scoped, query);
    return {
      ...result,
      queryReceipt: {
        documentType: "codex-security.semantic-map-query",
        id: randomUUID(),
        inventoryId: id,
        snapshot: inventory.snapshot,
        query: {
          ...query,
          kind: result.kind,
          offset: result.offset,
          limit: query.limit ?? 50,
        },
        returnedCount: result.results.length,
        leadIds: result.results.flatMap((item) =>
          "leadId" in item ? [item.leadId] : [],
        ),
      },
      freshness: current.snapshot === inventory.snapshot ? "current" : "stale",
      snapshot: inventory.snapshot,
      currentSnapshot: current.snapshot,
      coverage: inventory.coverage,
      artifact: inventory.artifact,
    };
  }

  private async readInventory(target: string, id: string) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
        id,
      )
    )
      throw new Error("Invalid semantic inventory ID.");
    const inventory = parseInventory(
      await readFile(
        join(this.stateRoot, "semantic-maps", id, "inventory.json"),
        "utf8",
      ),
    );
    if (
      inventory.schemaVersion !== 1 ||
      inventory.id !== id ||
      inventory.targetPath !== target
    )
      throw new Error("Semantic inventory does not belong to this target.");
    return inventory;
  }

  private summary(inventory: Inventory) {
    return {
      inventoryId: inventory.id,
      targetPath: inventory.targetPath,
      createdAt: inventory.createdAt,
      snapshot: inventory.snapshot,
      pointCount: inventory.points.length,
      artifact: inventory.artifact,
      coverage: inventory.coverage,
    };
  }
}
