import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { watch } from "node:fs";
import { startMcpClient } from "./support/mcp-client.ts";
import { installedPlugin, serverPath } from "./support/commands.ts";
import { artifactFixture, owner } from "./artifact-server-fixture.ts";

const root = await realpath(
  await mkdtemp(path.join(tmpdir(), "semantic-mcp-")),
);
after(() => rm(root, { recursive: true, force: true }));
const repo = path.join(root, "repo"),
  state = path.join(root, "state"),
  output = path.join(root, "output");
await mkdir(repo);
await mkdir(output);
const source =
  'package main\nimport ("os"; "os/exec")\nfunc handler(){exec.Command(os.Getenv("TASK")).Run()}\n';
await writeFile(path.join(repo, "main.go"), source);
await writeFile(
  path.join(repo, "other.go"),
  source.replace("handler", "other"),
);
const scope = path.join(root, "scope.json");
await writeFile(
  scope,
  JSON.stringify({
    paths: ["main.go"],
    filePaths: ["main.go"],
    excludePaths: [],
  }),
);
async function connect(
  worker = false,
  privateState = state,
  workerScope = scope,
  environment: NodeJS.ProcessEnv = {},
) {
  return startMcpClient(
    {
      command: process.execPath,
      args: [serverPath, ...(worker ? ["--artifact-writer"] : []), "--stdio"],
      cwd: root,
      env: {
        ...process.env,
        ...environment,
        CODEX_SECURITY_PLUGIN_ROOT: installedPlugin,
        CODEX_SECURITY_STATE_DIR: privateState,
        ...(worker
          ? {
              CODEX_SECURITY_ARTIFACT_ROOT: output,
              CODEX_SECURITY_REPO_ROOT: repo,
              CODEX_SECURITY_ARTIFACT_LAYOUT: "worker",
              CODEX_SECURITY_SCAN_ID: randomUUID(),
              CODEX_SECURITY_INCLUDE_PATHS_FILE: workerScope,
            }
          : {}),
      } as Record<string, string>,
    },
    "semantic-map-integration",
  );
}
const statusName = "get_codex_security_semantic_map_status",
  buildName = "build_codex_security_semantic_map",
  queryName = "query_codex_security_semantic_map";

test("stock PHP parser limitations retain captured source across worker restarts", async (t) => {
  const privateState = path.join(root, "php-property-callable-state");
  const parent = await connect(false, privateState);
  const files = {
    "property-mixed.php":
      "<?php\nfunction property_mixed($object, $value) {\n  call_user_func($value);\n  ($object->callback)($value);\n  (($object->callback))();\n  ($object->callback)(...$value);\n  $object->callback($value);\n}\n",
    "property-only.php":
      "<?php\n// UTF-8 before the calls: éλ\nfunction property_only($object, $value) {\n  ($object->callback)($value);\n  (($object->callback))();\n  ($object->callback)(...$value);\n}\n",
  };
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Native pinned Opengrep is not installed on PATH.");
      return;
    }
    for (const [file, text] of Object.entries(files))
      await writeFile(path.join(repo, file), text);
    const built = await call(parent, buildName, {
      targetPath: repo,
      paths: Object.keys(files),
    });
    const named = await call(parent, queryName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
      path: "property-mixed.php",
    });
    const apiPoints = named.results.filter(
      (point: any) => point.labels.api === "standard.call_user_func",
    );
    // Stock parsing invents this API identity for some grouped property calls.
    // Retain the engine evidence and its limitation rather than filtering it.
    assert.deepEqual(
      apiPoints
        .map((point: any) => point.where.line)
        .sort((a: number, b: number) => a - b),
      [3, 4, 6],
    );
    for (const [file, text] of Object.entries(files)) {
      const options = {
        targetPath: repo,
        inventoryId: built.inventoryId,
        kind: "resolutions",
        path: file,
        function:
          file === "property-mixed.php" ? "property_mixed" : "property_only",
        includeControls: true,
      };
      const verify = (reply: Record<string, any>) => {
        const context = [
          ...(reply.functionContexts ?? []),
          ...(reply.resolutionFunctionContexts ?? []),
        ][0];
        assert.ok(context.source.code.includes("$object->callback"));
        assert.equal(
          context.source.fileSha256,
          createHash("sha256").update(text).digest("hex"),
        );
        assert.ok(context.source.code.includes("(($object->callback))()"));
        assert.ok(
          context.source.code.includes("($object->callback)(...$value)"),
        );
        assert.ok(context.callSites.length > 0);
        for (const site of context.callSites) {
          assert.equal(site.source.file, file);
          assert.equal(site.source.fileSha256, context.source.fileSha256);
        }
        assert.ok(
          reply.callSiteLimitations.some((limit: string) =>
            limit.includes("stock PHP parser"),
          ),
        );
      };
      verify(await call(parent, queryName, options));
      const workerScope = path.join(root, `${file}.scope.json`);
      await writeFile(
        workerScope,
        JSON.stringify({ paths: [file], filePaths: [file], excludePaths: [] }),
      );
      for (let restart = 0; restart < 2; restart++) {
        const worker = await connect(true, privateState, workerScope);
        try {
          verify(await call(worker, queryName, options));
        } finally {
          await worker.close();
        }
      }
      assert.equal(await readFile(path.join(repo, file), "utf8"), text);
    }
  } finally {
    for (const file of Object.keys(files))
      await rm(path.join(repo, file), { force: true });
    await parent.close();
  }
});

async function preparationFinished(state: string, id: string) {
  return new Promise<void>((resolve, reject) => {
    const directory = path.join(state, "semantic-maps/preparations");
    const check = async () => {
      try {
        const context = JSON.parse(
          await readFile(path.join(directory, `${id}.json`), "utf8"),
        );
        if (context.status !== "preparing") {
          watcher.close();
          resolve();
        }
      } catch (error) {
        watcher.close();
        reject(error);
      }
    };
    const watcher = watch(directory, () => void check());
    void check();
  });
}
async function call(
  client: Awaited<ReturnType<typeof connect>>,
  name: string,
  args: Record<string, unknown>,
) {
  const result = await client.callTool({ name, arguments: args }, undefined, {
    timeout: 300_000,
  });
  assert.notEqual(result.isError, true, JSON.stringify(result.content));
  return result.structuredContent as Record<string, any>;
}

test("native managed context supplies mapping once alongside plain guidance", async (t) => {
  const { root, repo, state, connect, workbench } = await artifactFixture(t);
  await rm(path.join(repo, "src"), { recursive: true });
  await writeFile(path.join(repo, "notes.txt"), "Synthetic unsupported source");
  const tools = await connect();
  const status = await tools.call(statusName, { targetPath: repo });
  if (!(status.engine as { available: boolean }).available) {
    t.skip("Native pinned Opengrep is not installed on PATH.");
    return;
  }
  const scanDir = path.join(root, "scan");
  await mkdir(scanDir);
  const { scanId } = workbench([
    "register-cli-scan",
    "--repository",
    repo,
    "--scan-dir",
    scanDir,
    "--recipe-json",
    JSON.stringify({
      config: {},
      mode: "standard",
      repository: repo,
      target: { kind: "repository", paths: [] },
    }),
  ]);
  workbench(["set-scan-thread", "--scan-id", scanId, "--thread-id", owner]);
  const context = await tools.call<{
    semanticMap: { status: string; preparationId: string };
    semanticMapGuidance: string;
  }>("get_codex_security_scan_context", { scanId });
  assert.equal(context.semanticMap.status, "preparing");
  assert.ok(context.semanticMap.preparationId);
  assert.match(
    context.semanticMapGuidance,
    /query_codex_security_semantic_map/,
  );
  assert.equal(
    context.semanticMapGuidance.includes(context.semanticMap.preparationId),
    false,
  );
  await preparationFinished(state, context.semanticMap.preparationId);
});

for (const start of [
  "start_codex_security_standard_scan",
  "start_codex_security_prompt_only_scan",
]) {
  test(`${start} prepares mapping before context loading and reuses the authorized source scope`, async (t) => {
    const { repo, state, connect } = await artifactFixture(t);
    await writeFile(path.join(repo, "src/main.go"), source);
    await writeFile(path.join(repo, "other.go"), source);
    const tools = await connect();
    const status = await tools.call(statusName, { targetPath: repo });
    if (!(status.engine as { available: boolean }).available) {
      t.skip("Native pinned Opengrep is not installed on PATH.");
      return;
    }
    const input = {
      targetPath: repo,
      scope: "src",
      ...(start.includes("prompt_only") ? { mode: "standard" } : {}),
    };
    await tools.reject(start, input, /owning Codex thread/, null);
    const launched = await tools.call<{
      handoffClaimToken?: string;
      scan: { scanId: string; handoffClaimToken: string };
      semanticMap: {
        status: string;
        preparationId: string;
        selection: { paths: string[] };
      };
    }>(start, input);
    assert.ok(launched.semanticMap, JSON.stringify(launched.scan));
    assert.equal(launched.semanticMap.status, "preparing");
    assert.deepEqual(launched.semanticMap.selection.paths, ["src"]);
    const startId = launched.semanticMap.preparationId;
    await preparationFinished(state, startId);
    const first = await tools.call<{ inventoryId: string }>(statusName, {
      targetPath: repo,
      preparationId: startId,
    });
    const token = launched.handoffClaimToken ?? launched.scan.handoffClaimToken;
    const context = await tools.call<{
      semanticMap: { preparationId: string };
    }>("get_codex_security_scan_context", {
      scanId: launched.scan.scanId,
      ...(typeof token === "string" ? { handoffClaimToken: token } : {}),
    });
    await preparationFinished(state, context.semanticMap.preparationId);
    const next = await tools.call<{ inventoryId: string }>(statusName, {
      targetPath: repo,
      preparationId: context.semanticMap.preparationId,
    });
    assert.equal(first.inventoryId, next.inventoryId);
    const nav = await tools.call<{
      results: { file: string }[];
      queryReceipt: { query: { view: string } };
    }>(queryName, {
      targetPath: repo,
      inventoryId: first.inventoryId,
      kind: "source-sink",
      view: "navigation",
      includeControls: true,
    });
    assert.equal(nav.queryReceipt.query.view, "navigation");
    assert.ok(nav.results.length > 0);
    assert.ok(nav.results.every((row) => row.file === "src/main.go"));
  });
}

test("managed map lead queries and review checkpoints preserve the investigation through completion", async (t) => {
  const { root, repo, state, connect, workbench } = await artifactFixture(t);
  await rm(path.join(repo, "src"), { recursive: true });
  await writeFile(path.join(repo, "main.go"), source);
  const tools = await connect();
  const status = await tools.call(statusName, { targetPath: repo });
  if (!(status.engine as { available: boolean }).available) {
    t.skip("Native pinned Opengrep is not installed on PATH.");
    return;
  }
  const scanDir = path.join(root, "scan");
  await mkdir(scanDir);
  const { scanId } = workbench([
    "register-cli-scan",
    "--repository",
    repo,
    "--scan-dir",
    scanDir,
    "--recipe-json",
    JSON.stringify({
      config: {},
      mode: "standard",
      repository: repo,
      target: { kind: "repository", paths: [] },
    }),
  ]);
  workbench(["set-scan-thread", "--scan-id", scanId, "--thread-id", owner]);
  const context = await tools.call<{
    semanticMap: {
      status: string;
      preparationId: string;
    };
  }>("get_codex_security_scan_context", { scanId });
  assert.equal(context.semanticMap.status, "preparing");
  await preparationFinished(state, context.semanticMap.preparationId);
  const ready = await tools.call<{ status: string; inventoryId: string }>(
    statusName,
    { targetPath: repo, preparationId: context.semanticMap.preparationId },
  );
  assert.equal(ready.status, "ready");
  const inventoryId = ready.inventoryId;
  const groups = await tools.call<{
    results: { leadId: string; file: string; function: string }[];
  }>(queryName, {
    targetPath: repo,
    preparationId: context.semanticMap.preparationId,
    kind: "source-sink",
    view: "navigation",
    path: "main.go",
  });
  const lead = groups.results.find((row) => row.file === "main.go");
  assert.ok(lead);
  const query = await tools.call<{
    results: { leadId: string; controls: unknown[] }[];
    queryReceipt: {
      id: string;
      leadIds: string[];
      query: { includeControls: boolean };
    };
  }>(queryName, {
    targetPath: repo,
    inventoryId,
    kind: "source-sink",
    path: lead.file,
    function: lead.function,
    includeControls: true,
  });
  assert.ok(query.results.some((row) => row.leadId === lead.leadId));
  assert.ok(query.queryReceipt.leadIds.includes(lead.leadId));
  assert.equal(query.queryReceipt.query.includeControls, true);
  assert.ok(Array.isArray(query.results[0].controls));
  const details = await tools.call<{
    coverage: { diagnostics: string; supportedFiles: number };
  }>(statusName, { targetPath: repo, inventoryId });
  assert.equal(details.coverage.supportedFiles, 1);
  const trail = {
    inventoryId,
    leadId: lead.leadId,
    queryIds: [query.queryReceipt.id],
    evidence: [
      {
        path: "main.go",
        startLine: 3,
        role: "sink",
        explanation:
          "The synthetic handler invokes a command using an environment value.",
      },
    ],
    controls:
      "The fixture has no local guard; environmental control and impact remain unresolved.",
    findingRuleIds: [],
  };
  const reviewState = {
    surfaces: [
      {
        label: "Synthetic command lead",
        disposition: "needs_follow_up",
        notes:
          "Keep the source lead unresolved; this fixture does not establish attacker control.",
        semanticMap: trail,
      },
    ],
    explicitExclusions: [],
    deferred: [],
  };
  const checkpoint = await tools.call<{ assignedSurfaces: { id: string }[] }>(
    "record_codex_security_scan_draft",
    {
      scanId,
      complete: false,
      findings: [],
      threatModel: { summary: "Synthetic source-only mapping integration." },
      reviewState,
    },
  );
  reviewState.surfaces[0] = {
    ...reviewState.surfaces[0],
    ...checkpoint.assignedSurfaces[0],
  };
  await tools.close();
  const resumed = await connect();
  await resumed.call("record_codex_security_scan_draft", {
    scanId,
    complete: true,
    findings: [],
    reviewState,
  });
  await resumed.call("complete_codex_security_scan", { scanId });
  const manifest = JSON.parse(
    await readFile(path.join(scanDir, "scan-manifest.json"), "utf8"),
  );
  assert.equal(manifest.scan.status, "completed");
  const saved = manifest.scan.extensions.semanticMapReview;
  assert.equal(saved.measurement, "reviewer-declared");
  assert.deepEqual(saved.surfaces[0].semanticMap, trail);
  const report = await readFile(path.join(scanDir, "report.md"), "utf8");
  assert.ok(report.includes(query.queryReceipt.id));
  assert.equal(await readFile(path.join(repo, "main.go"), "utf8"), source);
});

test("optional mapping state does not prevent the worker MCP from starting", async () => {
  const blocked = path.join(root, "blocked-state");
  await writeFile(blocked, "not a state directory");
  const client = await connect(true, path.join(blocked, "state"));
  try {
    assert.ok(
      (await client.listTools()).tools.some(
        (tool) => tool.name === "record_codex_security_scan_draft",
      ),
    );
    assert.deepEqual(await client.ping(), {});
  } finally {
    await client.close();
  }
});

test("real pinned engine projects Python, Java, JS, and PHP into function queries", async (t) => {
  const client = await connect();
  try {
    const status = await call(client, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Native pinned Opengrep is not installed on PATH.");
      return;
    }
    const sources = {
      "main.py":
        'import os, subprocess\ndef handler():\n    subprocess.run(os.getenv("TASK"), shell=True)\n',
      "Main.java":
        'class Main { void handler() throws Exception { Runtime runtime = Runtime.getRuntime(); runtime.exec(System.getenv("TASK")); } }\n',
      "main.mjs":
        'import {exec} from "node:child_process";\nconst handler = () => exec(process.env.TASK);\n',
      "main.php": '<?php\nfunction handler() { system($_GET["task"]); }\n',
      "NotYet.cs": "class NotYet {}\n",
    };
    for (const [file, text] of Object.entries(sources))
      await writeFile(path.join(repo, file), text);
    const built = await call(client, buildName, {
      targetPath: repo,
      paths: Object.keys(sources),
      maps: ["python", "java", "javascript", "php"],
    });
    assert.deepEqual(built.coverage.engineErrors, []);
    assert.deepEqual(built.coverage.unsupportedFiles, ["NotYet.cs"]);
    const points = await call(client, queryName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
      limit: 1000,
    });
    for (const file of Object.keys(sources).filter(
      (file) => !file.endsWith(".cs"),
    ))
      assert.ok(
        points.results.some(
          (point: { where: { file: string } }) => point.where.file === file,
        ),
        `No POIs for ${file}`,
      );
    const groups = await call(client, queryName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
      kind: "source-sink",
    });
    for (const file of Object.keys(sources).filter(
      (file) => !file.endsWith(".cs"),
    ))
      assert.ok(
        groups.results.some((group: { file: string }) => group.file === file),
        `No source-sink function for ${file}`,
      );
  } finally {
    await client.close();
  }
});

test("standalone and restarted scoped workers select the bundled compiler revision", async () => {
  const privateState = path.join(root, "revision-state");
  const manifest = JSON.parse(
    await readFile(
      path.join(installedPlugin, "semantic-maps/manifest.json"),
      "utf8",
    ),
  );
  const directory = path.join(privateState, "semantic-maps");
  const revision = path.join(directory, "toolchains", manifest.source.commit);
  await mkdir(revision, { recursive: true });
  const legacy = JSON.stringify({ sourceCommit: "b".repeat(40) });
  await writeFile(path.join(directory, "toolchain.json"), legacy);
  await writeFile(
    path.join(revision, "toolchain.json"),
    JSON.stringify({ sourceCommit: manifest.source.commit }),
  );
  for (const worker of [false, true, true]) {
    const client = await connect(worker, privateState);
    try {
      const status = await call(client, statusName, { targetPath: repo });
      assert.equal(status.mode, "compiler-enrichment-configured");
      assert.equal(
        status.compilerToolchain.sourceCommit,
        manifest.source.commit,
      );
    } finally {
      await client.close();
    }
  }
  assert.equal(
    await readFile(path.join(directory, "toolchain.json"), "utf8"),
    legacy,
  );
});

test("installed MCP exposes semantic tools in standalone and restarted scoped workers", async () => {
  const foreign = path.join(root, "foreign");
  await mkdir(foreign);
  const parent = await connect();
  try {
    const listed = (await parent.listTools()).tools;
    for (const name of [statusName, buildName, queryName]) {
      const tool = listed.find((tool) => tool.name === name);
      assert.ok(tool);
      assert.deepEqual(tool._meta?.ui, { visibility: ["model"] });
    }
    const status = await call(parent, statusName, { targetPath: repo });
    assert.equal(status.artifact.maps.length, 16);
    const manifest = JSON.parse(
      await readFile(
        path.join(installedPlugin, "semantic-maps/manifest.json"),
        "utf8",
      ),
    );
    assert.equal(status.artifact.engine.version, manifest.engine.version);
    assert.equal(status.mode, "pattern-only");
    for (let attempt = 0; attempt < 2; attempt++) {
      const worker = await connect(true);
      try {
        const tools = (await worker.listTools()).tools.map((tool) => tool.name);
        for (const name of [statusName, buildName, queryName])
          assert.ok(tools.includes(name));
        const rejected = await worker.callTool({
          name: statusName,
          arguments: { targetPath: foreign },
        });
        assert.equal(rejected.isError, true);
        assert.match(JSON.stringify(rejected.content), /coordinator-bound/);
      } finally {
        await worker.close();
      }
    }
  } finally {
    await parent.close();
  }
});

test("built MCP delivers captured JS function source to scoped and restarted workers", async (t) => {
  const privateState = path.join(root, "js-function-state");
  const parent = await connect(false, privateState);
  const file = path.join(repo, "handler.js");
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Native pinned Opengrep is not installed on PATH.");
      return;
    }
    const body = [
      "const fs = require('node:fs');",
      "exports.handle = () => {",
      "  const destination = process.env.DESTINATION;",
      "  if (!destination) return;",
      "  fs.writeFileSync(destination, 'example');",
      "};",
    ].join("\n");
    await writeFile(file, body);
    const jsScope = path.join(root, "js-function-scope.json");
    await writeFile(
      jsScope,
      JSON.stringify({
        paths: ["handler.js"],
        filePaths: ["handler.js"],
        excludePaths: [],
      }),
    );
    const built = await call(parent, buildName, {
      targetPath: repo,
      paths: ["handler.js"],
      maps: ["javascript"],
    });
    const navigation = await call(parent, queryName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
      kind: "source-sink",
      path: "handler.js",
      view: "navigation",
      includeControls: true,
    });
    const lead = navigation.results.find(
      (row: { function: string }) => row.function === "exports.handle",
    );
    assert.ok(lead);
    assert.equal(lead.source, undefined);
    const options = {
      targetPath: repo,
      inventoryId: built.inventoryId,
      kind: "source-sink",
      path: "handler.js",
      function: lead.function,
      includeControls: true,
    };
    const original = await call(parent, queryName, options);
    const captured = original.results[0].source;
    assert.ok(captured.code.includes("if (!destination) return;"));
    assert.equal(captured.startLine, 2);
    assert.equal(captured.endLine, 6);
    assert.equal(original.snapshot, original.queryReceipt.snapshot);
    assert.equal(original.results[0].leadId, lead.leadId);
    await writeFile(file, "// edited after the captured inventory\n");
    for (let restart = 0; restart < 2; restart++) {
      const worker = await connect(true, privateState, jsScope);
      try {
        const historical = await call(worker, queryName, options);
        assert.equal(historical.freshness, "stale");
        assert.deepEqual(historical.results[0].source, captured);
        assert.equal(historical.results[0].leadId, lead.leadId);
      } finally {
        await worker.close();
      }
    }
    const excluded = await connect(true, privateState);
    try {
      const blocked = await call(excluded, queryName, options);
      assert.equal(blocked.results.length, 0);
      assert.equal(JSON.stringify(blocked).includes(captured.code), false);
    } finally {
      await excluded.close();
    }
  } finally {
    await rm(file, { force: true });
    await parent.close();
  }
});

test("real pinned engine scans synthetic source through installed MCP, shared worker queries, and restart", async (t) => {
  const parent = await connect();
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip(
        "Native pinned Opengrep is not installed on PATH; run this test in each release platform lane.",
      );
      return;
    }
    const inventory = await call(parent, buildName, {
      targetPath: repo,
      maps: ["go"],
    });
    assert.equal(inventory.freshness, "current");
    assert.equal(inventory.coverage.engineErrors.length, 0);
    assert.ok(inventory.pointCount > 0);
    const query = await call(parent, queryName, {
      targetPath: repo,
      inventoryId: inventory.inventoryId,
      kind: "source-sink",
    });
    assert.ok(
      query.results.some((group: { file: string }) => group.file === "main.go"),
    );
    for (let attempt = 0; attempt < 2; attempt++) {
      const worker = await connect(true);
      try {
        const shared = await call(worker, queryName, {
          targetPath: repo,
          inventoryId: inventory.inventoryId,
        });
        assert.ok(shared.results.length > 0);
        assert.ok(
          shared.results.every(
            (point: { where: { file: string } }) =>
              point.where.file === "main.go",
          ),
        );
        const review = await call(worker, queryName, {
          targetPath: repo,
          inventoryId: inventory.inventoryId,
          kind: "source-sink",
          view: "navigation",
          includeControls: true,
        });
        assert.ok(review.results.length > 0);
        assert.ok(
          review.results.every(
            (group: { file: string }) => group.file === "main.go",
          ),
        );
        if (attempt === 0) {
          const own = await call(worker, buildName, {
            targetPath: repo,
            maps: ["go"],
            paths: ["."],
          });
          const points = await call(worker, queryName, {
            targetPath: repo,
            inventoryId: own.inventoryId,
          });
          assert.ok(
            points.results.every(
              (point: { where: { file: string } }) =>
                point.where.file === "main.go",
            ),
          );
        }
      } finally {
        await worker.close();
      }
    }
    assert.equal(await readFile(path.join(repo, "main.go"), "utf8"), source);
    await writeFile(path.join(repo, "main.go"), source + "// edited\n");
    const stale = await call(parent, queryName, {
      targetPath: repo,
      inventoryId: inventory.inventoryId,
    });
    assert.equal(stale.freshness, "stale");
    const refreshed = await call(parent, queryName, {
      targetPath: repo,
      kind: "source-sink",
    });
    assert.equal(refreshed.freshness, "current");
    assert.notEqual(refreshed.inventoryId, inventory.inventoryId);
    assert.ok(refreshed.results.length > 0);
    const reused = await call(parent, queryName, { targetPath: repo });
    assert.equal(reused.inventoryId, refreshed.inventoryId);
  } finally {
    await parent.close();
  }
});

test("built MCP keeps Express route and callback source historical and within restarted worker scopes", async (t) => {
  const privateState = path.join(root, "express-route-state");
  const parent = await connect(false, privateState);
  const files = ["routes.js", "handlers.js", "guards.js"];
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Native pinned Opengrep is not installed on PATH.");
      return;
    }
    await writeFile(
      path.join(repo, files[0]),
      "const express = require('express'); const c = require('./handlers'); const auth = require('./guards'); const app = express();\napp.get('/items', auth.requireMember, c.show);\n",
    );
    await writeFile(
      path.join(repo, files[1]),
      "const fs = require('node:fs');\nexports.show = () => { const destination = process.env.DESTINATION; if (destination) fs.writeFileSync(destination, 'example'); };\n",
    );
    await writeFile(
      path.join(repo, files[2]),
      "exports.requireMember = (req,res,next) => { if (!req.user) return res.sendStatus(401); /* MEMBER_GUARD_BODY */ next(); };\n",
    );
    const built = await call(parent, buildName, {
      targetPath: repo,
      paths: files,
      maps: ["javascript", "javascript-ext-express"],
    });
    const options = {
      targetPath: repo,
      inventoryId: built.inventoryId,
      kind: "routes",
      path: "handlers.js",
      function: "exports.show",
    };
    const original = await call(parent, queryName, options);
    assert.equal(original.total, 1);
    assert.equal(original.results[0].source.file, "routes.js");
    assert.ok(
      original.callbackSources.some((source: { code: string }) =>
        source.code.includes("MEMBER_GUARD_BODY"),
      ),
    );
    assert.ok(
      original.queryReceipt.leadIds.includes(original.results[0].leadId),
    );
    const context = await call(parent, queryName, {
      ...options,
      kind: "source-sink",
      includeControls: true,
    });
    assert.ok(context.results[0].routeContexts.length > 0);
    assert.ok(
      context.callbackSources.some((source: { code: string }) =>
        source.code.includes("MEMBER_GUARD_BODY"),
      ),
    );
    const preparationId = randomUUID();
    const broadDetails = await call(parent, statusName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
    });
    const preparationDirectory = path.join(
      privateState,
      "semantic-maps/preparations",
    );
    await mkdir(preparationDirectory, { recursive: true });
    await writeFile(
      path.join(preparationDirectory, `${preparationId}.json`),
      JSON.stringify({
        status: "ready",
        targetPath: repo,
        inventoryId: built.inventoryId,
        seeds: broadDetails.seeds,
      }),
    );
    await writeFile(path.join(repo, "guards.js"), "// changed after capture\n");
    for (const [index, allowed] of [
      ["narrow", ["handlers.js"]],
      ["route-only", ["routes.js", "handlers.js"]],
      ["all", files],
    ] as const) {
      const workerScope = path.join(root, `express-${index}-scope.json`);
      await writeFile(
        workerScope,
        JSON.stringify({
          paths: allowed,
          filePaths: allowed,
          excludePaths: [],
        }),
      );
      for (let restart = 0; restart < 2; restart++) {
        const worker = await connect(true, privateState, workerScope);
        try {
          const details = await call(worker, statusName, {
            targetPath: repo,
            inventoryId: built.inventoryId,
          });
          for (const seed of Object.values(details.seeds) as {
            results: { file: string; registeredRoutes?: number }[];
          }[]) {
            assert.ok(
              seed.results.every((row) =>
                allowed.some((file) => file === row.file),
              ),
            );
            if (index === "narrow")
              assert.ok(seed.results.every((row) => !row.registeredRoutes));
          }
          const ready = await call(worker, statusName, {
            targetPath: repo,
            preparationId,
          });
          for (const seed of Object.values(ready.seeds) as {
            files: { path: string; routedFunctions?: number }[];
          }[]) {
            assert.ok(
              seed.files.every((row) =>
                allowed.some((file) => file === row.path),
              ),
            );
            if (index === "narrow")
              assert.ok(seed.files.every((row) => !row.routedFunctions));
          }
          const result = await call(worker, queryName, options);
          assert.equal(result.freshness, "stale");
          if (index === "narrow") {
            assert.equal(result.results.length, 0);
            const group = await call(worker, queryName, {
              ...options,
              kind: "source-sink",
              includeControls: true,
            });
            assert.equal(group.results[0].routeContexts, undefined);
            assert.equal(group.callbackSources, undefined);
          } else if (index === "route-only") {
            assert.equal(result.results.length, 1);
            assert.equal(result.results[0].callbacks[0].reference, undefined);
            assert.match(result.results[0].callbacks[0].unresolved, /scope/);
            assert.equal(
              JSON.stringify(result).includes("MEMBER_GUARD_BODY"),
              false,
            );
            assert.ok(
              result.callbackSources.every(
                (source: { file: string }) => source.file === "handlers.js",
              ),
            );
          } else {
            assert.deepEqual(result.results[0], original.results[0]);
            assert.deepEqual(result.callbackSources, original.callbackSources);
          }
        } finally {
          await worker.close();
        }
      }
    }
  } finally {
    for (const file of files) await rm(path.join(repo, file), { force: true });
    await parent.close();
  }
});

test("built MCP delivers captured function bodies for every bundled language across scoped worker restarts", async (t) => {
  const privateState = path.join(root, "language-parity-state");
  const parent = await connect(false, privateState);
  const sources: Record<string, string> = {
    "parity.go":
      'package main\nimport ("os"; "os/exec")\nfunc parityHandle(){exec.Command(os.Getenv("TASK")).Run()}\n',
    "parity.py":
      'import os, subprocess\ndef parity_handle():\n    subprocess.run(os.getenv("TASK"), shell=True)\n',
    "Parity.java":
      'class Parity { void handle() throws Exception { Runtime runtime = Runtime.getRuntime(); runtime.exec(System.getenv("TASK")); } }\n',
    "parity.mjs":
      'import {exec} from "node:child_process";\nconst parityHandle = () => exec(process.env.TASK);\n',
    "parity.php":
      '<?php\nfunction parity_handle() { system($_GET["task"]); }\n',
  };
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Native pinned Opengrep is not installed on PATH.");
      return;
    }
    for (const [file, text] of Object.entries(sources))
      await writeFile(path.join(repo, file), text);
    const built = await call(parent, buildName, {
      targetPath: repo,
      paths: Object.keys(sources),
      maps: ["go", "python", "java", "javascript", "php"],
    });
    assert.deepEqual(built.coverage.engineErrors, []);
    assert.equal(built.coverage.languages.length, 5);
    for (const language of built.coverage.languages) {
      assert.equal(language.supportedFiles, 1);
      assert.ok(language.capturedFunctions > 0);
      assert.ok(language.callSyntaxSites > 0);
      assert.equal(language.compilerOverlays, false);
      assert.deepEqual(language.relationshipKinds, []);
    }
    const captured = new Map<
      string,
      {
        options: Record<string, unknown>;
        source: Record<string, any>;
        callSites: unknown[];
      }
    >();
    for (const file of Object.keys(sources)) {
      const navigation = await call(parent, queryName, {
        targetPath: repo,
        inventoryId: built.inventoryId,
        kind: "source-sink",
        path: file,
        view: "navigation",
      });
      assert.ok(navigation.results.length, `No function for ${file}`);
      assert.equal(navigation.results[0].source, undefined);
      const options = {
        targetPath: repo,
        inventoryId: built.inventoryId,
        kind: "source-sink",
        path: file,
        function: navigation.results[0].function,
        includeControls: true,
      };
      const full = await call(parent, queryName, options);
      const body = full.results[0].source;
      assert.ok(body?.code, `No captured body for ${file}`);
      assert.equal(body.file, file);
      assert.ok(sources[file].includes(body.code));
      assert.equal(
        body.fileSha256,
        createHash("sha256").update(sources[file]).digest("hex"),
      );
      assert.equal(body.startColumn, full.results[0].functionColumn);
      assert.equal(full.callSiteAvailability, true);
      const callSites = full.results[0].callSites;
      assert.ok(callSites.length > 0);
      for (const site of callSites) {
        assert.equal(site.source.file, file);
        assert.equal(site.source.fileSha256, body.fileSha256);
        assert.ok(sources[file].includes(site.source.code));
        assert.equal(site.parameterBindings, undefined);
      }
      const ordinary = await call(parent, queryName, {
        ...options,
        includeControls: false,
      });
      assert.equal(ordinary.results[0].callSites, undefined);
      assert.equal(ordinary.results[0].leadId, full.results[0].leadId);
      captured.set(file, { options, source: body, callSites });
    }
    for (const file of Object.keys(sources))
      await writeFile(
        path.join(repo, file),
        sources[file] + "\n// changed after capture\n",
      );
    for (const [file, saved] of captured) {
      const workerScope = path.join(root, `parity-${file}-scope.json`);
      await writeFile(
        workerScope,
        JSON.stringify({ paths: [file], filePaths: [file], excludePaths: [] }),
      );
      for (let restart = 0; restart < 2; restart++) {
        const worker = await connect(true, privateState, workerScope);
        try {
          const historical = await call(worker, queryName, saved.options);
          assert.equal(historical.freshness, "stale");
          assert.deepEqual(historical.results[0].source, saved.source);
          assert.deepEqual(historical.results[0].callSites, saved.callSites);
          const foreign = [...captured.keys()].find((other) => other !== file)!;
          const excluded = await call(worker, queryName, {
            ...saved.options,
            path: foreign,
            function: undefined,
          });
          assert.equal(excluded.results.length, 0);
          assert.equal(excluded.callbackSources, undefined);
          assert.equal(
            JSON.stringify(excluded).includes(JSON.stringify(saved.callSites)),
            false,
          );
        } finally {
          await worker.close();
        }
      }
    }
  } finally {
    for (const file of Object.keys(sources))
      await rm(path.join(repo, file), { force: true });
    await parent.close();
  }
});

test("built MCP retains five-family assignment and return evidence through scoped history", async (t) => {
  const parent = await connect(false, path.join(root, "value-syntax-state"));
  const sources: Record<string, string> = {
    "values.go":
      "package fixture\ntype Box struct { value string }\nfunc keep(value string) string { return value }\nfunc review(box *Box, input string) string { local := keep(input); box.value = keep(local); return keep(box.value) }\n",
    "values.ts":
      "function keep(value: string) { return value; }\nfunction review(box: {value:string}, input:string) { const local = keep(input); box.value = keep(local); return keep(box.value); }\nfunction update(value: string) { value += keep(value); return value; }\n",
    "values.py":
      "def keep(value):\n    return value\ndef review(box, input):\n    local = keep(input)\n    box.value = keep(local)\n    return keep(box.value)\n",
    "Values.java":
      "class Values { String value; static String keep(String value) { return value; } String review(Values box, String input) { String local = keep(input); box.value = keep(local); return keep(box.value); } }\n",
    "values.php":
      "<?php\nfunction keep($value) { return $value; }\nfunction review($box, $input) { $local = keep($input); $box->value = keep($local); return keep($box->value); }\n",
  };
  const support: Record<string, string> = {
    "support-values.go":
      'package fixture\nfunc supportValue() string { return "fixture" }\n',
    "support-values.ts":
      'export function supportValue() { return "fixture"; }\n',
    "support-values.py": 'def supportValue():\n    return "fixture"\n',
    "SupportValues.java":
      'class SupportValues { static String supportValue() { return "fixture"; } }\n',
    "support-values.php":
      '<?php function supportValue() { return "fixture"; }\n',
  };
  try {
    if (
      !(await call(parent, statusName, { targetPath: repo })).engine.available
    ) {
      t.skip("Native pinned Opengrep is not installed on PATH.");
      return;
    }
    for (const [file, text] of Object.entries({ ...sources, ...support }))
      await writeFile(path.join(repo, file), text);
    const built = await call(parent, buildName, {
      targetPath: repo,
      paths: [...Object.keys(sources), ...Object.keys(support)],
      maps: ["go", "javascript", "python", "java", "php"],
    });
    assert.deepEqual(built.coverage.engineErrors, []);
    assert.ok(
      built.coverage.languages.every(
        (language: any) => language.valueSyntaxSites >= 4,
      ),
    );
    for (const file of Object.keys(sources)) {
      const options = {
        targetPath: repo,
        inventoryId: built.inventoryId,
        path: file,
        function: "review",
        kind: "source-sink",
        includeControls: true,
      };
      const full = await call(parent, queryName, options);
      assert.equal(full.captureContext.capturedSourceFileCount, 2);
      assert.equal(full.captureContext.bindingFactsAvailable, false);
      assert.equal(full.captureContext.fileBindings, null);
      assert.equal(full.captureContext.fileListedByCompiler, null);
      assert.equal(full.valueSiteAvailability, true);
      const sites = full.functionContexts[0].valueSites;
      assert.equal(sites.length, 3, file);
      assert.deepEqual(
        sites.map((site: any) => site.kind),
        ["assignment", "assignment", "return"],
      );
      assert.ok(
        sites.every((site: any) => site.callSiteIds.length === 1),
        file,
      );
      assert.ok(sites.every((site: any) => site.bindingIds.length === 0));
      assert.ok(
        sites[1].destination.code.includes(
          file.endsWith("php") ? "->value" : ".value",
        ),
      );
      for (const site of sites) {
        assert.ok(sources[file].includes(site.source.code));
        assert.ok(sources[file].includes(site.value.code));
        assert.equal(
          site.source.fileSha256,
          createHash("sha256").update(sources[file]).digest("hex"),
        );
      }
      const helper = await call(parent, queryName, {
        ...options,
        function: "keep",
      });
      assert.equal(helper.functionContexts[0].valueSites.length, 1);
      assert.equal(helper.functionContexts[0].valueSites[0].kind, "return");
      if (file.endsWith("ts")) {
        const update = await call(parent, queryName, {
          ...options,
          function: "update",
        });
        const compound = update.functionContexts[0].valueSites.find(
          (site: any) => site.source.code.includes("+="),
        );
        assert.ok(compound);
        assert.equal(compound.value, null);
        assert.ok(
          compound.gaps.includes(
            "assignment-destination-and-value-spans-overlap",
          ),
        );
        assert.deepEqual(compound.callSiteIds, []);
        assert.deepEqual(compound.bindingIds, []);
      }
      assert.equal(
        (await call(parent, queryName, { ...options, view: "navigation" }))
          .functionContexts,
        undefined,
      );
      assert.equal(
        (await call(parent, queryName, { ...options, includeControls: false }))
          .functionContexts,
        undefined,
      );
      await writeFile(
        path.join(repo, file),
        sources[file] +
          (file.endsWith("py") ? "\n# changed\n" : "\n// changed\n"),
      );
      const workerScope = path.join(root, `values-${file}-scope.json`);
      await writeFile(
        workerScope,
        JSON.stringify({ paths: [file], filePaths: [file], excludePaths: [] }),
      );
      for (let restart = 0; restart < 2; restart++) {
        const worker = await connect(
          true,
          path.join(root, "value-syntax-state"),
          workerScope,
        );
        try {
          const history = await call(worker, queryName, options);
          assert.equal(history.captureContext.capturedSourceFileCount, 1);
          assert.equal(
            history.captureContext.fileSha256,
            full.captureContext.fileSha256,
          );
          assert.equal(history.freshness, "stale");
          assert.deepEqual(history.functionContexts[0].valueSites, sites);
          const other = Object.keys(sources).find(
            (candidate) => candidate !== file,
          )!;
          const excluded = await call(worker, queryName, {
            ...options,
            path: other,
          });
          assert.equal(excluded.functionContexts, undefined);
          assert.equal(excluded.captureContext, undefined);
          assert.equal(
            JSON.stringify(excluded).includes(sources[other]),
            false,
          );
        } finally {
          await worker.close();
        }
      }
    }
  } finally {
    for (const file of [...Object.keys(sources), ...Object.keys(support)])
      await rm(path.join(repo, file), { force: true });
    await parent.close();
  }
});

test("built Go oracle retains module snapshots and scoped call context across worker restarts", async (t) => {
  const manifest = JSON.parse(
    await readFile(
      path.join(installedPlugin, "semantic-maps/manifest.json"),
      "utf8",
    ),
  );
  const configured = process.env.CODEX_SECURITY_STATE_DIR;
  if (!configured) {
    t.skip(
      "Provision a pinned Go oracle in CODEX_SECURITY_STATE_DIR for this native lane.",
    );
    return;
  }
  let toolchain;
  try {
    toolchain = JSON.parse(
      await readFile(
        path.join(
          configured,
          "semantic-maps/toolchains",
          manifest.source.commit,
          "toolchain.json",
        ),
        "utf8",
      ),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    t.skip("Pinned Go toolchain is not provisioned for this map revision.");
    return;
  }
  if (!toolchain.go) {
    t.skip("No Go oracle is configured.");
    return;
  }
  const privateState = path.join(root, "go-oracle-state"),
    configuration = path.join(
      privateState,
      "semantic-maps/toolchains",
      manifest.source.commit,
    );
  await mkdir(configuration, { recursive: true });
  await writeFile(
    path.join(configuration, "toolchain.json"),
    JSON.stringify(toolchain),
  );
  const environment = {
    GOFLAGS: "-untrusted-target-flag",
    GOWORK: path.join(root, "outside.go.work"),
    GOTOOLCHAIN: "auto",
  };
  const parent = await connect(false, privateState, scope, environment);
  const files = {
    "go.mod": "module example.invalid/depth\n\ngo 1.26\n",
    "oracle_wrapper.go":
      'package main\nfunc OracleWrapper() { OracleTarget("example.txt") }\nfunc OracleFront() { OracleWrapper() }\n',
    "oracle_target.go":
      'package main\nimport "os"\nfunc OracleTarget(destination string) { _ = os.WriteFile(destination, []byte("example"),0600) }\n',
  };
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Pinned Opengrep is not installed.");
      return;
    }
    for (const [file, text] of Object.entries(files))
      await writeFile(path.join(repo, file), text);
    const built = await call(parent, buildName, {
      targetPath: repo,
      paths: Object.keys(files),
      maps: ["go"],
    });
    assert.equal(built.coverage.mode, "compiler-enriched");
    assert.equal(built.coverage.compiler.go.analyzedModules, 1);
    assert.equal(built.coverage.languages[0].compilerOverlays, true);
    assert.deepEqual(built.coverage.languages[0].relationshipKinds, [
      "go-static-call",
    ]);
    const options = {
      targetPath: repo,
      inventoryId: built.inventoryId,
      kind: "calls",
      path: "oracle_target.go",
      function: "OracleTarget",
    };
    const original = await call(parent, queryName, options);
    assert.equal(original.results.length, 1);
    assert.equal(original.callSources.length, 2);
    assert.ok(
      original.callSources.some(
        (body: any) => body.function === "OracleWrapper",
      ),
    );
    const full = await call(parent, queryName, {
      ...options,
      kind: "sink-sanitizer",
      includeControls: true,
    });
    assert.equal(full.results[0].callContexts.length, 1);
    assert.equal(full.callSources.length, 1);
    await writeFile(
      path.join(repo, "go.mod"),
      files["go.mod"] + "// changed manifest\n",
    );
    for (const allowed of [
      ["oracle_target.go"],
      ["oracle_wrapper.go", "oracle_target.go"],
    ]) {
      const workerScope = path.join(root, `go-scope-${allowed.length}.json`);
      await writeFile(
        workerScope,
        JSON.stringify({
          paths: allowed,
          filePaths: allowed,
          excludePaths: [],
        }),
      );
      for (let restart = 0; restart < 2; restart++) {
        const worker = await connect(
          true,
          privateState,
          workerScope,
          environment,
        );
        try {
          const result = await call(worker, queryName, options);
          assert.equal(result.freshness, "stale");
          if (allowed.length === 1) {
            assert.equal(result.results.length, 0);
            assert.deepEqual(result.callSources, []);
          } else {
            assert.deepEqual(result.results, original.results);
            assert.deepEqual(result.callSources, original.callSources);
          }
        } finally {
          await worker.close();
        }
      }
    }
    const refreshed = await call(parent, buildName, {
      targetPath: repo,
      paths: Object.keys(files),
      maps: ["go"],
    });
    assert.notEqual(refreshed.inventoryId, built.inventoryId);
    assert.equal(refreshed.freshness, "current");
    const warm = await call(parent, buildName, {
      targetPath: repo,
      paths: Object.keys(files),
      maps: ["go"],
    });
    assert.equal(warm.inventoryId, refreshed.inventoryId);
    assert.equal(warm.reused, true);
    const narrowScope = path.join(root, "go-narrow-build.json");
    await writeFile(
      narrowScope,
      JSON.stringify({
        paths: ["oracle_target.go"],
        filePaths: ["oracle_target.go"],
        excludePaths: [],
      }),
    );
    const narrow = await connect(true, privateState, narrowScope, environment);
    try {
      const own = await call(narrow, buildName, {
        targetPath: repo,
        maps: ["go"],
      });
      assert.equal(own.coverage.mode, "pattern-only");
      assert.equal(own.coverage.compiler.go.analyzedModules, 0);
      assert.match(own.coverage.compiler.go.limitations.join(" "), /No go.mod/);
    } finally {
      await narrow.close();
    }
  } finally {
    for (const file of Object.keys(files))
      await rm(path.join(repo, file), { force: true });
    await parent.close();
  }
});

test("built Python oracle retains stub snapshots and API forms across scoped worker restarts", async (t) => {
  const manifest = JSON.parse(
    await readFile(
      path.join(installedPlugin, "semantic-maps/manifest.json"),
      "utf8",
    ),
  );
  const configured = process.env.CODEX_SECURITY_STATE_DIR;
  if (!configured) {
    t.skip(
      "Provision a pinned Python oracle in CODEX_SECURITY_STATE_DIR for this native lane.",
    );
    return;
  }
  let toolchain;
  try {
    toolchain = JSON.parse(
      await readFile(
        path.join(
          configured,
          "semantic-maps/toolchains",
          manifest.source.commit,
          "toolchain.json",
        ),
        "utf8",
      ),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    t.skip("Pinned Python toolchain is not provisioned for this map revision.");
    return;
  }
  if (!toolchain.python) {
    t.skip("No Python oracle is configured.");
    return;
  }
  const privateState = path.join(root, "python-oracle-state"),
    configuration = path.join(
      privateState,
      "semantic-maps/toolchains",
      manifest.source.commit,
    );
  await mkdir(configuration, { recursive: true });
  await writeFile(
    path.join(configuration, "toolchain.json"),
    JSON.stringify(toolchain),
  );
  const environment = {
    PYTHONPATH: path.join(root, "live-python"),
    MYPYPATH: path.join(root, "live-stubs"),
    PYTHONHOME: path.join(root, "unused-python"),
  };
  const parent = await connect(false, privateState, scope, environment);
  const files = {
    "py_oracle.py":
      'from pathlib import Path as Destination\nfrom py_fixture import destination\n\ndef save(text: str):\n    result = Destination("example.txt")\n    result.write_text(text)\n    callback = result.write_text\n    destination.write_text(text)\n    return callback\n\nasync def other():\n    return Destination("other.txt").read_text()\n',
    "py_fixture.pyi": "from pathlib import Path\ndestination: Path\n",
    "py_other.py":
      'import os\ndef hidden():\n    return os.getenv("HIDDEN_SCOPE")\n',
  };
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Pinned Opengrep is not installed.");
      return;
    }
    for (const [file, text] of Object.entries(files))
      await writeFile(path.join(repo, file), text);
    const selection = {
      targetPath: repo,
      paths: Object.keys(files),
      maps: ["python"],
    };
    const built = await call(parent, buildName, selection);
    assert.equal(built.coverage.mode, "compiler-enriched");
    assert.equal(built.coverage.compiler.python.checkedFiles.length, 2);
    assert.equal(built.coverage.compiler.overlayRules, 0);
    assert.equal(built.coverage.languages[0].compilerOverlays, false);
    assert.ok(built.coverage.languages[0].resolvedApiUses > 0);
    const options = {
      targetPath: repo,
      inventoryId: built.inventoryId,
      kind: "resolutions",
      path: "py_oracle.py",
      function: "save",
      api: "pathlib.Path.write_text",
    };
    const original = await call(parent, queryName, options);
    assert.ok(
      original.results.some(
        (row: any) => row.form === "call" && row.line === 8,
      ),
    );
    assert.ok(original.results.some((row: any) => row.form === "value"));
    assert.equal(original.resolutionSources.length, 1);
    assert.ok(
      original.results.every((row: any) => row.catalogLabels.length > 0),
    );
    assert.equal(original.coverage.compiler.python.checkedFiles, undefined);
    assert.equal(original.coverage.compiler.python.checkedFileCount, 2);
    const nav = await call(parent, queryName, {
      ...options,
      view: "navigation",
    });
    assert.ok(nav.results.every((row: any) => row.source.code === undefined));
    assert.equal(nav.resolutionSources, undefined);
    assert.deepEqual(
      nav.results.map((row: any) => row.leadId),
      original.results.map((row: any) => row.leadId),
    );
    const detail = await call(parent, statusName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
    });
    assert.equal(detail.coverage.compiler.python.checkedFiles.length, 2);
    const full = await call(parent, queryName, {
      ...options,
      kind: "sink-sanitizer",
      api: undefined,
      includeControls: true,
    });
    assert.ok(
      full.results[0].resolutionContexts.some(
        (row: any) => row.form === "value",
      ),
    );
    const warm = await call(parent, buildName, selection);
    assert.equal(warm.reused, true);
    assert.equal(warm.inventoryId, built.inventoryId);
    await writeFile(path.join(repo, "py_fixture.pyi"), "destination: str\n");
    await writeFile(
      path.join(repo, "py_oracle.py"),
      files["py_oracle.py"].replace("example.txt", "changed.txt"),
    );
    const workerScope = path.join(root, "python-scope.json");
    await writeFile(
      workerScope,
      JSON.stringify({
        paths: ["py_oracle.py"],
        filePaths: ["py_oracle.py"],
        excludePaths: [],
      }),
    );
    for (let restart = 0; restart < 2; restart++) {
      const worker = await connect(
        true,
        privateState,
        workerScope,
        environment,
      );
      try {
        const history = await call(worker, queryName, options);
        assert.equal(history.freshness, "stale");
        assert.deepEqual(history.results, original.results);
        assert.deepEqual(history.resolutionSources, original.resolutionSources);
        assert.ok(history.resolutionSources[0].code.includes("example.txt"));
        const all = await call(worker, queryName, {
          ...options,
          path: undefined,
          function: undefined,
          api: undefined,
        });
        assert.ok(all.results.every((row: any) => row.file === "py_oracle.py"));
        assert.ok(
          all.resolutionSources.every(
            (body: any) => body.file === "py_oracle.py",
          ),
        );
        assert.ok(!JSON.stringify(all.results).includes("HIDDEN_SCOPE"));
        if (restart === 1) {
          const own = await call(worker, buildName, {
            targetPath: repo,
            maps: ["python"],
          });
          assert.equal(own.coverage.compiler.python.checkedFiles.length, 1);
          const query = await call(worker, queryName, {
            targetPath: repo,
            inventoryId: own.inventoryId,
            kind: "resolutions",
            api: "pathlib.Path.write_text",
          });
          assert.ok(!query.results.some((row: any) => row.line === 8));
          assert.ok(
            own.coverage.compiler.python.resolutionDiagnostics.some(
              (row: string) => row.includes("\tpy_oracle.py\t"),
            ),
          );
          assert.ok(
            Object.values(own.coverage.compiler.python.counts).some(
              (count: any) => count > 0,
            ),
          );
        }
      } finally {
        await worker.close();
      }
    }
    const refreshed = await call(parent, buildName, selection);
    assert.notEqual(refreshed.inventoryId, built.inventoryId);
    assert.equal(refreshed.freshness, "current");
    const changed = await call(parent, queryName, {
      ...options,
      inventoryId: refreshed.inventoryId,
    });
    assert.ok(!changed.results.some((row: any) => row.line === 8));
    for (const [file, text] of Object.entries(files))
      if (file === "py_other.py")
        assert.equal(await readFile(path.join(repo, file), "utf8"), text);
  } finally {
    for (const file of Object.keys(files))
      await rm(path.join(repo, file), { force: true });
    await parent.close();
  }
});

test("built Java oracle preserves API forms, suppression syntax and scoped history across worker restarts", async (t) => {
  const manifest = JSON.parse(
    await readFile(
      path.join(installedPlugin, "semantic-maps/manifest.json"),
      "utf8",
    ),
  );
  const configured = process.env.CODEX_SECURITY_STATE_DIR;
  if (!configured) {
    t.skip(
      "Provision a pinned Java oracle in CODEX_SECURITY_STATE_DIR for this native lane.",
    );
    return;
  }
  let toolchain;
  try {
    toolchain = JSON.parse(
      await readFile(
        path.join(
          configured,
          "semantic-maps/toolchains",
          manifest.source.commit,
          "toolchain.json",
        ),
        "utf8",
      ),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    t.skip("Pinned Java toolchain is not provisioned for this map revision.");
    return;
  }
  if (!toolchain.java) {
    t.skip("No Java oracle is configured.");
    return;
  }
  const privateState = path.join(root, "java-oracle-state"),
    configuration = path.join(
      privateState,
      "semantic-maps/toolchains",
      manifest.source.commit,
    );
  await mkdir(configuration, { recursive: true });
  await writeFile(
    path.join(configuration, "toolchain.json"),
    JSON.stringify(toolchain),
  );
  const environment = {
    JAVA_TOOL_OPTIONS: "-must-not-reach-oracle",
    JDK_JAVA_OPTIONS: "-must-not-reach-launcher",
    JDK_JAVAC_OPTIONS: "-must-not-load-processor",
    _JAVA_OPTIONS: "-must-not-reach-jvm",
    CLASSPATH: repo,
  };
  const parent = await connect(false, privateState, scope, environment);
  const files = {
    "Depth.java":
      'import java.nio.file.*;\nimport java.io.IOException;\nimport java.util.function.Predicate;\n@interface SuppressFBWarnings { String[] value(); String justification() default ""; }\nclass Depth {\n  static final String OTHER = "SYNTHETIC_OTHER";\n  @SuppressFBWarnings(value={"SYNTHETIC_PATH", OTHER}, justification="fixture")\n  void save(String text) throws IOException {\n    Files.writeString(TargetPath.location(), text);\n  }\n  Predicate<Path> referenceOnly() { return Files::exists; }\n}\n',
    "TargetPath.java":
      'import java.nio.file.Path;\nclass TargetPath { static Path location() { return Path.of("example.txt"); } }\n',
    "Broken.java":
      '@SuppressFBWarnings("SYNTHETIC_ERROR")\nclass Broken { void invalid() { MissingDependency.call(); } }\n',
    "Far.java":
      'class Far { String hidden() { return System.getenv("HIDDEN_JAVA_SCOPE"); } }\n',
    "module-info.java": "module synthetic.fixture {}\n",
  };
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Pinned Opengrep is not installed.");
      return;
    }
    for (const [file, text] of Object.entries(files))
      await writeFile(path.join(repo, file), text);
    const selection = {
      targetPath: repo,
      paths: Object.keys(files),
      maps: ["java"],
    };
    const built = await call(parent, buildName, selection);
    assert.equal(built.coverage.mode, "compiler-enriched");
    assert.equal(built.coverage.compiler.java.checkedFiles.length, 3);
    assert.equal(built.coverage.compiler.java.counts["error-file"], 1);
    assert.equal(built.coverage.compiler.java.counts["module-info"], 1);
    assert.equal(built.coverage.compiler.java.suppressionDeclarations, 2);
    assert.equal(built.coverage.compiler.overlayRules, 0);
    assert.equal(built.coverage.languages[0].compilerOverlays, false);
    const options = {
      targetPath: repo,
      inventoryId: built.inventoryId,
      kind: "resolutions",
      path: "Depth.java",
      function: "save",
      api: "java.nio.file.Files.writeString",
    };
    const original = await call(parent, queryName, options);
    assert.equal(original.results.length, 1);
    assert.equal(original.results[0].form, "call");
    assert.equal(original.results[0].language, "java");
    assert.deepEqual(original.results[0].suppressionContexts[0].keys, [
      "SYNTHETIC_PATH",
    ]);
    assert.equal(original.results[0].suppressionContexts[0].otherValues, 1);
    assert.equal(original.resolutionSources.length, 1);
    assert.equal(original.coverage.compiler.java.checkedFiles, undefined);
    assert.equal(original.coverage.compiler.java.checkedFileCount, 3);
    assert.equal(original.resolutionAvailability.java, true);
    const refs = await call(parent, queryName, {
      ...options,
      function: "referenceOnly",
      api: "java.nio.file.Files.exists",
    });
    assert.equal(refs.results[0].form, "ref");
    assert.deepEqual(refs.results[0].shapes, ["method-ref"]);
    assert.equal(refs.resolutionSources[0].function, "referenceOnly");
    const nav = await call(parent, queryName, {
      ...options,
      view: "navigation",
    });
    assert.equal(nav.results[0].source.code, undefined);
    assert.equal(nav.resolutionSources, undefined);
    assert.equal(nav.results[0].leadId, original.results[0].leadId);
    const full = await call(parent, queryName, {
      ...options,
      kind: "sink-sanitizer",
      includeControls: true,
    });
    assert.equal(full.results[0].resolutionContexts[0].language, "java");
    assert.equal(
      full.results[0].suppressionContexts[0].keys[0],
      "SYNTHETIC_PATH",
    );
    const detail = await call(parent, statusName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
    });
    assert.equal(detail.javaSuppressions.length, 2);
    assert.equal(detail.coverage.compiler.java.checkedFiles.length, 3);
    const warm = await call(parent, buildName, selection);
    assert.equal(warm.reused, true);
    assert.equal(warm.inventoryId, built.inventoryId);
    await writeFile(
      path.join(repo, "Depth.java"),
      files["Depth.java"].replace(
        'justification="fixture"',
        'justification="changed"',
      ),
    );
    await writeFile(
      path.join(repo, "TargetPath.java"),
      'class TargetPath { static String location() { return "changed.txt"; } }\n',
    );
    const workerScope = path.join(root, "java-scope.json");
    await writeFile(
      workerScope,
      JSON.stringify({
        paths: ["Depth.java"],
        filePaths: ["Depth.java"],
        excludePaths: [],
      }),
    );
    for (let restart = 0; restart < 2; restart++) {
      const worker = await connect(
        true,
        privateState,
        workerScope,
        environment,
      );
      try {
        const history = await call(worker, queryName, options);
        assert.equal(history.freshness, "stale");
        assert.deepEqual(history.results, original.results);
        assert.deepEqual(history.resolutionSources, original.resolutionSources);
        assert.ok(
          history.resolutionSources[0].code.includes('justification="fixture"'),
        );
        const all = await call(worker, queryName, {
          ...options,
          path: undefined,
          function: undefined,
          api: undefined,
        });
        assert.ok(all.results.every((row: any) => row.file === "Depth.java"));
        assert.ok(
          all.resolutionSources.every(
            (body: any) => body.file === "Depth.java",
          ),
        );
        assert.ok(!JSON.stringify(all.results).includes("HIDDEN_JAVA_SCOPE"));
        const scoped = await call(worker, statusName, {
          targetPath: repo,
          inventoryId: built.inventoryId,
        });
        assert.equal(scoped.javaSuppressions.length, 1);
        assert.equal(scoped.javaSuppressions[0].file, "Depth.java");
        if (restart === 1) {
          const own = await call(worker, buildName, {
            targetPath: repo,
            maps: ["java"],
          });
          assert.equal(own.coverage.mode, "pattern-only");
          assert.equal(own.coverage.compiler.java.checkedFiles.length, 0);
          assert.equal(own.coverage.compiler.java.counts["error-file"], 1);
          const gaps = await call(worker, queryName, {
            targetPath: repo,
            inventoryId: own.inventoryId,
            kind: "resolutions",
          });
          assert.equal(gaps.total, 0);
          assert.equal(gaps.resolutionAvailability.java, true);
          const syntax = await call(worker, statusName, {
            targetPath: repo,
            inventoryId: own.inventoryId,
          });
          assert.equal(syntax.javaSuppressions.length, 1);
        }
      } finally {
        await worker.close();
      }
    }
    const refreshed = await call(parent, buildName, selection);
    assert.notEqual(refreshed.inventoryId, built.inventoryId);
    assert.equal(refreshed.freshness, "current");
    assert.equal(refreshed.coverage.compiler.java.counts["error-file"], 2);
    const changed = await call(parent, queryName, {
      ...options,
      inventoryId: refreshed.inventoryId,
    });
    assert.equal(changed.total, 0);
    for (const file of ["Broken.java", "Far.java", "module-info.java"] as const)
      assert.equal(await readFile(path.join(repo, file), "utf8"), files[file]);
  } finally {
    for (const file of Object.keys(files))
      await rm(path.join(repo, file), { force: true });
    await parent.close();
  }
});

test("built PHP oracle preserves typed overlays, syntax facts and scoped history across worker restarts", async (t) => {
  const manifest = JSON.parse(
    await readFile(
      path.join(installedPlugin, "semantic-maps/manifest.json"),
      "utf8",
    ),
  );
  const configured = process.env.CODEX_SECURITY_STATE_DIR;
  if (!configured) {
    t.skip(
      "Provision a pinned PHP oracle in CODEX_SECURITY_STATE_DIR for this native lane.",
    );
    return;
  }
  let toolchain;
  try {
    toolchain = JSON.parse(
      await readFile(
        path.join(
          configured,
          "semantic-maps/toolchains",
          manifest.source.commit,
          "toolchain.json",
        ),
        "utf8",
      ),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    t.skip("Pinned PHP toolchain is not provisioned for this map revision.");
    return;
  }
  if (!toolchain.php) {
    t.skip("No PHP oracle is configured.");
    return;
  }
  const privateState = path.join(root, "php-oracle-state"),
    configuration = path.join(
      privateState,
      "semantic-maps/toolchains",
      manifest.source.commit,
    );
  await mkdir(configuration, { recursive: true });
  await writeFile(
    path.join(configuration, "toolchain.json"),
    JSON.stringify(toolchain),
  );
  const environment = {
    PHPRC: path.join(repo, "php.ini"),
    PHP_INI_SCAN_DIR: repo,
    XDEBUG_CONFIG: "must-not-load",
  };
  const parent = await connect(false, privateState, scope, environment);
  const files = {
    "php_use.phtml":
      '<?php\nfunction php_save(string $text): void {\n    $destination = php_destination();\n    $destination->fwrite($text);\n}\nfunction php_reference(\\DateInterval $interval) { return $interval->y; }\nfunction php_include_fixed() { include "fixed.php"; }\n',
    "php_factory.php":
      '<?php\nfunction php_destination(): \\SplFileObject { return new \\SplFileObject("php://memory", "w+"); }\n',
    "php_invalid.php": "<?php\nfunction broken( {\n",
    "php_other.php":
      '<?php\nfunction php_hidden() { return getenv("HIDDEN_PHP_SCOPE"); }\n',
  };
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Pinned Opengrep is not installed.");
      return;
    }
    for (const [file, text] of Object.entries(files))
      await writeFile(path.join(repo, file), text);
    const selection = {
      targetPath: repo,
      paths: Object.keys(files),
      maps: ["php"],
    };
    const built = await call(parent, buildName, selection);
    assert.equal(built.coverage.mode, "compiler-enriched");
    assert.equal(built.coverage.compiler.php.checkedFiles.length, 3);
    assert.equal(built.coverage.compiler.php.counts["error-file"], 1);
    assert.ok(built.coverage.compiler.php.receiverFacts > 0);
    assert.ok(built.coverage.compiler.overlayRules > 0);
    assert.equal(built.coverage.languages[0].compilerOverlays, true);
    const options = {
      targetPath: repo,
      inventoryId: built.inventoryId,
      kind: "resolutions",
      path: "php_use.phtml",
      function: "php_save",
      api: "SPL.SplFileObject.fwrite",
    };
    const original = await call(parent, queryName, options);
    assert.equal(original.total, 1);
    assert.equal(original.results[0].language, "php");
    assert.equal(original.results[0].form, "call");
    assert.equal(original.resolutionSources.length, 1);
    assert.equal(original.resolutionAvailability.php, true);
    assert.equal(original.coverage.compiler.php.checkedFiles, undefined);
    assert.equal(original.coverage.compiler.php.checkedFileCount, 3);
    const points = await call(parent, queryName, {
      ...options,
      kind: "points",
      function: undefined,
    });
    assert.ok(
      points.results.some(
        (point: any) => point.labels.origin === "compiler-overlay",
      ),
    );
    const ref = await call(parent, queryName, {
      ...options,
      function: "php_reference",
      api: undefined,
    });
    assert.ok(ref.results.some((row: any) => row.form === "ref"));
    const literal = await call(parent, queryName, {
      ...options,
      function: "php_include_fixed",
      api: undefined,
    });
    assert.ok(literal.results.some((row: any) => row.literalIncludeOperand));
    const nav = await call(parent, queryName, {
      ...options,
      view: "navigation",
    });
    assert.equal(nav.results[0].source.code, undefined);
    assert.equal(nav.resolutionSources, undefined);
    assert.equal(nav.results[0].leadId, original.results[0].leadId);
    const full = await call(parent, queryName, {
      ...options,
      kind: "sink-sanitizer",
      includeControls: true,
    });
    assert.equal(full.results[0].resolutionContexts[0].language, "php");
    const warm = await call(parent, buildName, selection);
    assert.equal(warm.reused, true);
    assert.equal(warm.inventoryId, built.inventoryId);
    await writeFile(
      path.join(repo, "php_use.phtml"),
      files["php_use.phtml"].replace("$text);", '$text . "changed");'),
    );
    await writeFile(
      path.join(repo, "php_factory.php"),
      '<?php\nfunction php_destination(): string { return "changed"; }\n',
    );
    const workerScope = path.join(root, "php-scope.json");
    await writeFile(
      workerScope,
      JSON.stringify({
        paths: ["php_use.phtml"],
        filePaths: ["php_use.phtml"],
        excludePaths: [],
      }),
    );
    for (let restart = 0; restart < 2; restart++) {
      const worker = await connect(
        true,
        privateState,
        workerScope,
        environment,
      );
      try {
        const history = await call(worker, queryName, options);
        assert.equal(history.freshness, "stale");
        assert.deepEqual(history.results, original.results);
        assert.deepEqual(history.resolutionSources, original.resolutionSources);
        assert.ok(!history.resolutionSources[0].code.includes('"changed"'));
        const all = await call(worker, queryName, {
          ...options,
          path: undefined,
          function: undefined,
          api: undefined,
        });
        assert.ok(
          all.results.every((row: any) => row.file === "php_use.phtml"),
        );
        assert.ok(
          all.resolutionSources.every(
            (body: any) => body.file === "php_use.phtml",
          ),
        );
        assert.ok(!JSON.stringify(all.results).includes("HIDDEN_PHP_SCOPE"));
        if (restart === 1) {
          const own = await call(worker, buildName, {
            targetPath: repo,
            maps: ["php"],
          });
          assert.equal(own.coverage.compiler.php.checkedFiles.length, 1);
          const scoped = await call(worker, queryName, {
            targetPath: repo,
            inventoryId: own.inventoryId,
            kind: "resolutions",
            api: "SPL.SplFileObject.fwrite",
          });
          assert.equal(scoped.total, 0);
          assert.ok(
            own.coverage.compiler.php.receiverFacts <
              built.coverage.compiler.php.receiverFacts,
          );
          const retained = await call(worker, queryName, {
            targetPath: repo,
            inventoryId: own.inventoryId,
            kind: "resolutions",
            function: "php_reference",
          });
          assert.ok(retained.total > 0);
        }
      } finally {
        await worker.close();
      }
    }
    const refreshed = await call(parent, buildName, selection);
    assert.notEqual(refreshed.inventoryId, built.inventoryId);
    assert.equal(refreshed.freshness, "current");
    const changed = await call(parent, queryName, {
      ...options,
      inventoryId: refreshed.inventoryId,
    });
    assert.equal(changed.total, 0);
  } finally {
    for (const file of Object.keys(files))
      await rm(path.join(repo, file), { force: true });
    await parent.close();
  }
});

test("one configured inventory retains compiler facts and source evidence for all five language families", async (t) => {
  const manifest = JSON.parse(
    await readFile(
      path.join(installedPlugin, "semantic-maps/manifest.json"),
      "utf8",
    ),
  );
  const configured = process.env.CODEX_SECURITY_STATE_DIR;
  if (!configured) {
    t.skip(
      "Provision all pinned compiler runtimes for this native parity lane.",
    );
    return;
  }
  let toolchain;
  try {
    toolchain = JSON.parse(
      await readFile(
        path.join(
          configured,
          "semantic-maps/toolchains",
          manifest.source.commit,
          "toolchain.json",
        ),
        "utf8",
      ),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    t.skip("Pinned toolchain is not provisioned.");
    return;
  }
  if (!toolchain.go || !toolchain.python || !toolchain.java || !toolchain.php) {
    t.skip("The parity lane requires every compiler runtime.");
    return;
  }
  const privateState = path.join(root, "all-language-state"),
    configuration = path.join(
      privateState,
      "semantic-maps/toolchains",
      manifest.source.commit,
    );
  await mkdir(configuration, { recursive: true });
  await writeFile(
    path.join(configuration, "toolchain.json"),
    JSON.stringify(toolchain),
  );
  const files = {
    "parity/go/go.mod": "module example.invalid/parity\n\ngo 1.26\n",
    "parity/go/handler.go":
      'package fixture\nimport "os"\nfunc handler() { chosen := choose(os.Getenv("FIXTURE")); _ = os.WriteFile("example.txt", []byte(chosen),0600) }\n',
    "parity/go/bridge.go":
      "package fixture\nfunc bridge() { handler() }\nfunc choose(value string) string { return value }\n",
    "parity/javascript/handler.js":
      'import express from "express";\nimport {exec} from "node:child_process";\nimport {middleware,choose} from "./middleware.js";\nconst app = express();\nfunction handler(req, res) { const chosen = choose(process.env.FIXTURE); exec(chosen); res.send("ok"); }\napp.get("/fixture", middleware, handler);\n',
    "parity/javascript/middleware.js":
      "export function middleware(req, res, next) { next(); }\nexport function choose(value) { return value; }\n",
    "parity/python/handler.py":
      'import os\nfrom pathlib import Path\nfrom ports import choose\ndef handler():\n    chosen = choose(os.getenv("FIXTURE", ""))\n    Path("example.txt").write_text(chosen)\n',
    "parity/python/ports.py":
      "def choose(value: str) -> str:\n    return value\n",
    "parity/java/Ports.java":
      "class Ports { static String choose(String value) { return value; } }\n",
    "parity/java/Handler.java":
      'import java.nio.file.*;\nclass Handler { void handler() throws Exception { String chosen = Ports.choose(System.getenv("FIXTURE")); Files.writeString(Path.of("example.txt"), chosen); } }\n',
    "parity/php/ports.php":
      "<?php\nfunction choose($value) { return $value; }\n",
    "parity/php/handler.php":
      '<?php\nfunction handler() { $chosen = choose(getenv("FIXTURE")); file_put_contents("example.txt", $chosen); }\n',
  };
  const parent = await connect(false, privateState);
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Pinned Opengrep is not installed.");
      return;
    }
    for (const [file, text] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(repo, file)), { recursive: true });
      await writeFile(path.join(repo, file), text);
    }
    const built = await call(parent, buildName, {
      targetPath: repo,
      paths: ["parity"],
      maps: [
        "go",
        "javascript",
        "javascript-ext-express",
        "python",
        "java",
        "php",
      ],
    });
    const families = ["go", "java", "javascript", "php", "python"];
    assert.deepEqual(
      built.coverage.languages.map((entry: any) => entry.language).sort(),
      families,
    );
    assert.deepEqual([...built.coverage.compiler.languages].sort(), families);
    if (toolchain.bindingProtocolVersion === 1)
      assert.deepEqual(
        [...built.coverage.compiler.bindingLanguages].sort(),
        families,
      );
    const availability = await call(parent, queryName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
      kind: "resolutions",
      view: "navigation",
    });
    assert.deepEqual(availability.resolutionAvailability, {
      python: true,
      java: true,
      php: true,
      go: true,
      javascript: true,
    });
    for (const file of Object.keys(files).filter(
      (file) =>
        !/go\.mod|bridge\.go|middleware\.js|ports\.py|Ports\.java|ports\.php/u.test(
          file,
        ),
    )) {
      const options = {
        targetPath: repo,
        inventoryId: built.inventoryId,
        path: file,
        kind: "source-sink",
        includeControls: true,
      };
      const nav = await call(parent, queryName, {
        ...options,
        view: "navigation",
      });
      assert.ok(nav.total > 0, file);
      const full = await call(parent, queryName, {
        ...options,
        function: nav.results[0].function,
      });
      assert.ok(full.results[0].source.code.length > 0, file);
      assert.equal(full.results[0].source.file, file);
      assert.equal(full.results[0].leadId, nav.results[0].leadId);
      const reviewQuery = {
        ...options,
        kind: "resolutions",
        function: nav.results[0].function,
      };
      const review = await call(parent, queryName, reviewQuery);
      assert.equal(review.resolutionFunctionContexts.length, 1, file);
      const context = review.resolutionFunctionContexts[0];
      assert.ok(context.points.length > 0, file);
      assert.ok(Array.isArray(context.controls));
      assert.equal(review.callSiteAvailability, true);
      assert.ok(context.callSites.length > 0, file);
      assert.deepEqual(context.callSites, full.results[0].callSites);
      assert.equal(review.valueSiteAvailability, true);
      assert.deepEqual(context.valueSites, full.results[0].valueSites);
      for (const site of context.callSites) {
        assert.equal(site.source.file, file);
        assert.ok(files[file as keyof typeof files].includes(site.source.code));
        assert.equal(site.parameterBindings, undefined);
      }
      if (toolchain.bindingProtocolVersion === 1) {
        const binding = context.callBindings.find((row: any) =>
          row.target?.name.endsWith("choose"),
        );
        assert.ok(binding, `${file}: ${JSON.stringify(context.callBindings)}`);
        assert.equal(binding.status, "bound", JSON.stringify(binding));
        assert.equal(binding.bindings.length, 1);
        assert.notEqual(binding.target.source.file, file);
        assert.ok(binding.target.source.code.includes("return"));
        assert.deepEqual(full.results[0].callBindings, context.callBindings);
        assert.deepEqual([...review.bindingAvailability].sort(), families);
        const use = context.valueSites.find((site: any) =>
          site.bindingIds.includes(binding.id),
        );
        assert.ok(use, file);
        assert.equal(use.kind, "assignment");
        assert.match(use.destination.code, /chosen/);
        assert.equal(use.value.code, binding.call.code);
        const targetValues = context.bindingValueContexts.find(
          (packet: any) => packet.bindingId === binding.id,
        );
        assert.ok(targetValues, file);
        assert.equal(targetValues.reference.file, binding.target.source.file);
        assert.ok(
          targetValues.valueSites.some(
            (site: any) =>
              site.kind === "return" && /^\$?value$/u.test(site.value?.code),
          ),
          file,
        );
      }
      assert.deepEqual(
        context.resolutionLeadIds.sort(),
        review.results.map((row: any) => row.leadId).sort(),
      );
      if (file.endsWith("handler.go"))
        assert.ok(context.callContexts.length > 0);
      if (file.endsWith("handler.js"))
        assert.ok(context.routeContexts.length > 0);
      const workerScope = path.join(
        root,
        `api-review-${file.split("/")[1]}.json`,
      );
      await writeFile(
        workerScope,
        JSON.stringify({ paths: [file], filePaths: [file], excludePaths: [] }),
      );
      for (let restart = 0; restart < 2; restart++) {
        const worker = await connect(true, privateState, workerScope);
        try {
          const scoped = await call(worker, queryName, reviewQuery);
          assert.deepEqual(scoped.results, review.results);
          const selected = scoped.resolutionFunctionContexts[0];
          assert.deepEqual(selected.points, context.points);
          assert.deepEqual(selected.controls, context.controls);
          assert.deepEqual(selected.callSites, context.callSites);
          assert.deepEqual(selected.valueSites, context.valueSites);
          if (toolchain.bindingProtocolVersion === 1) {
            assert.equal(
              selected.callBindings.length,
              context.callBindings.length,
            );
            for (const row of selected.callBindings) {
              assert.equal(row.call.file, file);
              assert.ok(row.target === null || row.target.source.file === file);
            }
            const original = context.callBindings.find((row: any) =>
              row.target?.name.endsWith("choose"),
            );
            const scopedBinding = selected.callBindings.find(
              (row: any) => row.id === original.id,
            );
            assert.equal(scopedBinding.target, null);
            assert.deepEqual(scopedBinding.bindings, []);
            assert.equal(scopedBinding.status, "unresolved");
            assert.ok(
              scopedBinding.gaps.includes("callee-declaration-outside-scope"),
            );
            assert.deepEqual(scopedBinding.arguments, original.arguments);
            assert.ok(
              !selected.bindingValueContexts.some(
                (packet: any) => packet.bindingId === original.id,
              ),
            );
            assert.ok(
              selected.bindingValueContexts.every(
                (packet: any) => packet.reference.file === file,
              ),
            );
          }
          assert.equal(selected.callContexts, undefined); // the Go caller is outside scope
          if (file.endsWith("handler.js")) {
            assert.equal(
              selected.routeContexts[0].callbacks[0].reference,
              undefined,
            );
            assert.match(
              selected.routeContexts[0].callbacks[0].unresolved,
              /scope/,
            );
          } else assert.equal(selected.routeContexts, undefined);
          for (const field of [
            "resolutionSources",
            "callbackSources",
            "callSources",
          ])
            assert.ok(
              (scoped[field] ?? []).every((body: any) => body.file === file),
              `${file}: ${field}`,
            );
          assert.equal(scoped.queryReceipt.query.includeControls, true);
        } finally {
          await worker.close();
        }
      }
      assert.equal(
        await readFile(path.join(repo, file), "utf8"),
        files[file as keyof typeof files],
      );
    }
    for (const file of [
      "parity/go/handler.go",
      "parity/javascript/handler.js",
      "parity/python/handler.py",
      "parity/java/Handler.java",
      "parity/php/handler.php",
    ]) {
      const facts = await call(parent, queryName, {
        targetPath: repo,
        inventoryId: built.inventoryId,
        path: file,
        kind: "resolutions",
      });
      assert.ok(facts.total > 0, file);
      assert.ok(facts.resolutionSources.length > 0, file);
    }
    const calls = await call(parent, queryName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
      path: "parity/go",
      kind: "calls",
    });
    assert.ok(calls.total > 0);
    const routes = await call(parent, queryName, {
      targetPath: repo,
      inventoryId: built.inventoryId,
      path: "parity/javascript",
      kind: "routes",
    });
    assert.ok(routes.total > 0);
  } finally {
    await rm(path.join(repo, "parity"), { recursive: true, force: true });
    await parent.close();
  }
});

test("built Go and TypeScript API resolutions retain non-POI values and scoped history across restarts", async (t) => {
  const manifest = JSON.parse(
    await readFile(
      path.join(installedPlugin, "semantic-maps/manifest.json"),
      "utf8",
    ),
  );
  const configured = process.env.CODEX_SECURITY_STATE_DIR;
  if (!configured) {
    t.skip("Provision Go and JS/TS runtimes for this compiler evidence lane.");
    return;
  }
  let toolchain;
  try {
    toolchain = JSON.parse(
      await readFile(
        path.join(
          configured,
          "semantic-maps/toolchains",
          manifest.source.commit,
          "toolchain.json",
        ),
        "utf8",
      ),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    t.skip("Pinned toolchain is not provisioned.");
    return;
  }
  if (!toolchain.go) {
    t.skip("A Go oracle is required.");
    return;
  }
  const privateState = path.join(root, "compiler-api-state"),
    configuration = path.join(
      privateState,
      "semantic-maps/toolchains",
      manifest.source.commit,
    );
  await mkdir(configuration, { recursive: true });
  await writeFile(
    path.join(configuration, "toolchain.json"),
    JSON.stringify(toolchain),
  );
  const files = {
    "compiler-api/go/go.mod": "module example.invalid/resolutions\n\ngo 1.26\n",
    "compiler-api/go/value.go":
      'package fixture\nimport "os"\nfunc Value() any { return os.WriteFile }\n',
    "compiler-api/values.ts":
      'import * as fs from "node:fs";\nexport function value() { return Buffer.poolSize; }\nexport function make() { return new URL("https://example.invalid/fixture"); }\nexport function configure() { process.exitCode = 1; }\n',
  };
  const parent = await connect(false, privateState);
  try {
    const status = await call(parent, statusName, { targetPath: repo });
    if (!status.engine.available) {
      t.skip("Pinned Opengrep is not installed.");
      return;
    }
    for (const [file, text] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(repo, file)), { recursive: true });
      await writeFile(path.join(repo, file), text);
    }
    const selection = {
      targetPath: repo,
      paths: ["compiler-api"],
      maps: ["go", "javascript"],
    };
    const built = await call(parent, buildName, selection);
    assert.deepEqual([...built.coverage.compiler.languages].sort(), [
      "go",
      "javascript",
    ]);
    const cases: {
      query: Record<string, unknown>;
      reply: Record<string, any>;
    }[] = [];
    for (const [file, fn, form] of [
      ["compiler-api/go/value.go", "Value", "ref"],
      ["compiler-api/values.ts", "value", "read"],
      ["compiler-api/values.ts", "make", "new"],
      ["compiler-api/values.ts", "configure", "write"],
    ]) {
      const query = {
        targetPath: repo,
        inventoryId: built.inventoryId,
        kind: "resolutions",
        path: file,
        function: fn,
      };
      const reply = await call(parent, queryName, query);
      assert.ok(
        reply.results.some((row: any) => row.form === form),
        fn,
      );
      assert.ok(reply.resolutionSources.length > 0, fn);
      const nav = await call(parent, queryName, {
        ...query,
        view: "navigation",
      });
      assert.ok(nav.results.every((row: any) => row.source.code === undefined));
      assert.equal(nav.resolutionSources, undefined);
      assert.deepEqual(
        nav.results.map((row: any) => row.leadId),
        reply.results.map((row: any) => row.leadId),
      );
      cases.push({ query, reply });
    }
    for (const entry of cases.slice(0, 2)) {
      const points = await call(parent, queryName, {
        ...entry.query,
        kind: "points",
      });
      assert.equal(points.total, 0);
    }
    const warm = await call(parent, buildName, selection);
    assert.equal(warm.reused, true);
    assert.equal(warm.inventoryId, built.inventoryId);
    await writeFile(
      path.join(repo, "compiler-api/go/value.go"),
      files["compiler-api/go/value.go"].replace("os.WriteFile", "os.ReadFile"),
    );
    await writeFile(
      path.join(repo, "compiler-api/values.ts"),
      files["compiler-api/values.ts"].replace("Buffer.poolSize", "process.pid"),
    );
    for (const [label, paths] of [
      ["go", ["compiler-api/go"]],
      ["javascript", ["compiler-api/values.ts"]],
    ] as const) {
      const workerScope = path.join(root, `compiler-api-${label}.json`);
      await writeFile(
        workerScope,
        JSON.stringify({ paths, filePaths: paths, excludePaths: [] }),
      );
      for (let restart = 0; restart < 2; restart++) {
        const worker = await connect(true, privateState, workerScope);
        try {
          const entry = cases[label === "go" ? 0 : 1];
          const history = await call(worker, queryName, entry.query);
          assert.equal(history.freshness, "stale");
          assert.deepEqual(history.results, entry.reply.results);
          assert.deepEqual(
            history.resolutionSources,
            entry.reply.resolutionSources,
          );
          assert.ok(
            history.resolutionSources[0].code.includes(
              label === "go" ? "os.WriteFile" : "Buffer.poolSize",
            ),
          );
          const all = await call(worker, queryName, {
            targetPath: repo,
            inventoryId: built.inventoryId,
            kind: "resolutions",
          });
          assert.ok(all.results.length > 0);
          assert.ok(all.results.every((row: any) => row.language === label));
          assert.ok(
            all.resolutionSources.every((source: any) =>
              label === "go"
                ? source.file.startsWith("compiler-api/go/")
                : source.file === "compiler-api/values.ts",
            ),
          );
        } finally {
          await worker.close();
        }
      }
    }
    const refreshed = await call(parent, buildName, selection);
    assert.notEqual(refreshed.inventoryId, built.inventoryId);
    assert.equal(refreshed.freshness, "current");
    for (const entry of cases.slice(0, 2)) {
      const current = await call(parent, queryName, {
        ...entry.query,
        inventoryId: refreshed.inventoryId,
      });
      assert.ok(current.total > 0);
      assert.ok(
        current.results.every(
          (row: any) =>
            row.api.endsWith(".pid") || row.api.endsWith("ReadFile"),
        ),
      );
    }
  } finally {
    await rm(path.join(repo, "compiler-api"), { recursive: true, force: true });
    await parent.close();
  }
});
