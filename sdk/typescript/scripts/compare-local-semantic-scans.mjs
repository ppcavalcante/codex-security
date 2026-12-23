// Maintainer experiment helper, not a public CLI command. Outputs stay local.
import { createReadStream } from "node:fs";
import { readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { homedir } from "node:os";
import {
  semanticMapQueryReceipts,
  semanticMapReviewMetrics,
  semanticMapContextTiming,
} from "./semantic-map-review-metrics.mjs";

const [enhancedFile, baselineFile, outputFile] = process.argv.slice(2);
if (!enhancedFile || !baselineFile || !outputFile)
  throw new Error(
    "Supply enhanced run JSON, baseline run JSON, and output JSON paths.",
  );
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const millis = (value) => Date.parse(value);
const seconds = (start, end) =>
  Number.isFinite(start) && Number.isFinite(end)
    ? Math.round((end - start) * 1000) / 1e6
    : null;
const fields = [
  "input_tokens",
  "cached_input_tokens",
  "cache_write_input_tokens",
  "output_tokens",
  "reasoning_output_tokens",
  "total_tokens",
];
const sum = (rows) =>
  Object.fromEntries(
    fields.map((key) => [
      key,
      rows.reduce((total, row) => total + row[key], 0),
    ]),
  );
const count = (values) =>
  Object.fromEntries(
    [...new Set(values)].map((value) => [
      value,
      values.filter((item) => item === value).length,
    ]),
  );
const tokens = (raw) => ({
  ...raw,
  uncached_input_tokens:
    raw.input_tokens - raw.cached_input_tokens - raw.cache_write_input_tokens,
  cached_input_fraction: raw.input_tokens
    ? raw.cached_input_tokens / raw.input_tokens
    : null,
});

async function* lines(path) {
  const stream = createReadStream(path);
  const reader = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of reader) if (line.trim()) yield JSON.parse(line);
  } finally {
    reader.close();
    stream.destroy();
  }
}
async function metadata(path) {
  for await (const event of lines(path))
    return event.type === "session_meta" ? event.payload : undefined;
}
const parentId = (meta) =>
  meta.source?.subagent?.thread_spawn?.parent_thread_id ??
  meta.parent_thread_id ??
  meta.forked_from_id;

async function sessionFiles() {
  const roots = [join(homedir(), ".codex"), process.env.CODEX_HOME].filter(
    Boolean,
  );
  const files = new Set();
  async function walk(path) {
    let entries;
    try {
      entries = await readdir(path, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      const file = join(path, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile() && entry.name.endsWith(".jsonl"))
        files.add(await realpath(file));
    }
  }
  for (const root of roots)
    for (const directory of ["sessions", "archived_sessions"])
      await walk(join(root, directory));
  return [...files];
}

async function runMetrics(path, files) {
  const info = await json(path);
  const scanDir = info.scanDir ?? dirname(info.completion.manifestPath);
  let manifest;
  try {
    manifest = await json(join(scanDir, "scan-manifest.json"));
  } catch (error) {
    if (error.code === "ENOENT")
      return { status: "pending", scanId: info.scanId };
    throw error;
  }
  const scan = manifest.scan;
  if (!scan.completedAt || !scan.status)
    return { status: "pending", scanId: info.scanId };
  const ownerId = info.modelThreadId;
  const ownerFile = files.find((file) => file.includes(ownerId));
  if (!ownerFile) throw new Error(`Session log unavailable for ${ownerId}`);
  const ownerEvents = [];
  for await (const event of lines(ownerFile)) ownerEvents.push(event);
  const ownerMeta = ownerEvents.find(
    (event) => event.type === "session_meta",
  ).payload;
  const windows = [];
  for (const event of ownerEvents) {
    if (event.type !== "event_msg") continue;
    const payload = event.payload;
    if (payload.type === "task_started")
      windows.push({ id: payload.turn_id, start: millis(event.timestamp) });
    if (
      ["task_complete", "task_cancelled", "turn_aborted"].includes(payload.type)
    ) {
      const window = windows.findLast((item) => item.id === payload.turn_id);
      if (window) window.end = millis(event.timestamp);
    }
  }
  const scanStart = millis(scan.startedAt),
    scanEnd = millis(scan.completedAt);
  const selected = windows.filter(
    (item) => item.start <= scanEnd && (item.end ?? Infinity) >= scanStart,
  );
  if (!selected.length || selected.some((item) => !item.end))
    throw new Error(`Scan owner turn boundary incomplete for ${info.scanId}`);
  const start = Math.min(...selected.map((item) => item.start)),
    end = Math.max(...selected.map((item) => item.end));
  const ownerTurns = new Set(selected.map((item) => item.id));
  const sessions = [{ path: ownerFile, meta: ownerMeta }];
  const ids = new Set([ownerId]);
  // Only inspect other logs' identity metadata to discover descendants of this run.
  const candidates = [];
  for (const file of files) {
    if (file === ownerFile) continue;
    const meta = await metadata(file);
    if (
      meta &&
      millis(meta.timestamp) >= start &&
      millis(meta.timestamp) <= end
    )
      candidates.push({ path: file, meta });
  }
  let added;
  do {
    added = false;
    for (const entry of candidates)
      if (!ids.has(entry.meta.id) && ids.has(parentId(entry.meta))) {
        ids.add(entry.meta.id);
        sessions.push(entry);
        added = true;
      }
  } while (added);

  const responseIds = new Set(),
    warnings = [];
  const sessionMetrics = [],
    calls = [],
    outputs = [],
    queryReceipts = new Map();
  for (const session of sessions) {
    const receipts = [],
      names = [],
      pending = new Map(),
      spans = [],
      turnCounters = new Map(),
      efforts = new Set();
    let toolBytes = 0;
    const events = session.path === ownerFile ? ownerEvents : [];
    if (session.path !== ownerFile)
      for await (const event of lines(session.path)) events.push(event);
    const inScope = (event) => {
      const time = millis(event.timestamp);
      return time >= start && time <= end;
    };
    let currentTurn;
    for (const event of events) {
      const payload = event.payload ?? {};
      if (event.type === "event_msg" && payload.type === "task_started")
        currentTurn = payload.turn_id;
      if (!inScope(event)) continue;
      if (
        session.meta.id === ownerId &&
        !ownerTurns.has(payload.turn_id ?? currentTurn)
      )
        continue;
      if (event.type === "turn_context") {
        const effort =
          payload.effort ??
          payload.model_reasoning_effort ??
          payload.reasoning_effort;
        if (typeof effort === "string") efforts.add(effort);
      }
      if (
        event.type === "token_usage_record" &&
        payload.thread_id === session.meta.id &&
        !responseIds.has(payload.response_id)
      ) {
        if (
          !payload.response_id ||
          fields.some((key) => !Number.isSafeInteger(payload.usage?.[key]))
        ) {
          warnings.push(`Incomplete usage receipt in ${session.meta.id}`);
          continue;
        }
        responseIds.add(payload.response_id);
        receipts.push({
          ...payload.usage,
          model: payload.model,
          turnId: payload.turn_id,
        });
        if (
          fields.every((key) =>
            Number.isSafeInteger(payload.turn_token_usage?.[key]),
          )
        )
          turnCounters.set(payload.turn_id, payload.turn_token_usage);
      }
      if (event.type !== "response_item") continue;
      if (["function_call", "custom_tool_call"].includes(payload.type)) {
        pending.set(payload.call_id, {
          name: payload.name,
          start: millis(event.timestamp),
        });
        names.push(payload.name);
        calls.push({
          callId: payload.call_id,
          threadId: session.meta.id,
          time: millis(event.timestamp),
          name: payload.name,
          input: payload.input ?? payload.arguments ?? "",
        });
      }
      if (
        ["function_call_output", "custom_tool_call_output"].includes(
          payload.type,
        )
      ) {
        for (const receipt of semanticMapQueryReceipts(payload.output))
          queryReceipts.set(receipt.id, {
            ...receipt,
            threadId: session.meta.id,
          });
        const output =
          typeof payload.output === "string"
            ? payload.output
            : JSON.stringify(payload.output);
        toolBytes += Buffer.byteLength(output ?? "");
        outputs.push({
          callId: payload.call_id,
          threadId: session.meta.id,
          time: millis(event.timestamp),
          output,
        });
        const call = pending.get(payload.call_id);
        if (call)
          spans.push({
            name: call.name,
            seconds: seconds(call.start, millis(event.timestamp)),
          });
      }
    }
    const raw = sum(receipts);
    let turnCountersMatch = turnCounters.size > 0;
    for (const turn of new Set(receipts.map((receipt) => receipt.turnId))) {
      if (!turnCounters.has(turn)) {
        turnCountersMatch = false;
        warnings.push(
          `Native turn counter unavailable in ${session.meta.id}/${turn}`,
        );
      }
    }
    for (const [turn, counter] of turnCounters) {
      const observed = sum(
        receipts.filter((receipt) => receipt.turnId === turn),
      );
      if (fields.some((key) => observed[key] !== counter[key])) {
        turnCountersMatch = false;
        warnings.push(
          `Response receipts disagree with the native turn counter in ${session.meta.id}/${turn}`,
        );
      }
    }
    sessionMetrics.push({
      threadId: session.meta.id,
      parentThreadId: parentId(session.meta) ?? null,
      owner: session.meta.id === ownerId,
      sessionFile: session.path,
      responseCount: receipts.length,
      models: [...new Set(receipts.map((item) => item.model))],
      reasoningEfforts: [...efforts],
      nativeTurnCountersMatchReceipts: turnCountersMatch,
      semanticMapQueryReceiptCount: [...queryReceipts.values()].filter(
        (receipt) => receipt.threadId === session.meta.id,
      ).length,
      tokens: tokens(raw),
      peakRequestInputTokens: receipts.length
        ? Math.max(...receipts.map((item) => item.input_tokens))
        : null,
      topLevelToolCalls: names.length,
      toolCallsByName: count(names),
      toolOutputUtf8Bytes: toolBytes,
      toolRoundTripSecondsSummed: spans.reduce(
        (total, item) => total + item.seconds,
        0,
      ),
    });
    if (!receipts.length)
      warnings.push(
        `No owned per-response usage receipts in ${session.meta.id}`,
      );
  }
  const findings = await json(join(scanDir, "findings.json"));
  const mapping = scan.extensions?.semanticMap;
  const contextTiming = mapping
    ? semanticMapContextTiming(calls, outputs)
    : null;
  const allTokens = tokens(sum(sessionMetrics.map((item) => item.tokens)));
  const paths = scan.scope?.artifactsReviewed ?? [];
  const artifactSizes = {};
  for (const file of ["scan-manifest.json", "findings.json", "report.md"])
    artifactSizes[file] = (await stat(join(scanDir, file))).size;
  return {
    status: scan.status,
    scanId: scan.id,
    sourceCommit: info.commit ?? info.targetCommit,
    targetPath: info.targetPath,
    pluginVersion: info.pluginVersion ?? info.baselinePluginVersion,
    baselineSourceCommit: info.baselineSourceCommit ?? null,
    cliVersion: ownerMeta.cli_version,
    scanDirectory: scanDir,
    ownerThreadId: ownerId,
    includedOwnerTurnIds: [...ownerTurns],
    excludedLaterOwnerTurns: windows.filter((item) => item.start > end).length,
    wallTime: {
      agentTaskStartedAt: new Date(start).toISOString(),
      agentTaskCompletedAt: new Date(end).toISOString(),
      agentTaskSeconds: seconds(start, end),
      registeredScanSeconds: seconds(scanStart, scanEnd),
      preparationContextRoundTripSeconds: contextTiming?.seconds ?? null,
    },
    usage: {
      measurement:
        "owned per-response token_usage_record receipts, deduplicated by response_id",
      completeness: warnings.length
        ? "partial: inspect warnings"
        : "owned receipts recovered for parent and all discovered reviewers",
      parent: sessionMetrics.find((item) => item.owner)?.tokens,
      reviewers: tokens(
        sum(
          sessionMetrics
            .filter((item) => !item.owner)
            .map((item) => item.tokens),
        ),
      ),
      total: allTokens,
      responseCount: responseIds.size,
      reviewerThreadCount: sessions.length - 1,
      peakRequestInputTokens: Math.max(
        ...sessionMetrics.map((item) => item.peakRequestInputTokens ?? 0),
      ),
      usdCost: null,
      usdCostReason:
        "No verified billed per-token tariff for this account/model.",
    },
    tools: {
      topLevelCalls: sessionMetrics.reduce(
        (total, item) => total + item.topLevelToolCalls,
        0,
      ),
      outputUtf8Bytes: sessionMetrics.reduce(
        (total, item) => total + item.toolOutputUtf8Bytes,
        0,
      ),
      wrapperCounts: count(calls.map((call) => call.name)),
    },
    review: {
      findingCount: findings.findings.length,
      severityCounts: count(
        findings.findings.map((item) => item.severity?.level),
      ),
      declaredReviewedArtifacts: paths,
      declaredReviewedArtifactEntries: paths.length,
      declaredDeferredCount: scan.review?.deferredCount ?? null,
      limitations: scan.scope?.limitations ?? [],
      findings: findings.findings.map((item) => ({
        title: item.title,
        severity: item.severity?.level,
        cwes: item.taxonomy?.cwe ?? [],
        locations: item.locations,
        confidence: item.confidence,
      })),
    },
    mapping: mapping
      ? {
          enabled: true,
          status: mapping.status,
          preparationStartedAt: mapping.preparationStartedAt ?? null,
          preparationCompletedAt: mapping.preparationCompletedAt ?? null,
          preparationSeconds: seconds(
            millis(mapping.preparationStartedAt),
            millis(mapping.preparationCompletedAt),
          ),
          reused: mapping.reused ?? null,
          mode: mapping.coverage?.mode,
          inventoryId: mapping.inventoryId,
          freshness: mapping.freshness,
          points: mapping.pointCount,
          supportedFiles: mapping.coverage?.supportedFiles,
          compilerOverlayRules: mapping.coverage?.compiler?.overlayRules,
          contextToolOutputUtf8Bytes: contextTiming?.outputUtf8Bytes ?? null,
        }
      : { enabled: false },
    mappingReview: semanticMapReviewMetrics(
      scan.extensions?.semanticMapReview,
      [...queryReceipts.values()],
      findings.findings,
    ),
    artifactBytes: artifactSizes,
    sessions: sessionMetrics,
    warnings,
  };
}

const files = await sessionFiles();
const enhanced = await runMetrics(enhancedFile, files),
  baseline = await runMetrics(baselineFile, files);
const delta = (before, after) => ({
  baseline: before,
  enhanced: after,
  difference:
    typeof before === "number" && typeof after === "number"
      ? after - before
      : null,
  percentChange:
    typeof before === "number" && typeof after === "number" && before !== 0
      ? ((after - before) / before) * 100
      : null,
});
const deltas =
  enhanced.usage && baseline.usage
    ? {
        agentTaskSeconds: delta(
          baseline.wallTime.agentTaskSeconds,
          enhanced.wallTime.agentTaskSeconds,
        ),
        registeredScanSeconds: delta(
          baseline.wallTime.registeredScanSeconds,
          enhanced.wallTime.registeredScanSeconds,
        ),
        uncachedInputTokens: delta(
          baseline.usage.total.uncached_input_tokens,
          enhanced.usage.total.uncached_input_tokens,
        ),
        cachedInputTokens: delta(
          baseline.usage.total.cached_input_tokens,
          enhanced.usage.total.cached_input_tokens,
        ),
        outputTokens: delta(
          baseline.usage.total.output_tokens,
          enhanced.usage.total.output_tokens,
        ),
        totalTokens: delta(
          baseline.usage.total.total_tokens,
          enhanced.usage.total.total_tokens,
        ),
        responseCount: delta(
          baseline.usage.responseCount,
          enhanced.usage.responseCount,
        ),
      }
    : null;
const result = {
  schemaVersion: 1,
  measuredAt: new Date().toISOString(),
  methodology: [
    "One run per variant: exploratory comparison, not a causal or statistically significant benchmark.",
    "Match source commit, model/effort, plugin base version, native CLI, scope, source-only rules, and audit focus.",
    "Baseline uses a clean source copy and a fresh conversation, with no supplied findings or enhanced tools.",
    "Count original scan-owner turns and their descendant reviewers; exclude later follow-up turns.",
    "Count owned per-response receipts only; reasoning tokens are included in output tokens, never added twice.",
    "Include parent and reviewer usage separately and together. Tokens are API workload, not unique source tokens or an invoice.",
    "Tool metrics count top-level Codex orchestration calls; exec/wait wrappers can contain multiple inner operations.",
    "Declared reviewed artifacts are model coverage claims, not measured line coverage. Mapped files do not count as reviewed files.",
    "Provider prompt-cache state and model sampling are uncontrolled; report cached and uncached input separately.",
    "Preparation time is the logged context-call round trip, including asynchronous waits, when recoverable.",
  ],
  runs: { enhanced, baseline },
  deltas,
};
await writeFile(resolve(outputFile), JSON.stringify(result, null, 2) + "\n");
console.log(
  JSON.stringify(
    {
      output: resolve(outputFile),
      enhanced: {
        status: enhanced.status,
        taskSeconds: enhanced.wallTime?.agentTaskSeconds,
        tokens: enhanced.usage?.total,
      },
      baseline: {
        status: baseline.status,
        taskSeconds: baseline.wallTime?.agentTaskSeconds,
        tokens: baseline.usage?.total,
      },
    },
    null,
    2,
  ),
);
