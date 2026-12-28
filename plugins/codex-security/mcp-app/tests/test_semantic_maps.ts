import assert from "node:assert/strict";
import { watch } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import { brotliCompressSync } from "node:zlib";
import type {
  FunctionSource,
  Inventory,
  Point,
} from "../src/semantic-maps/types.ts";
import { importSource } from "./import-module.ts";

const syntaxBundle = {
  define: {
    __filename: JSON.stringify(import.meta.filename),
    __dirname: JSON.stringify(import.meta.dirname),
  },
};
const { SemanticMaps } = await importSource(
  "src/semantic-maps/service.ts",
  syntaxBundle,
);
const { queryInventory, inventorySeeds } = await importSource(
  "src/semantic-maps/query.ts",
);
const { normalizePoints } = await importSource(
  "src/semantic-maps/normalize.ts",
  syntaxBundle,
);
const { loadMapBundle } = await importSource("src/semantic-maps/artifact.ts");
const { serializeInventory } = await importSource(
  "src/semantic-maps/inventory-storage.ts",
);
const { findEngine } = await importSource("src/semantic-maps/engine.ts");
const { compilerToolchain } = await importSource(
  "src/semantic-maps/compiler.ts",
);
const { semanticMapModelContext, semanticMapQueryResponse } =
  await importSource("src/semantic-maps/presentation.ts");
const { withInventoryEnvironment, inheritedToolPaths, offlineGitEnvironment } =
  await importSource("src/helpers/inventory-git.ts", syntaxBundle);
const {
  prepareSemanticMapWorkflow,
  semanticMapReportContext,
  readSemanticMapWorkflow,
} = await importSource("src/semantic-maps/workflow.ts", syntaxBundle);
const root = await mkdtemp(path.join(tmpdir(), "semantic maps "));
after(() => rm(root, { recursive: true, force: true }));

test("compiler configurations coexist across plugin source revisions", async () => {
  const state = path.join(root, "compiler releases");
  const previousCommit = "b".repeat(40);
  const nextCommit = "c".repeat(40);
  const directory = path.join(state, "semantic-maps");
  await mkdir(directory, { recursive: true });
  assert.equal(await compilerToolchain(state, previousCommit), undefined);
  const previous = JSON.stringify({ sourceCommit: previousCommit });
  const legacy = path.join(directory, "toolchain.json");
  await writeFile(legacy, previous);
  assert.equal(
    (await compilerToolchain(state, previousCommit))!.config.sourceCommit,
    previousCommit,
  );

  const revisionDirectory = path.join(directory, "toolchains", nextCommit);
  await mkdir(revisionDirectory, { recursive: true });
  const scoped = path.join(revisionDirectory, "toolchain.json");
  await writeFile(scoped, JSON.stringify({ sourceCommit: nextCommit }));
  const [oldRelease, newRelease] = await Promise.all([
    compilerToolchain(state, previousCommit),
    compilerToolchain(state, nextCommit),
  ]);
  assert.equal(oldRelease!.config.sourceCommit, previousCommit);
  assert.equal(newRelease!.config.sourceCommit, nextCommit);
  assert.notEqual(newRelease!.digest, oldRelease!.digest);
  assert.equal(await readFile(legacy, "utf8"), previous);

  // A broken selected configuration must remain visible to the operator.
  await writeFile(scoped, "{");
  await assert.rejects(compilerToolchain(state, nextCommit), SyntaxError);
});

const plugin = path.join(root, "plugin"),
  bin = path.join(root, "bin");
await mkdir(path.join(plugin, "semantic-maps"), { recursive: true });
await mkdir(bin);
if (process.platform === "win32") {
  await copyFile(process.execPath, path.join(bin, "opengrep.exe"));
  for (const file of await readdir(path.dirname(process.execPath)))
    if (file.endsWith(".dll"))
      await copyFile(
        path.join(path.dirname(process.execPath), file),
        path.join(bin, file),
      );
} else await symlink(process.execPath, path.join(bin, "opengrep"));
const labels = {
  "poi-go-source": { role: "source", facet: "env", api: "example.Input" },
  "poi-go-sink": {
    role: "sink",
    facet: "process-exec",
    api: "example.Execute",
  },
};
const bundle = {
  schemaVersion: 1,
  source: { repository: "https://example.test/maps", commit: "a".repeat(40) },
  engine: { version: process.version, commit: "fixture" },
  vocabulary: {},
  maps: [
    {
      id: "go",
      language: "go",
      coverage: { symbols: 3, mapped: 2, excluded: 1, unreviewed: 0 },
      rules: [
        { name: "poi-source.yaml", yaml: "rules: []", sha256: "fixture" },
      ],
      labels,
    },
  ],
};
const bytes = brotliCompressSync(Buffer.from(JSON.stringify(bundle)));
await writeFile(
  path.join(plugin, "semantic-maps", "bundle.json.br.000"),
  bytes,
);
await writeFile(
  path.join(plugin, "semantic-maps", "manifest.json"),
  JSON.stringify({
    ...bundle,
    parts: ["bundle.json.br.000"],
    sha256: createHash("sha256").update(bytes).digest("hex"),
  }),
);
const preloader = path.join(root, "engine fixture.cjs"),
  marker = path.join(root, "launch.json"),
  control = path.join(root, "control.json");
await writeFile(control, "{}");
await writeFile(
  preloader,
  `
const fs = require('node:fs');
if (require('node:path').basename(process.argv[1] || '') === 'scan') {
  const control = JSON.parse(fs.readFileSync(${JSON.stringify(control)},'utf8'));
  fs.writeFileSync(${JSON.stringify(marker)}, JSON.stringify({cwd:process.cwd(),argv:process.argv.slice(1)}));
  if(control.wait) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);
  while(control.waitForFile && !fs.existsSync(control.waitForFile)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20);
  const output = process.argv[process.argv.indexOf('--output')+1];
  const selected = process.argv.slice(process.argv.indexOf('--')+1);
  const results = selected.flatMap(file => [
    {check_id:'poi-go-source',path:file,start:{line:2,col:1},end:{line:2,col:4},extra:{lines:'input()',enclosing_context:[{name:'handler',kind:'function',start:{line:1,col:1}}]}},
    {check_id:'poi-go-sink',path:file,start:{line:3,col:1},end:{line:3,col:4},extra:{lines:'execute()',enclosing_context:[{name:'handler',kind:'function',start:{line:1,col:1}}]}}
  ]);
  fs.writeFileSync(output,JSON.stringify({results,errors:[],paths:{skipped:[]}}));
  process.stderr.write(control.diagnostic || 'fixture diagnostic: token_SYNTHETIC_12345');
  process.exit(control.exit || 0);
}
`,
);

test("concurrent inventory reads inherit each scan's Git environment without changing the host", async () => {
  const original = process.env.CODEX_SECURITY_GIT;
  const environments = ["first", "second"].map((name) => ({
    PATH: `/synthetic/${name}`,
    HOME: `/synthetic/${name}/home`,
    CODEX_SECURITY_GIT: `/synthetic/${name}/git`,
    GIT_DIR: "repository-controlled",
  }));
  const results = await Promise.all(
    environments.map((environment) =>
      withInventoryEnvironment(environment, async () => {
        await new Promise((resolve) => setImmediate(resolve));
        return {
          inherited: inheritedToolPaths(["CODEX_SECURITY_GIT"]),
          child: offlineGitEnvironment(),
        };
      }),
    ),
  );
  for (const [index, result] of results.entries()) {
    assert.equal(result.inherited.PATH, environments[index].PATH);
    assert.equal(
      result.inherited.CODEX_SECURITY_GIT,
      environments[index].CODEX_SECURITY_GIT,
    );
    assert.equal(
      result.child.CODEX_SECURITY_GIT,
      environments[index].CODEX_SECURITY_GIT,
    );
    assert.equal(result.child.GIT_DIR, undefined);
  }
  assert.equal(process.env.CODEX_SECURITY_GIT, original);
});
test("inventory uses a pinned executable and explicit private snapshot, persists, and detects edits", async () => {
  const repo = path.join(root, "source"),
    state = path.join(root, "state");
  await mkdir(repo);
  await writeFile(
    path.join(repo, "main.go"),
    "package main\nfunc handler(){}\n",
  );
  await writeFile(path.join(repo, "skip.go"), "package ignored\n");
  await writeFile(path.join(repo, "notes.txt"), "unsupported");
  const before = await readFile(path.join(repo, "main.go"));
  const oldPath = process.env.PATH,
    oldOptions = process.env.NODE_OPTIONS;
  process.env.PATH = bin;
  process.env.NODE_OPTIONS = `--require=${JSON.stringify(preloader)}`;
  try {
    const service = new SemanticMaps(plugin, state);
    const status = await service.status(repo);
    assert.equal(status.engine.available, true);
    assert.equal((await findEngine(repo, "0.0.0")).available, false);
    const built = await service.build(repo, { excludePaths: ["skip.go"] });
    assert.equal(built.freshness, "current");
    assert.equal(built.pointCount, 2);
    assert.deepEqual(built.coverage.unsupportedFiles, ["notes.txt"]);
    assert.match(built.coverage.diagnostics, /token_SYNTHETIC_12345/);
    assert.equal(built.coverage.mode, "pattern-only");
    const overriddenState = await prepareSemanticMapWorkflow({
      pluginRoot: plugin,
      stateDirectory: path.join(state, "selected-worker-state"),
      workflowStateDirectory: state,
      targetPath: repo,
      paths: ["main.go"],
      workflowId: "worker-state-override",
    });
    assert.equal(overriddenState.context.status, "ready");
    assert.equal(
      (
        await semanticMapReportContext(
          plugin,
          state,
          "worker-state-override",
          repo,
        )
      )?.status,
      "ready",
    );
    if (process.platform !== "win32") {
      const mask = process.umask(0o777);
      try {
        const restricted = await prepareSemanticMapWorkflow({
          pluginRoot: plugin,
          stateDirectory: path.join(state, "restricted-mask"),
          targetPath: repo,
          paths: ["main.go"],
          workflowId: "restrictive-mask",
        });
        assert.equal(
          restricted.context.status,
          "ready",
          String(restricted.context.diagnostic),
        );
      } finally {
        process.umask(mask);
      }
    }
    const prepared = await prepareSemanticMapWorkflow({
      pluginRoot: plugin,
      stateDirectory: state,
      targetPath: repo,
      excludePaths: ["skip.go"],
      workflowId: "synthetic-scan",
    });
    assert.equal(prepared.context.status, "ready");
    const shared = await service.ensure(repo, { excludePaths: ["skip.go"] });
    assert.equal(shared.inventoryId, prepared.context.inventoryId);
    assert.equal(shared.reused, true);
    assert.match(prepared.instructions, new RegExp(shared.inventoryId));
    assert.equal(prepared.guidance.includes(shared.inventoryId), false);
    assert.equal(
      prepared.instructions,
      `${prepared.guidance}\n\n${JSON.stringify(prepared.modelContext)}`,
    );
    assert.match(
      (prepared.context.coverage as Inventory["coverage"]).diagnostics,
      /token_SYNTHETIC_12345/,
    );
    assert.equal(
      (prepared.context.seeds as Record<string, { total: number }>)[
        "source-sink"
      ].total,
      1,
    );
    assert.equal(
      (await semanticMapReportContext(plugin, state, "synthetic-scan", repo))
        ?.freshness,
      "current",
    );
    const launch = JSON.parse(await readFile(marker, "utf8"));
    assert.ok(launch.cwd.startsWith(await realpath(state)));
    assert.notEqual(launch.cwd, repo);
    assert.deepEqual(launch.argv.slice(launch.argv.indexOf("--") + 1), [
      "./main.go",
    ]);
    assert.ok(launch.argv.includes("--output-enclosing-context"));
    assert.deepEqual(launch.argv.slice(1, 3), ["--jobs", "1"]);
    assert.deepEqual(await readFile(path.join(repo, "main.go")), before);
    const restarted = new SemanticMaps(plugin, state);
    const query = await restarted.query(repo, built.inventoryId, {
      kind: "source-sink",
    });
    assert.equal(query.total, 1);
    assert.equal(query.freshness, "current");
    assert.equal(
      query.queryReceipt.documentType,
      "codex-security.semantic-map-query",
    );
    assert.equal(query.queryReceipt.inventoryId, built.inventoryId);
    assert.deepEqual(query.queryReceipt.leadIds, [query.results[0].leadId]);
    const scopedQuery = await restarted.query(repo, built.inventoryId, {
      kind: "source-sink",
      path: "main.go",
      function: "handler",
      includeControls: true,
    });
    assert.notEqual(scopedQuery.queryReceipt.id, query.queryReceipt.id);
    assert.equal(scopedQuery.results[0].leadId, query.results[0].leadId);
    assert.equal(scopedQuery.queryReceipt.query.path, "main.go");
    assert.equal(scopedQuery.queryReceipt.query.includeControls, true);
    assert.deepEqual(scopedQuery.results[0].controls, []);
    assert.equal(
      (await restarted.query(repo, built.inventoryId, { limit: 1 })).nextOffset,
      1,
    );
    await writeFile(path.join(repo, "main.go"), "changed source");
    assert.equal(
      (await semanticMapReportContext(plugin, state, "synthetic-scan", repo))
        ?.freshness,
      "stale",
    );
    const refreshed = await prepareSemanticMapWorkflow({
      pluginRoot: plugin,
      stateDirectory: state,
      targetPath: repo,
      excludePaths: ["skip.go"],
      workflowId: "synthetic-remediation",
    });
    assert.notEqual(refreshed.context.inventoryId, shared.inventoryId);
    assert.equal(refreshed.context.freshness, "current");
    assert.equal(
      (await restarted.query(repo, built.inventoryId)).freshness,
      "stale",
    );
    await writeFile(path.join(repo, "main.go"), before);
    await writeFile(path.join(repo, "new.go"), "package main\n");
    assert.equal(
      (await restarted.query(repo, built.inventoryId)).freshness,
      "stale",
    );
    const foreign = path.join(root, "foreign");
    await mkdir(foreign);
    await assert.rejects(
      restarted.query(foreign, built.inventoryId),
      /does not belong/,
    );
    await assert.rejects(
      restarted.build(repo, { paths: ["../foreign"] }),
      /stay inside/,
    );
    await assert.rejects(
      restarted.build(repo, { paths: ["missing"] }),
      /ENOENT/,
    );
    await assert.rejects(
      restarted.build(repo, { maps: ["csharp"] }),
      /Unknown semantic map/,
    );
    await assert.rejects(
      restarted.query(repo, "../foreign"),
      /Invalid semantic inventory/,
    );
    await assert.rejects(restarted.build(state), /separate/);
    const unavailableWorkflow = await prepareSemanticMapWorkflow({
      pluginRoot: plugin,
      stateDirectory: state,
      targetPath: state,
      workflowId: "unavailable-mapping",
    });
    assert.equal(unavailableWorkflow.context.status, "unavailable");
    assert.match(String(unavailableWorkflow.context.diagnostic), /separate/);
    const cancelled = new AbortController();
    cancelled.abort();
    await assert.rejects(restarted.build(repo, {}, cancelled.signal), /abort/i);
    const bound = new SemanticMaps(plugin, state, {
      targetPath: await realpath(repo),
      paths: ["new.go"],
    });
    assert.equal((await bound.query(repo, built.inventoryId)).total, 0);
    await assert.rejects(bound.status(foreign), /coordinator-bound/);
    const restricted = await bound.build(repo, { paths: ["."] });
    const workerLaunch = JSON.parse(await readFile(marker, "utf8"));
    assert.deepEqual(workerLaunch.argv.slice(1, 3), ["--jobs", "1"]);
    assert.deepEqual(
      workerLaunch.argv.slice(workerLaunch.argv.indexOf("--") + 1),
      ["./new.go"],
    );
    const resumed = new SemanticMaps(plugin, state, {
      targetPath: await realpath(repo),
      paths: ["new.go"],
    });
    await resumed.build(repo, { paths: ["."] });
    const resumedLaunch = JSON.parse(await readFile(marker, "utf8"));
    assert.deepEqual(resumedLaunch.argv.slice(1, 3), ["--jobs", "1"]);
    assert.deepEqual(
      resumedLaunch.argv.slice(resumedLaunch.argv.indexOf("--") + 1),
      ["./new.go"],
    );
    const bounded = await bound.query(repo, restricted.inventoryId);
    assert.deepEqual(
      [...new Set(bounded.results.map((point: Point) => point.where.file))],
      ["new.go"],
    );
    const excluded = new SemanticMaps(plugin, state, {
      targetPath: await realpath(repo),
      paths: ["."],
      excludePaths: ["new.go"],
    });
    assert.equal((await excluded.query(repo, restricted.inventoryId)).total, 0);
    const traversal = await bound.build(repo, {
      paths: ["new.go" + path.sep + ".." + path.sep + "main.go"],
    });
    assert.equal(traversal.pointCount, 0);
    await rm(path.join(repo, "new.go"));
    assert.equal(
      (await bound.query(repo, restricted.inventoryId)).freshness,
      "stale",
    );
    const empty = await service.build(repo, { paths: ["notes.txt"] });
    assert.equal(empty.pointCount, 0);
    assert.deepEqual(empty.coverage.unsupportedFiles, ["notes.txt"]);
    const external = path.join(root, "external");
    await mkdir(external);
    await writeFile(path.join(external, "external.go"), "package outside");
    await symlink(
      external,
      path.join(repo, "link"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const linked = await service.build(repo);
    assert.deepEqual(linked.coverage.skippedLinks, ["link"]);
    assert.equal(
      (await service.query(repo, linked.inventoryId)).results.some((p: Point) =>
        p.where.file.includes("external"),
      ),
      false,
    );
    await writeFile(
      control,
      JSON.stringify({
        exit: 2,
        diagnostic: "engine failed with token_SYNTHETIC_FAILURE",
      }),
    );
    await assert.rejects(
      service.build(repo),
      /exit 2.*token_SYNTHETIC_FAILURE/s,
    );
    await writeFile(control, JSON.stringify({ wait: true }));
    await rm(marker);
    const stopping = new AbortController();
    const watcher = watch(root, (_event, file) => {
      if (file === "launch.json") stopping.abort();
    });
    try {
      await assert.rejects(service.build(repo, {}, stopping.signal), /abort/i);
    } finally {
      watcher.close();
      await writeFile(control, "{}");
    }
    process.env.PATH = repo;
    const unavailable = await new SemanticMaps(plugin, state).status(repo);
    assert.equal(unavailable.engine.available, false);
  } finally {
    if (oldPath === undefined) delete process.env.PATH;
    else process.env.PATH = oldPath;
    if (oldOptions === undefined) delete process.env.NODE_OPTIONS;
    else process.env.NODE_OPTIONS = oldOptions;
  }
});

function point(
  role: Point["labels"]["role"],
  facet: string,
  line: number,
  patch: Partial<Point> = {},
): Point {
  return {
    id: `${role}-${line}`,
    map: "go",
    rule: "fixture",
    code: "fixture",
    labels: { role, facet, api: "fixture", origin: "map" },
    where: {
      file: "main.go",
      line,
      column: 1,
      endLine: line,
      endColumn: 5,
      function: "f",
      functionLine: 1,
      functionColumn: null,
      scope: "function",
      test: false,
    },
    ...patch,
  };
}
function inventory(points: Point[]): Inventory {
  return { id: "fixture", points } as Inventory;
}
test("workflow navigation retains every matching function beyond the default query page", () => {
  const points = Array.from({ length: 60 }, (_, index) => {
    const source = point("source", "env", 2);
    const sink = point("sink", "process-exec", 3);
    return [source, sink].map((p) => ({
      ...p,
      where: { ...p.where, function: `handler${index}` },
    }));
  }).flat();
  const saved = inventory(points);
  const before = JSON.stringify(saved);
  const seeds = inventorySeeds(saved);
  for (const kind of ["source-sink", "sink-sanitizer"] as const) {
    assert.equal(seeds[kind].total, 60);
    assert.equal(seeds[kind].results.length, 60);
    const last = seeds[kind].results.at(-1);
    assert.equal(last.function, "handler59");
    const full = queryInventory(saved, {
      kind,
      path: last.file,
      function: last.function,
    });
    assert.equal(full.total, 1);
    assert.equal(full.results[0].points.length, last.pointCount);
    assert.equal(full.results[0].leadId, last.leadId);
    const navigation = queryInventory(saved, {
      kind,
      view: "navigation",
      offset: 50,
      limit: 10,
    });
    assert.equal(navigation.total, 60);
    assert.equal(navigation.nextOffset, null);
    assert.equal(navigation.results.length, 10);
    assert.deepEqual(navigation.results.at(-1), last);
  }
  assert.deepEqual(seeds["source-sink"].results[0].roles, {
    source: ["env"],
    sink: ["process-exec"],
  });
  assert.ok(JSON.stringify(seeds).length < before.length);
  assert.equal(JSON.stringify(saved), before);
  assert.equal(seeds["entrypoint-guard"].total, 0);
  assert.deepEqual(inventorySeeds(inventory([]))["source-sink"].results, []);
  const changed = { ...saved, snapshot: "new-source-snapshot" };
  assert.notEqual(
    inventorySeeds(changed)["source-sink"].results[0].leadId,
    seeds["source-sink"].results[0].leadId,
  );
  assert.notEqual(
    seeds["source-sink"].results[0].leadId,
    seeds["sink-sanitizer"].results[0].leadId,
  );
});

test("navigation returns exact anchors and facets without code and full queries retain all evidence", () => {
  const input = point("source", "http-request", 2);
  const sink = point("sink", "process-exec", 3);
  const guard = point("guard", "authn", 4);
  for (const p of [input, sink, guard]) {
    p.where.function = "exports.handle";
    p.code = "synthetic source evidence\n".repeat(1000);
  }
  const saved = inventory([input, sink, guard]);
  const options = {
    kind: "source-sink" as const,
    path: "main.go",
    includeControls: true,
  };
  const full = queryInventory(saved, options);
  assert.deepEqual(queryInventory(saved, { ...options, view: "full" }), full);
  const nav = queryInventory(saved, { ...options, view: "navigation" });
  assert.equal(nav.view, "navigation");
  const row = nav.results[0];
  assert.equal(row.function, "exports.handle");
  assert.equal(row.leadId, full.results[0].leadId);
  assert.equal(row.pointCount, 2);
  assert.equal(row.controlCount, 1);
  assert.deepEqual(row.roles, {
    source: ["http-request"],
    sink: ["process-exec"],
  });
  assert.deepEqual(row.controls, { guard: ["authn"] });
  assert.equal("points" in row, false);
  assert.equal(
    JSON.stringify(nav).includes("synthetic source evidence"),
    false,
  );
  assert.deepEqual(
    queryInventory(saved, { ...options, function: row.function }).results[0]
      .points,
    [input, sink],
  );
  assert.deepEqual(
    queryInventory(saved, { ...options, function: row.function }).results[0]
      .controls,
    [guard],
  );
  assert.equal(
    queryInventory(saved, { ...options, view: "navigation", path: "other.go" })
      .total,
    0,
  );
  const locations = queryInventory(saved, {
    view: "navigation",
    role: "sink",
  }).results;
  const { code: _, ...expected } = sink;
  assert.deepEqual(locations, [expected]);
  assert.equal(queryInventory(saved).results[1].code, sink.code);
});
test("queries preserve external-source, distinct-site, test, scope, and presence semantics", () => {
  const input = point("source", "env", 2),
    sink = point("sink", "process-exec", 3);
  assert.equal(
    queryInventory(inventory([input, sink]), { kind: "source-sink" }).total,
    1,
  );
  assert.equal(
    queryInventory(inventory([input, point("sink", "process-exec", 2)]), {
      kind: "source-sink",
    }).total,
    0,
  );
  assert.equal(
    queryInventory(inventory([point("source", "file-read", 2), sink]), {
      kind: "source-sink",
    }).total,
    0,
  );
  assert.equal(
    queryInventory(inventory([point("source", "file-read", 2), sink]), {
      kind: "source-sink",
      allSources: true,
    }).total,
    1,
  );
  assert.equal(
    queryInventory(inventory([sink]), { kind: "sink-sanitizer" }).total,
    1,
  );
  assert.equal(
    queryInventory(inventory([sink, point("sanitizer", "allowlist", 4)]), {
      kind: "sink-sanitizer",
    }).total,
    0,
  );
  const entry = point("entrypoint", "http-handler", 1);
  assert.equal(
    queryInventory(inventory([entry]), { kind: "entrypoint-guard" }).total,
    1,
  );
  assert.equal(
    queryInventory(inventory([entry, point("guard", "authn", 2)]), {
      kind: "entrypoint-guard",
    }).total,
    0,
  );
  const testing = { ...input, where: { ...input.where, test: true } };
  assert.equal(queryInventory(inventory([testing])).total, 0);
  assert.equal(
    queryInventory(inventory([testing]), { includeTests: true }).total,
    1,
  );
  assert.equal(
    queryInventory(inventory([input, sink]), {
      role: "source",
      path: "other.go",
    }).total,
    0,
  );
  const adjacent = { ...sink, where: { ...sink.where, functionColumn: 30 } };
  assert.equal(
    queryInventory(inventory([input, adjacent]), { kind: "source-sink" }).total,
    0,
  );
});

test("control review retains operations with unrelated or late checks without claiming enforcement", () => {
  const source = point("source", "http-request", 2);
  const sink = point("sink", "process-exec", 3);
  const entry = point("entrypoint", "http-handler", 1);
  // A file-path sanitizer and a later authn check do not establish protection
  // for process execution. They must remain visible for source investigation.
  const sanitizer = point("sanitizer", "path-normalize", 4);
  const guard = point("guard", "authn", 5);
  const sibling = point("guard", "authz", 2);
  sibling.where.function = "other";
  const saved = inventory([source, sink, entry, sanitizer, guard, sibling]);
  const before = JSON.stringify(saved);
  for (const kind of [
    "source-sink",
    "sink-sanitizer",
    "entrypoint-guard",
  ] as const) {
    const query = { kind, path: "main.go", function: "f" };
    const legacy = queryInventory(saved, query);
    const review = queryInventory(saved, { ...query, includeControls: true });
    assert.equal(review.total, 1);
    const result = review.results[0];
    assert.deepEqual(result.controls, [sanitizer, guard]);
    assert.equal(result.controls.includes(sibling), false);
    if (kind === "source-sink") {
      assert.deepEqual(result.points, legacy.results[0].points);
      assert.equal(result.leadId, legacy.results[0].leadId);
      assert.equal("controls" in legacy.results[0], false);
    } else assert.equal(legacy.total, 0);
    const seeds = inventorySeeds(saved, { includeControls: true });
    assert.equal(seeds[kind].includeControls, true);
    assert.equal(seeds[kind].results[0].leadId, result.leadId);
    assert.deepEqual(seeds[kind].results[0].controls, {
      sanitizer: ["path-normalize"],
      guard: ["authn"],
    });
  }
  const filtered = queryInventory(saved, {
    kind: "sink-sanitizer",
    includeControls: true,
    role: "sink",
    facet: "process-exec",
    api: "fixture",
  });
  assert.equal(filtered.total, 1);
  assert.deepEqual(filtered.results[0].points, [sink]);
  assert.deepEqual(filtered.results[0].controls, [sanitizer, guard]);
  const noLocalChecks = queryInventory(inventory([sink]), {
    kind: "sink-sanitizer",
    includeControls: true,
  });
  assert.deepEqual(noLocalChecks.results[0].controls, []);
  const context = semanticMapModelContext({
    seeds: inventorySeeds(saved, { includeControls: true }),
  });
  assert.equal(context.seeds["sink-sanitizer"].includeControls, true);
  assert.deepEqual(context.seeds["sink-sanitizer"].files, [
    {
      path: "main.go",
      functions: 1,
      roles: { sink: ["process-exec"] },
      controls: { sanitizer: ["path-normalize"], guard: ["authn"] },
    },
  ]);
  assert.deepEqual(
    queryInventory(saved, { kind: "points", includeControls: true }),
    queryInventory(saved, { kind: "points" }),
  );
  assert.equal(JSON.stringify(saved), before);
});

test("JS/TS anchors distinguish same-line arrows, byte columns, nested functions, and module scope", () => {
  const file = "main.ts",
    text =
      "const π = 1; const left = () => input(); const right = () => execute();\ninput();";
  const sources = new Map([[file, Buffer.from(text)]]);
  const match = (id: string, fragment: string, line = 1) => ({
    check_id: id,
    path: file,
    start: {
      line,
      col:
        line === 1
          ? Buffer.byteLength(text.slice(0, text.indexOf(fragment))) + 1
          : 1,
    },
    extra: { lines: fragment },
  });
  const normalized = normalizePoints(
    [
      match("poi-go-source", "input()"),
      match("poi-go-sink", "execute()"),
      match("poi-go-source", "input()", 2),
    ],
    bundle.maps,
    "/snapshot",
    sources,
  );
  assert.equal(normalized.points[0].where.function, "left");
  assert.equal(normalized.points[1].where.function, "right");
  assert.notEqual(
    normalized.points[0].where.functionColumn,
    normalized.points[1].where.functionColumn,
  );
  assert.equal(normalized.points[2].where.function, "<module>");
  assert.deepEqual(
    normalized.functionSources.map((source: FunctionSource) => ({
      name: source.function,
      code: source.code,
      column: source.startColumn,
      endColumn: source.endColumn,
      digest: source.fileSha256,
    })),
    [
      { name: "left", code: "() => input()" },
      { name: "right", code: "() => execute()" },
    ].map(({ name, code }) => ({
      name,
      code,
      column: Buffer.byteLength(text.slice(0, text.indexOf(code))) + 1,
      endColumn:
        Buffer.byteLength(text.slice(0, text.indexOf(code) + code.length)) + 1,
      digest: createHash("sha256").update(text).digest("hex"),
    })),
  );
  assert.equal(
    queryInventory(inventory(normalized.points.slice(0, 2)), {
      kind: "source-sink",
    }).total,
    0,
  );
  assert.throws(
    () =>
      normalizePoints(
        [{ ...match("poi-go-source", "input()"), path: "../outside.ts" }],
        bundle.maps,
        "/snapshot",
        sources,
      ),
    /outside/,
  );
});

test("selected source follows nested anchors even when function names repeat", () => {
  const file = "src/nested.ts";
  const text = [
    "function outer() {",
    '  const same = () => { input(); execute("first"); };',
    "  return same;",
    "}",
    "function other() {",
    '  const same = () => { input(); execute("second"); };',
    "  return same;",
    "}",
  ].join("\n");
  const matches = text.split("\n").flatMap((line, index) => {
    if (!line.includes("input()")) return [];
    return [
      ["poi-go-source", "input()"],
      ["poi-go-sink", "execute("],
    ].map(([check_id, fragment]) => ({
      check_id,
      path: file,
      start: {
        line: index + 1,
        col: Buffer.byteLength(line.slice(0, line.indexOf(fragment))) + 1,
      },
      extra: { lines: line },
    }));
  });
  const normalized = normalizePoints(
    matches,
    bundle.maps,
    "/snapshot",
    new Map([[file, Buffer.from(text)]]),
  );
  const saved = {
    ...inventory(normalized.points),
    functionSources: normalized.functionSources,
  };
  const selected = queryInventory(saved, {
    kind: "source-sink",
    path: file,
    function: "same",
  });
  assert.equal(selected.total, 2);
  assert.deepEqual(
    selected.results.map(
      (row: { source: { code: string; startLine: number } }) => ({
        code: row.source.code,
        line: row.source.startLine,
      }),
    ),
    [
      { code: '() => { input(); execute("first"); }', line: 2 },
      { code: '() => { input(); execute("second"); }', line: 6 },
    ],
  );
  assert.notEqual(selected.results[0].leadId, selected.results[1].leadId);
  const directory = queryInventory(saved, {
    kind: "source-sink",
    path: "src",
    function: "same",
  });
  assert.equal(directory.total, 2);
  assert.ok(directory.results.every((row: object) => !("source" in row)));
});

test("selected JS function queries retain captured source across edits, worker scope and restart", async () => {
  const repo = path.join(root, "function-source-repo");
  const state = path.join(root, "function-source-state");
  const jsPlugin = path.join(root, "function-source-plugin");
  await mkdir(repo);
  await mkdir(path.join(jsPlugin, "semantic-maps"), { recursive: true });
  const jsBundle = {
    ...bundle,
    maps: bundle.maps.map((map) => ({
      ...map,
      id: "javascript",
      language: "javascript",
    })),
  };
  const compressed = brotliCompressSync(Buffer.from(JSON.stringify(jsBundle)));
  await writeFile(
    path.join(jsPlugin, "semantic-maps/bundle.json.br.000"),
    compressed,
  );
  await writeFile(
    path.join(jsPlugin, "semantic-maps/manifest.json"),
    JSON.stringify({
      ...jsBundle,
      parts: ["bundle.json.br.000"],
      sha256: createHash("sha256").update(compressed).digest("hex"),
    }),
  );
  const text = [
    "exports.handle = (req) => {",
    "  const value = req.body.value;",
    "  if (isAllowed(value)) execute(value);",
    "};",
    "exports.unselected = () => unrelated();",
    "",
  ].join("\n");
  await writeFile(path.join(repo, "handler.js"), text);
  await writeFile(path.join(repo, "outside.js"), text);
  const environment = {
    ...process.env,
    PATH: bin,
    NODE_OPTIONS: `--require=${JSON.stringify(preloader)}`,
  };
  const service = new SemanticMaps(jsPlugin, state, undefined, environment);
  const built = await service.ensure(repo);
  const reused = await service.ensure(repo);
  assert.equal(reused.inventoryId, built.inventoryId);
  assert.equal(reused.reused, true);
  const inventoryPath = path.join(
    state,
    "semantic-maps",
    built.inventoryId,
    "inventory.json",
  );
  const persisted = JSON.parse(await readFile(inventoryPath, "utf8"));
  const bindingDiagnostics = [
    {
      file: "handler.js",
      kind: "type-error",
      message: "Cannot resolve ExternalType\nModule unavailable",
    },
    {
      file: "outside.js",
      kind: "type-error",
      message: "Excluded file diagnostic details",
    },
    {
      file: null,
      kind: "project-error",
      message: "Unlocated project diagnostic details",
    },
  ];
  persisted.bindingDiagnosticContexts = [
    {
      language: "javascript",
      projectDiagnosticCount: 3,
      records: bindingDiagnostics,
    },
  ];
  persisted.callBindings = [
    {
      schemaVersion: 1,
      id: "synthetic-binding",
      language: "javascript",
      backend: "synthetic",
      provenance: { snapshot: persisted.snapshot },
      dispatch: "unresolved",
      receiver: "unresolved",
      status: "unresolved",
      call: { file: "handler.js", startLine: 3, endLine: 3 },
      arguments: [],
      target: null,
      bindings: [],
      gaps: ["callee-declaration-unresolved"],
      functionCandidates: [
        {
          file: "handler.js",
          function: "exports.handle",
          functionLine: 1,
          functionColumn: 18,
          test: false,
        },
      ],
      diagnosticContext: {
        projectDiagnosticCount: 3,
        records: [bindingDiagnostics[0]],
      },
    },
  ];
  await writeFile(inventoryPath, serializeInventory(persisted));
  const options = {
    kind: "source-sink" as const,
    path: "handler.js",
    function: "exports.handle",
    includeControls: true,
  };
  const selected = await service.query(repo, built.inventoryId, options);
  const helperQuery = {
    ...options,
    kind: "resolutions" as const,
    function: "exports.handle",
  };
  const helper = await service.query(repo, built.inventoryId, helperQuery);
  assert.deepEqual(
    helper.functionContexts[0].callBindings[0].diagnosticContext,
    persisted.callBindings[0].diagnosticContext,
  );
  assert.deepEqual(helper.bindingDiagnosticContexts[0].records, [
    bindingDiagnostics[0],
  ]);
  const detailed = await service.details(repo, built.inventoryId);
  assert.deepEqual(
    detailed.bindingDiagnosticContexts[0].records,
    bindingDiagnostics,
  );
  const diagnosticFile = await service.query(repo, built.inventoryId, {
    kind: "resolutions",
    path: "outside.js",
    includeControls: true,
  });
  assert.deepEqual(diagnosticFile.bindingDiagnosticContexts[0].records, [
    bindingDiagnostics[1],
  ]);
  assert.equal(helper.total, 0);
  assert.equal(helper.functionContexts.length, 1);
  assert.deepEqual(
    helper.functionContexts[0].source,
    selected.results[0].source,
  );
  const source = selected.results[0].source;
  assert.equal(selected.total, 1);
  assert.equal(
    source.code,
    text.slice(text.indexOf("(req)"), text.indexOf("};") + 1),
  );
  assert.equal(source.file, "handler.js");
  assert.equal(source.startLine, 1);
  assert.equal(source.startColumn, 18);
  assert.equal(source.endLine, 4);
  assert.equal(source.endColumn, 2);
  assert.equal(
    source.fileSha256,
    createHash("sha256").update(text).digest("hex"),
  );
  assert.equal(source.code.includes("unrelated"), false);
  assert.equal(selected.queryReceipt.snapshot, selected.snapshot);
  for (const query of [
    { kind: "source-sink" as const },
    { ...options, function: undefined },
    { ...options, path: undefined },
    { ...options, view: "navigation" as const },
  ]) {
    assert.ok(
      (await service.query(repo, built.inventoryId, query)).results.every(
        (row: object) => !("source" in row),
      ),
    );
  }
  await writeFile(path.join(repo, "handler.js"), "// replacement source\n");
  for (let restart = 0; restart < 2; restart++) {
    const worker = new SemanticMaps(
      jsPlugin,
      state,
      {
        targetPath: await realpath(repo),
        paths: ["handler.js"],
      },
      environment,
    );
    const historical = await worker.query(repo, built.inventoryId, options);
    assert.equal(historical.freshness, "stale");
    assert.deepEqual(historical.results[0].source, source);
    assert.equal(historical.results[0].leadId, selected.results[0].leadId);
    const historicalHelper = await worker.query(
      repo,
      built.inventoryId,
      helperQuery,
    );
    assert.equal(
      historicalHelper.bindingDiagnosticContexts[0].projectDiagnosticCount,
      3,
    );
    assert.deepEqual(historicalHelper.bindingDiagnosticContexts[0].records, [
      bindingDiagnostics[0],
    ]);
    assert.deepEqual(
      (await worker.details(repo, built.inventoryId))
        .bindingDiagnosticContexts[0].records,
      [bindingDiagnostics[0]],
    );
    assert.equal(historicalHelper.freshness, "stale");
    assert.deepEqual(
      historicalHelper.functionContexts,
      helper.functionContexts,
    );
    const excludedHelper = await worker.query(repo, built.inventoryId, {
      ...helperQuery,
      path: "outside.js",
    });
    assert.equal(excludedHelper.functionContexts, undefined);
    assert.equal(
      (
        await worker.query(repo, built.inventoryId, {
          ...options,
          path: "outside.js",
        })
      ).total,
      0,
    );
  }
  const excluded = new SemanticMaps(
    jsPlugin,
    state,
    {
      targetPath: await realpath(repo),
      excludePaths: ["handler.js"],
    },
    environment,
  );
  assert.equal(
    (await excluded.query(repo, built.inventoryId, options)).total,
    0,
  );
  const inventoryFile = path.join(
    state,
    "semantic-maps",
    built.inventoryId,
    "inventory.json",
  );
  const legacy = JSON.parse(await readFile(inventoryFile, "utf8"));
  delete legacy.functionSources;
  await writeFile(inventoryFile, JSON.stringify(legacy));
  const older = await service.query(repo, built.inventoryId, options);
  assert.equal(older.results[0].source, undefined);
  assert.deepEqual(older.results[0].points, selected.results[0].points);
});

test("artifact digests detect a mismatched bundle", async () => {
  const bad = path.join(root, "bad-plugin");
  await mkdir(path.join(bad, "semantic-maps"), { recursive: true });
  await writeFile(
    path.join(bad, "semantic-maps", "manifest.json"),
    JSON.stringify({ sha256: "wrong", parts: ["bundle.json.br.000"] }),
  );
  await writeFile(path.join(bad, "semantic-maps", "bundle.json.br.000"), bytes);
  await assert.rejects(loadMapBundle(bad), /does not match/);
});

function observePreparation(
  service: any,
  target: string,
  id: string,
  state: string,
  predicate: (context: any) => boolean,
) {
  return new Promise<any>((resolve, reject) => {
    const check = async () => {
      try {
        const context = await service.preparation(target, id);
        if (predicate(context)) {
          watcher.close();
          resolve(context);
        }
      } catch (error) {
        watcher.close();
        reject(error);
      }
    };
    const watcher = watch(
      path.join(state, "semantic-maps/preparations"),
      () => void check(),
    );
    void check();
  });
}

test(
  "background context returns before a gated engine, shares pending work, and survives independent readers",
  { timeout: 10000 },
  async (t) => {
    const repo = path.join(root, "background-source"),
      state = path.join(root, "background-state"),
      workflowState = path.join(root, "background-host");
    await mkdir(repo);
    const contents = "package main\nfunc handler(){}\n";
    await writeFile(path.join(repo, "main.go"), contents);
    const gate = path.join(root, "release-background");
    await writeFile(control, JSON.stringify({ waitForFile: gate }));
    await rm(marker, { force: true });
    const controller = new AbortController();
    t.after(() => controller.abort());
    const environment = {
      ...process.env,
      PATH: bin,
      NODE_OPTIONS: `--require=${JSON.stringify(preloader)}`,
    };
    const options = {
      pluginRoot: plugin,
      targetPath: repo,
      stateDirectory: state,
      workflowStateDirectory: workflowState,
      workflowId: "background-scan",
      execution: "background" as const,
      environment,
      signal: controller.signal,
    };
    let startedWatcher: ReturnType<typeof watch>;
    const started = new Promise<void>((resolve) => {
      startedWatcher = watch(root, (_event, file) => {
        if (file === "launch.json") {
          startedWatcher.close();
          resolve();
        }
      });
    });
    const [first, joined] = await Promise.all([
      prepareSemanticMapWorkflow(options),
      prepareSemanticMapWorkflow(options),
    ]);
    assert.equal(first.context.status, "preparing");
    assert.equal(first.context.preparationId, joined.context.preparationId);
    await started;
    const service = new SemanticMaps(plugin, state, undefined, environment);
    const id = first.context.preparationId as string;
    assert.equal((await service.preparation(repo, id)).status, "preparing");
    assert.equal(
      (
        await semanticMapReportContext(
          plugin,
          workflowState,
          "background-scan",
          repo,
        )
      ).status,
      "preparing",
    );
    const ready = observePreparation(
      service,
      repo,
      id,
      state,
      (context) => context.status === "ready",
    );
    await writeFile(gate, "release");
    const context = await ready;
    assert.equal(context.pointCount, 2);
    assert.ok(
      Date.parse(context.preparationStartedAt) <=
        Date.parse(context.preparationCompletedAt),
    );
    assert.equal(
      (await readSemanticMapWorkflow(workflowState, "background-scan"))
        .inventoryId,
      context.inventoryId,
    );
    assert.match(
      (await service.details(repo, context.inventoryId)).coverage.diagnostics,
      /token_SYNTHETIC_12345/,
    );
    assert.equal(
      (
        await semanticMapReportContext(
          plugin,
          workflowState,
          "background-scan",
          repo,
        )
      ).freshness,
      "current",
    );
    assert.equal(await readFile(path.join(repo, "main.go"), "utf8"), contents);
    await writeFile(
      path.join(repo, "main.go"),
      contents + "// edited after preparation\n",
    );
    assert.equal((await service.preparation(repo, id)).freshness, "stale");
    await writeFile(path.join(repo, "main.go"), contents);
    const foreign = path.join(root, "background-foreign");
    await mkdir(foreign);
    await assert.rejects(service.preparation(foreign, id), /does not belong/);
    const bound = new SemanticMaps(
      plugin,
      state,
      { targetPath: await realpath(repo), paths: ["main.go"] },
      environment,
    );
    await assert.rejects(bound.preparation(foreign, id), /coordinator-bound/);

    // An exited host is detected from persisted state; a resumed context starts
    // a new preparation while retaining the interrupted record.
    const ended = spawnSync(process.execPath, ["-e", ""], { env: process.env });
    const savedPath = path.join(
      state,
      "semantic-maps/preparations",
      `${id}.json`,
    );
    await writeFile(
      savedPath,
      JSON.stringify({ ...first.context, preparationProcessId: ended.pid }),
    );
    assert.equal(
      (await new SemanticMaps(plugin, state).preparation(repo, id)).status,
      "unavailable",
    );
    const restarted = await prepareSemanticMapWorkflow(options);
    assert.notEqual(restarted.context.preparationId, id);
    await observePreparation(
      service,
      repo,
      restarted.context.preparationId,
      state,
      (context) => context.status !== "preparing",
    );
    await writeFile(control, "{}");
  },
);

test(
  "cancelled and failed optional preparations preserve diagnostics without blocking source workflow context",
  { timeout: 10000 },
  async (t) => {
    const repo = path.join(root, "cancel-background-source"),
      state = path.join(root, "cancel-background-state");
    await mkdir(repo);
    await writeFile(path.join(repo, "main.go"), "package main\n");
    const environment = {
      ...process.env,
      PATH: bin,
      NODE_OPTIONS: `--require=${JSON.stringify(preloader)}`,
    };
    await writeFile(control, JSON.stringify({ wait: true }));
    await rm(marker, { force: true });
    const controller = new AbortController();
    t.after(() => controller.abort());
    const started = new Promise<void>((resolve) => {
      const watcher = watch(root, (_event, file) => {
        if (file === "launch.json") {
          watcher.close();
          resolve();
        }
      });
    });
    const options = {
      pluginRoot: plugin,
      targetPath: repo,
      stateDirectory: state,
      workflowId: "cancel-scan",
      environment,
      execution: "background" as const,
    };
    const pending = await prepareSemanticMapWorkflow({
      ...options,
      signal: controller.signal,
    });
    await started;
    const service = new SemanticMaps(plugin, state, undefined, environment);
    const stopped = observePreparation(
      service,
      repo,
      pending.context.preparationId,
      state,
      (context) => context.status !== "preparing",
    );
    controller.abort();
    assert.equal((await stopped).status, "unavailable");
    await writeFile(
      control,
      JSON.stringify({
        exit: 2,
        diagnostic: "engine failed with token_SYNTHETIC_FAILURE",
      }),
    );
    const failure = await prepareSemanticMapWorkflow({
      ...options,
      workflowId: "failed-scan",
    });
    const failed = await observePreparation(
      service,
      repo,
      failure.context.preparationId,
      state,
      (context) => context.status !== "preparing",
    );
    assert.equal(failed.status, "unavailable");
    assert.match(failed.diagnostic, /token_SYNTHETIC_FAILURE/);
    const deferred = await prepareSemanticMapWorkflow({
      ...options,
      execution: "deferred",
    });
    assert.equal(deferred.context.status, "deferred");
    await writeFile(control, "{}");
  },
);

test("model replies summarize large coverage while explicit details and point evidence remain complete", () => {
  const coverage = {
    mode: "compiler-enriched",
    supportedFiles: 1,
    unsupportedFiles: ["notes.txt"],
    skippedLinks: [],
    engineErrors: [],
    skippedFiles: [],
    limitations: ["Unresolved imports remain gaps."],
    diagnostics: "token_SYNTHETIC_12345\n".repeat(5000),
    compiler: {
      overlayRules: 2,
      resolutionDiagnostics: Array(5000).fill("#unresolved\tmodule"),
      diagnostics: "compiler diagnostic",
      limitations: ["Synthetic compiler gap"],
    },
  };
  const saved = {
    inventoryId: "fixture",
    targetPath: "/synthetic/source",
    coverage,
    seeds: inventorySeeds(
      inventory([point("source", "env", 2), point("sink", "process-exec", 3)]),
    ),
  };
  const before = JSON.stringify(saved);
  const model = semanticMapModelContext(saved);
  assert.equal(model.coverage.compiler.resolutionDiagnosticCount, 5000);
  assert.deepEqual(model.seeds["source-sink"].files, [
    {
      path: "main.go",
      functions: 1,
      roles: { source: ["env"], sink: ["process-exec"] },
    },
  ]);
  assert.equal(model.details.arguments.inventoryId, "fixture");
  const points = [point("source", "env", 2)];
  const query = semanticMapQueryResponse(
    {
      inventoryId: "fixture",
      coverage,
      queryReceipt: { id: "receipt" },
      results: points,
    },
    "/synthetic/source",
  );
  assert.deepEqual(query.results, points);
  assert.equal(query.queryReceipt.id, "receipt");
  assert.ok(
    JSON.stringify({
      content: [{ type: "text", text: JSON.stringify(query) }],
      structuredContent: query,
    }).length <
      before.length / 10,
  );
  assert.equal(JSON.stringify(saved), before);
  assert.match(saved.coverage.diagnostics, /token_SYNTHETIC_12345/);
});

test("coverage summaries retain per-language capabilities without implying oracle or relationship parity", () => {
  const languages = [
    {
      language: "go",
      maps: ["go"],
      supportedFiles: 1,
      capturedFunctions: 1,
      compilerOverlays: false,
      relationshipKinds: [],
    },
    {
      language: "javascript",
      maps: ["javascript", "javascript-ext-express"],
      supportedFiles: 1,
      capturedFunctions: 2,
      compilerOverlays: true,
      relationshipKinds: ["express-route-callback"],
    },
  ];
  const context = semanticMapModelContext({
    status: "ready",
    coverage: {
      languages,
      supportedFiles: 2,
      diagnostics: "complete diagnostics retained separately",
    },
  });
  assert.deepEqual(context.coverage.languages, languages);
  assert.equal(
    context.coverage.diagnosticCharacters,
    "complete diagnostics retained separately".length,
  );
});
