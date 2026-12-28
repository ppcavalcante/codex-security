import { asRecord } from "../record.js";

/** Full diagnostic text stays in the inventory and the explicit details reply. */
export function semanticMapCoverageSummary(value: unknown) {
  const coverage = asRecord(value);
  if (!coverage) return value;
  const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);
  const characters = (value: unknown) =>
    typeof value === "string" ? value.length : 0;
  const compiler = asRecord(coverage.compiler);
  const summary = {
    mode: coverage.mode,
    supportedFiles: coverage.supportedFiles,
    ...(coverage.languages ? { languages: coverage.languages } : {}),
    unsupportedFileCount: count(coverage.unsupportedFiles),
    skippedLinkCount: count(coverage.skippedLinks),
    unanchoredPoints: coverage.unanchoredPoints,
    engineErrorCount: count(coverage.engineErrors),
    skippedFileCount: count(coverage.skippedFiles),
    diagnosticCharacters: characters(coverage.diagnostics),
    limitations: coverage.limitations,
    ...(compiler
      ? {
          compiler: {
            sourceCommit: compiler.sourceCommit,
            ...(compiler.languages ? { languages: compiler.languages } : {}),
            ...(asRecord(compiler.go)
              ? {
                  go: {
                    ...asRecord(compiler.go),
                    checkedFiles: undefined,
                    checkedFileCount: count(
                      asRecord(compiler.go)?.checkedFiles,
                    ),
                    diagnostics: undefined,
                    diagnosticCharacters: characters(
                      asRecord(compiler.go)?.diagnostics,
                    ),
                  },
                }
              : {}),
            ...(asRecord(compiler.python)
              ? {
                  python: {
                    ...asRecord(compiler.python),
                    resolutionDiagnostics: undefined,
                    resolutionDiagnosticCount: count(
                      asRecord(compiler.python)?.resolutionDiagnostics,
                    ),
                    checkedFiles: undefined,
                    checkedFileCount: count(
                      asRecord(compiler.python)?.checkedFiles,
                    ),
                    diagnostics: undefined,
                    diagnosticCharacters: characters(
                      asRecord(compiler.python)?.diagnostics,
                    ),
                  },
                }
              : {}),
            ...(asRecord(compiler.java)
              ? {
                  java: {
                    ...asRecord(compiler.java),
                    checkedFiles: undefined,
                    checkedFileCount: count(
                      asRecord(compiler.java)?.checkedFiles,
                    ),
                    resolutionDiagnostics: undefined,
                    resolutionDiagnosticCount: count(
                      asRecord(compiler.java)?.resolutionDiagnostics,
                    ),
                    diagnostics: undefined,
                    diagnosticCharacters: characters(
                      asRecord(compiler.java)?.diagnostics,
                    ),
                  },
                }
              : {}),
            ...(asRecord(compiler.php)
              ? {
                  php: {
                    ...asRecord(compiler.php),
                    checkedFiles: undefined,
                    checkedFileCount: count(
                      asRecord(compiler.php)?.checkedFiles,
                    ),
                    resolutionDiagnostics: undefined,
                    resolutionDiagnosticCount: count(
                      asRecord(compiler.php)?.resolutionDiagnostics,
                    ),
                    diagnostics: undefined,
                    diagnosticCharacters: characters(
                      asRecord(compiler.php)?.diagnostics,
                    ),
                  },
                }
              : {}),
            ...(asRecord(compiler.javascript)
              ? {
                  javascript: {
                    ...asRecord(compiler.javascript),
                    checkedFiles: undefined,
                    checkedFileCount: count(
                      asRecord(compiler.javascript)?.checkedFiles,
                    ),
                  },
                }
              : {}),
            toolchainDigest: compiler.toolchainDigest,
            expressMajor: compiler.expressMajor,
            overlayRules: compiler.overlayRules,
            resolutionDiagnosticCount: count(compiler.resolutionDiagnostics),
            diagnosticCharacters: characters(compiler.diagnostics),
            limitations: compiler.limitations,
          },
        }
      : {}),
  };
  // Coverage aggregates repeat the backend messages. Keep every distinct text
  // at its most specific available level instead of printing it three times.
  const presentedCompiler = asRecord(summary.compiler);
  if (presentedCompiler) {
    const backendLimits = new Set(
      Object.values(presentedCompiler).flatMap((value) => {
        const limits = asRecord(value)?.limitations;
        return Array.isArray(limits) ? limits : [];
      }),
    );
    const compilerLimits = presentedCompiler.limitations;
    if (Array.isArray(compilerLimits))
      presentedCompiler.limitations = compilerLimits.filter(
        (text) => !backendLimits.has(text),
      );
    const inherited = new Set([
      ...backendLimits,
      ...(Array.isArray(compilerLimits) ? compilerLimits : []),
    ]);
    if (Array.isArray(summary.limitations))
      summary.limitations = summary.limitations.filter(
        (text) => !inherited.has(text),
      );
  }
  return summary;
}

export function semanticMapModelContext(context: Record<string, unknown>) {
  const {
    inventoryStateDirectory: _,
    preparationProcessId: _pid,
    ...result
  } = context;
  if (result.coverage)
    result.coverage = semanticMapCoverageSummary(result.coverage);
  const seeds = asRecord(result.seeds);
  if (seeds)
    result.seeds = Object.fromEntries(
      Object.entries(seeds).map(([kind, value]) => {
        const seed = asRecord(value);
        const files = new Map<
          string,
          {
            path: string;
            functions: number;
            roles: Record<string, string[]>;
            controls?: Record<string, string[]>;
            routedFunctions?: number;
          }
        >();
        const mergeFacets = (
          into: Record<string, string[]>,
          value: unknown,
        ) => {
          for (const [role, facets] of Object.entries(asRecord(value) ?? {}))
            if (Array.isArray(facets))
              into[role] = [...new Set([...(into[role] ?? []), ...facets])];
        };
        for (const row of Array.isArray(seed?.results) ? seed.results : []) {
          const entry = asRecord(row);
          if (!entry) continue;
          const file = entry.file;
          if (typeof file !== "string") continue;
          const summary = files.get(file) ?? {
            path: file,
            functions: 0,
            roles: {},
            ...(seed?.includeControls ? { controls: {} } : {}),
          };
          summary.functions++;
          if (typeof entry.registeredRoutes === "number")
            summary.routedFunctions =
              (summary.routedFunctions ?? 0) +
              (entry.registeredRoutes > 0 ? 1 : 0);
          mergeFacets(summary.roles, entry.roles);
          if (summary.controls) mergeFacets(summary.controls, entry.controls);
          files.set(file, summary);
        }
        return [
          kind,
          {
            total: seed?.total,
            ...(seed?.includeControls ? { includeControls: true } : {}),
            files: [...files.values()],
          },
        ];
      }),
    );
  if (typeof result.inventoryId === "string")
    result.details = {
      tool: "get_codex_security_semantic_map_status",
      arguments: {
        targetPath: result.targetPath,
        inventoryId: result.inventoryId,
      },
    };
  return result;
}

export function semanticMapQueryResponse<T extends Record<string, unknown>>(
  reply: T,
  targetPath: string,
) {
  const { queryReceipt, coverage, ...results } = reply;
  return {
    queryReceipt,
    ...results,
    coverage: semanticMapCoverageSummary(coverage),
    details: {
      tool: "get_codex_security_semantic_map_status",
      arguments: { targetPath, inventoryId: reply.inventoryId },
    },
  };
}
