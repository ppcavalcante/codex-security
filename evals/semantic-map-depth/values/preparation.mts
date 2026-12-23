import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { startMcpClient } from "../../../plugins/codex-security/mcp-app/tests/support/mcp-client.ts";

/** Prepare a fresh inventory using the exact frozen installed payload. */
export async function prepareCondition(run: any, output: string) {
  const config = JSON.parse(await readFile(join(run.pluginRoot, ".mcp.json"), "utf8"))
    .mcpServers["codex-security"];
  const record: any = { slot: run.slot, pluginVersion: run.version,
    startedUtc: new Date().toISOString(), status: "preparing",
    selectionPaths: run.selectionPaths ?? null };
  const save = () => writeFile(output, JSON.stringify(record, null, 2) + "\n");
  await save();
  const started = performance.now();
  const client = await startMcpClient({ command: join(run.pluginRoot, config.command),
    args: config.args, cwd: run.pluginRoot,
    env: { ...process.env, ...config.env, ...run.environment } }, "value study preparation");
  try {
    const response = await client.callTool({ name: "build_codex_security_semantic_map",
      arguments: { targetPath: run.targetPath,
        maps: ["go", "javascript", "python", "java", "php"],
        ...(run.selectionPaths ? { paths: run.selectionPaths } : {}) } },
      undefined, { timeout: config.tool_timeout_sec * 1000 });
    assert.notEqual(response.isError, true, JSON.stringify(response.content));
    const built: any = response.structuredContent;
    const inventory = JSON.parse(await readFile(join(run.stateDirectory, "semantic-maps",
      built.inventoryId, "inventory.json"), "utf8"));
    Object.assign(record, { status: "completed", inventoryId: built.inventoryId,
      coverage: inventory.coverage, reply: built,
      byLanguage: Object.fromEntries(["go", "javascript", "python", "java", "php"].map(language => {
        const bindings = (inventory.callBindings ?? []).filter((r: any) => r.language === language);
        return [language, { callBindings: bindings.length,
          bound: bindings.filter((r: any) => r.status === "bound").length,
          partial: bindings.filter((r: any) => r.status === "partial").length,
          unresolved: bindings.filter((r: any) => r.status === "unresolved").length,
          valueSites: (inventory.valueSites ?? []).filter((r: any) => r.language === language).length }];
      })) });
  } catch (error) {
    Object.assign(record, { status: "incomplete-preparation", error: String(error) });
    throw error;
  } finally {
    record.completedUtc = new Date().toISOString();
    record.wallSeconds = (performance.now() - started) / 1000;
    await save();
    await client.close();
  }
  return record;
}
