// Repeatable local integration proof using the built plugin and real Opengrep.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const sourceCheckout = process.argv[2];
if (!sourceCheckout)
  throw new Error(
    "Supply the semantic-maps source checkout with its installed local compiler toolchain.",
  );
const sdk = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pluginRoot = join(sdk, "_bundled_plugin");
const helpers = (
  await import(pathToFileURL(join(pluginRoot, "mcp/helpers.mjs")).href)
).default;
const root = await mkdtemp(join(tmpdir(), "codex-semantic-proof-"));
const targetPath = join(root, "source"),
  stateDirectory = join(root, "enriched-state");
await mkdir(targetPath);
const source = `import express, { type Request, type Response } from "express";
import { exec } from "node:child_process";
type Incoming = Request;
function identity<T>(value: T): T { return value; }
function handle(input: Incoming, outgoing: Response) {
  const payload = identity(input);
  exec(payload.body.command);
  outgoing.send("accepted");
}
const app = express();
app.post("/run", handle);
`;
const sourceFile = join(targetPath, "app.ts");
await writeFile(sourceFile, source);
await writeFile(
  join(targetPath, "unsupported.cs"),
  "// Synthetic unsupported-language fixture\n",
);
execFileSync(
  process.execPath,
  [
    join(sdk, "scripts/configure-local-semantic-compiler.mjs"),
    resolve(sourceCheckout),
    stateDirectory,
    "5",
  ],
  { stdio: ["ignore", "ignore", "inherit"] },
);
const prepare = (state, workflowId) =>
  helpers.prepareSemanticMapWorkflow({
    pluginRoot,
    targetPath,
    stateDirectory: state,
    workflowId,
  });
const baseline = (await prepare(join(root, "pattern-state"), "baseline"))
  .context;
const first = (await prepare(stateDirectory, "scan")).context;
assert.equal(baseline.status, "ready", baseline.diagnostic);
assert.equal(first.status, "ready", first.diagnostic);
assert.equal(baseline.seeds["source-sink"].total, 0);
assert.equal(first.seeds["source-sink"].total, 1);
assert.equal(first.coverage.mode, "compiler-enriched");
assert.deepEqual(first.coverage.unsupportedFiles, ["unsupported.cs"]);
const inventoryPath = join(
  stateDirectory,
  "semantic-maps",
  first.inventoryId,
  "inventory.json",
);
const original = await readFile(inventoryPath);
const inventory = JSON.parse(original);
assert.ok(
  inventory.points.some(
    (point) =>
      point.labels.origin === "compiler-overlay" &&
      point.labels.role === "source",
  ),
);
const reused = (await prepare(stateDirectory, "scan")).context;
assert.equal(reused.inventoryId, first.inventoryId);
assert.equal(reused.reused, true);
await writeFile(
  sourceFile,
  source.replace("exec(payload.body.command);", 'exec("echo synthetic");'),
);
const refreshed = (await prepare(stateDirectory, "remediation")).context;
assert.equal(refreshed.status, "ready", refreshed.diagnostic);
assert.notEqual(refreshed.inventoryId, first.inventoryId);
assert.equal(refreshed.freshness, "current");
assert.equal(refreshed.seeds["source-sink"].total, 0);
assert.deepEqual(await readFile(inventoryPath), original);
await writeFile(sourceFile, source);
const summary = {
  root,
  targetPath,
  stateDirectory,
  patternOnlySourceSinkGroups: baseline.seeds["source-sink"].total,
  compilerEnrichedSourceSinkGroups: first.seeds["source-sink"].total,
  overlayRules: first.coverage.compiler.overlayRules,
  inventoryId: first.inventoryId,
  reusedInventoryId: reused.inventoryId,
  refreshedInventoryId: refreshed.inventoryId,
  immutableOriginal: true,
  sourceCommit: first.artifact.source.commit,
};
await writeFile(
  join(root, "proof.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
);
console.log(JSON.stringify(summary, null, 2));
