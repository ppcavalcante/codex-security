import {
  createScanArtifactContext,
  type RunArtifactWorkbench,
} from "../artifact-context.js";
import { recordCodexSecurityScanDraftViaWorkbench } from "../artifact-scan-draft.js";
import { inheritedToolPaths } from "../helpers/inventory-git.js";
import { runHelperWithInput } from "../run-helper.js";
import { CodexSdkWorkerExecutor, environmentVariable } from "./executor.js";
import type { DeepWorkerParentSandbox } from "./parent-sandbox.js";
import type { DeepScanParentTurn } from "./permission-profile-preflight.js";
import {
  DeepScanCoordinatorRegistry,
  startOrJoinDeepScanCoordinator,
} from "./registry.js";
import type { WorkbenchDeepScanStore } from "./store.js";
import type { DeepScanLogger, DeepScanRunState } from "./types.js";
import type { CoordinatorOptions } from "./coordinator.js";
import { prepareSemanticMapWorkflow } from "../semantic-maps/workflow.js";
import { statePath } from "../workbench/state-path.js";
import { join } from "node:path";

/** Shared execution behind the SDK engine and the plugin's MCP adapter. */
export function startDeepScanEngine(options: {
  run: DeepScanRunState;
  store: WorkbenchDeepScanStore;
  registry: DeepScanCoordinatorRegistry;
  runWorkbench: RunArtifactWorkbench;
  pluginRoot: string;
  parentSandbox: DeepWorkerParentSandbox;
  parentTurn?: DeepScanParentTurn;
  threadId: string;
  handoffClaimToken?: string;
  model?: string;
  reasoningEffort?: string;
  log?: DeepScanLogger;
  onStart?: CoordinatorOptions["onStart"];
}) {
  const { run, runWorkbench, pluginRoot, threadId, handoffClaimToken } =
    options;
  return startOrJoinDeepScanCoordinator({
    run,
    registry: options.registry,
    options: {
      store: options.store,
      executor: new CodexSdkWorkerExecutor({
        model: options.model,
        reasoningEffort: options.reasoningEffort,
        serviceTier: run.serviceTier,
        deepScanConfig: run.config,
        semanticMapInstructions: async (signal, environment) => {
          const workflowStateDirectory = statePath(pluginRoot).stateDirectory;
          const workerHome = environmentVariable(
            environment,
            "CODEX_HOME",
            process.platform,
          );
          const selectedState =
            environmentVariable(
              environment,
              "CODEX_SECURITY_STATE_DIR",
              process.platform,
            ) ||
            (workerHome
              ? join(workerHome, "state/plugins/codex-security")
              : undefined);
          const semanticMap = await prepareSemanticMapWorkflow({
            pluginRoot,
            targetPath: run.targetPath,
            workflowId: run.scanId,
            paths: [...(run.includePaths ?? [run.scope])],
            excludePaths: [...(run.excludePaths ?? [])],
            stateDirectory: selectedState ?? workflowStateDirectory,
            workflowStateDirectory,
            environment,
            signal,
            execution: "background",
          });
          return semanticMap.instructions;
        },
        parentSandbox: options.parentSandbox,
        parentTurn: options.parentTurn,
        artifactContext: {
          pluginRoot,
          repoRoot: run.targetPath,
          scanId: run.scanId,
          scope: run.scope,
          includePaths: run.includePaths,
          excludePaths: run.excludePaths,
          filePaths: run.filePaths,
        },
      }),
      pluginRoot,
      log: options.log,
      onStart: options.onStart,
      handoffClaimToken,
      threadId,
      checkFreshTarget,
      onComplete: async (draft, signal, publication) => {
        const context = await createScanArtifactContext(
          run.scanId,
          runWorkbench,
          {
            requireRunning: true,
            handoffClaimToken,
            pluginRoot,
          },
        );
        await recordCodexSecurityScanDraftViaWorkbench(
          context,
          {
            ...draft,
            ...(handoffClaimToken === undefined ? {} : { handoffClaimToken }),
          },
          runWorkbench,
          signal,
          publication,
        );
      },
      onStopped: async (stopped) => {
        await options.store.preserveResults({
          scanId: stopped.scanId,
          threadId,
          claimToken: handoffClaimToken,
          coordinatorGeneration: stopped.coordinatorGeneration,
        });
      },
    },
  });
}

export async function checkFreshTarget(
  run: DeepScanRunState,
  signal: AbortSignal,
  workbenchDatabasePath?: string,
): Promise<void> {
  if (signal.aborted) return;
  const input = JSON.stringify({
    targetPath: run.targetPath,
    includePaths: run.includePaths ?? [run.scope],
    filePaths: run.filePaths ?? [],
    excludePaths: run.excludePaths,
    workbenchDatabasePath,
  });
  const label = "Deep Scan target check";
  try {
    // A filesystem call can stall on an unavailable mount. Keep the check killable.
    const result = await runHelperWithInput(
      process.execPath,
      [__filename, "--check-deep-scan-target"],
      input,
      label,
      signal,
      // Match inventory's Git settings and loader paths without Node startup overrides.
      inheritedToolPaths([
        "USERPROFILE",
        "SystemRoot",
        "ProgramFiles",
        "GIT_CONFIG_NOSYSTEM",
        "GIT_CONFIG_COUNT",
        "CODEX_SECURITY_GIT",
      ]),
    );
    if (result !== "ok" && !signal.aborted)
      throw new Error("Missing Deep Scan target check result.");
  } catch (error) {
    // Cancellation and elapsed discovery budgets are finalized by the coordinator.
    if (!signal.aborted) throw error;
  }
}
