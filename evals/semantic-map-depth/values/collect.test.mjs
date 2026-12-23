import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { collectActorUsage } from "./collect.mjs";

const at = "2026-01-01T00:00:01.000Z";
const usage = { input_tokens: 10, cached_input_tokens: 3, cache_write_input_tokens: 0,
  output_tokens: 4, reasoning_output_tokens: 1, total_tokens: 14 };

test("failed actor retains only owned costs and no task/tool receipts", async () => {
  const home = await mkdtemp(join(tmpdir(), "value-study-usage-"));
  try {
    await mkdir(join(home, "sessions"));
    const rows = [
      { type: "session_meta", payload: { id: "owned" } },
      { timestamp: at, type: "turn_context", payload: { model: "provider/model", effort: "future" } },
      { timestamp: at, type: "token_usage_record", payload: { thread_id: "owned",
        response_id: "response", turn_id: "turn", usage, turn_token_usage: usage } },
      { timestamp: at, type: "response_item", payload: { type: "custom_tool_call",
        call_id: "not-collected", name: "exec" } },
    ];
    await writeFile(join(home, "sessions", "rollout-owned.jsonl"), rows.map(JSON.stringify).join("\n"));
    await writeFile(join(home, "sessions", "rollout-other.jsonl"), "not an owned session");
    const result = await collectActorUsage(home, { threadId: "owned", status: "incomplete-reported",
      startedUtc: "2026-01-01T00:00:00.000Z", completedUtc: "2026-01-01T00:00:02.000Z" });
    assert.equal(result.tokens.total_tokens, 14);
    assert.equal(result.tokens.reasoning_output_tokens, 1);
    assert.equal(result.topLevelToolCalls, null);
    assert.equal(result.observedQueryReceipts, null);
    assert.equal(result.turnCrossChecks[0].matches, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("session metadata must match the actor even if its filename matches", async () => {
  const home = await mkdtemp(join(tmpdir(), "value-study-owner-"));
  try {
    await mkdir(join(home, "sessions"));
    await writeFile(join(home, "sessions", "rollout-owned.jsonl"), JSON.stringify({
      type: "session_meta", payload: { id: "different" },
    }));
    await assert.rejects(collectActorUsage(home, { threadId: "owned", status: "incomplete-reported",
      startedUtc: "2026-01-01T00:00:00.000Z", completedUtc: "2026-01-01T00:00:02.000Z" }),
    /does not match/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
