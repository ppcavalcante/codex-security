import assert from "node:assert/strict";
import { readFile, readdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { measureDepthRun } from "../measure.mjs";
import { nativeBindingEvidence } from "../holdout/transport.mjs";

async function ownedSessionFiles(directory, threadId) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await ownedSessionFiles(path, threadId));
    else if (entry.isFile() && entry.name.endsWith(`${threadId}.jsonl`)) {
      found.push(await realpath(path));
    }
  }
  return [...new Set(found)];
}

/** Preserve failed-actor costs too, without inspecting failed task/tool content. */
export async function collectActorUsage(accountHome, execution) {
  assert.ok(execution.threadId && execution.completedUtc);
  const files = await ownedSessionFiles(join(accountHome, "sessions"), execution.threadId);
  assert.equal(files.length, 1, "Expected exactly one owned session");
  const events = (await readFile(files[0], "utf8")).split("\n").filter(Boolean).map(JSON.parse);
  const completed = execution.status === "completed";
  const metrics = measureDepthRun({ threadId: execution.threadId,
    startedAt: execution.startedUtc, completedAt: execution.completedUtc,
    events: completed ? events : events.filter(event =>
      ["session_meta", "turn_context", "token_usage_record", "event_msg"].includes(event.type)),
    includeToolEvidence: completed });
  return { ...metrics, nativeBindings: completed ? nativeBindingEvidence(events, execution) : null,
    sessionFile: files[0], cliTerminalEvents: execution.terminalEvents,
    status: execution.status };
}
