import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { importSource } from "./import-module.ts";
import type { Inventory, MapDefinition } from "../src/semantic-maps/types.ts";
const define = {
  __filename: JSON.stringify(import.meta.filename),
  __dirname: JSON.stringify(import.meta.dirname),
};
const { readJavascriptResolutions, resolveJavascriptApis } = await importSource(
  "src/semantic-maps/javascript-resolutions.ts",
);
const { compilerOverlay } = await importSource(
  "src/semantic-maps/compiler.ts",
  { define },
);
const { normalizePoints } = await importSource(
  "src/semantic-maps/normalize.ts",
  { define },
);
const { queryInventory } = await importSource("src/semantic-maps/query.ts");
const root = await realpath(
  await mkdtemp(join(tmpdir(), "semantic-compiler-resolutions-")),
);
after(() => rm(root, { recursive: true, force: true }));
const map = {
  id: "javascript",
  language: "javascript",
  coverage: { symbols: 1, mapped: 1, excluded: 0, unreviewed: 0 },
  labels: { one: { api: "fs.writeFile", role: "sink", facet: "file-write" } },
  rules: [],
} as MapDefinition;
const tsv =
  "#node\tv26\t-\t0\n#typings\tpinned\t-\t0\n#count\tdeclare-global\t<express5>/types.d.ts\t1\n#unresolved\tunknown-module\tuse.ts\t1\n#file\t-\tuse.ts\t1\n#literal\tfs.writeFile\tuse.ts\t3\t0,1\n#framework\tfs.writeFile\tuse.ts\t3\nfs.writeFile\tread\tuse.ts\t3\nfs.writeFile\tcall\tuse.ts\t3\tshape=maker\nurl.URL\tnew\tuse.ts\t4\nprocess.exitCode\twrite\tuse.ts\t5\nprocess.beforeExit\tevent\tuse.ts\t6\n";
test("JS/TS resolution decoding retains native forms, source-only facts and line-level annotations", () => {
  const facts = readJavascriptResolutions(tsv, ["use.ts"]);
  assert.deepEqual(facts.checkedFiles, ["use.ts"]);
  assert.deepEqual(
    facts.rows.map((row: any) => row.form),
    ["read", "call", "new", "write", "event"],
  );
  assert.equal(facts.rows[1].oracleShape, "maker");
  assert.equal(
    facts.literalArguments
      .get(JSON.stringify(["fs.writeFile", "use.ts", 3]))
      .join(","),
    "0,1",
  );
  assert.throws(
    () =>
      readJavascriptResolutions(tsv.replaceAll("use.ts", "outside.ts"), [
        "use.ts",
      ]),
    /outside selected/,
  );
  assert.throws(
    () =>
      readJavascriptResolutions(tsv + "fs.writeFile\tref\tuse.ts\t3\n", [
        "use.ts",
      ]),
    /Unknown JavaScript/,
  );
});
test("JS/TS API-only functions receive captured source without fabricated POIs or call coercion", () => {
  const text =
    "import * as fs from 'node:fs';\nexport function value() {\n  return fs.writeFile; // é\n}\n";
  const facts = readJavascriptResolutions(
    "#file\t-\tuse.ts\t1\n#literal\tfs.writeFile\tuse.ts\t3\t0\nfs.writeFile\tread\tuse.ts\t3\n",
    ["use.ts"],
  );
  const sources = new Map([["use.ts", Buffer.from(text)]]);
  const normalized = normalizePoints(
    [],
    [map],
    "/snapshot",
    sources,
    undefined,
    [],
    facts.rows,
  );
  assert.equal(normalized.points.length, 0);
  assert.equal(normalized.functionSources.length, 1);
  const resolutions = resolveJavascriptApis(
    facts,
    [map],
    sources,
    normalized.functionSources,
  );
  assert.equal(resolutions[0].form, "read");
  assert.equal(resolutions[0].catalogLabels[0].role, "sink");
  assert.deepEqual(resolutions[0].literalArgumentIndexes, []);
  assert.equal(
    resolutions[0].source.endColumn,
    Buffer.byteLength(resolutions[0].source.code) + 1,
  );
  const inventory = {
    id: "fixture",
    snapshot: "captured",
    points: [],
    functionSources: normalized.functionSources,
    javascriptResolutions: resolutions,
  } as unknown as Inventory;
  const query = {
    kind: "resolutions" as const,
    path: "use.ts",
    function: "value",
  };
  const full = queryInventory(inventory, query);
  assert.equal(full.total, 1);
  assert.equal(full.resolutionSources.length, 1);
  assert.ok(full.resolutionSources[0].code.includes("return fs.writeFile"));
  assert.equal(full.resolutionAvailability.javascript, true);
  const nav = queryInventory(inventory, { ...query, view: "navigation" });
  assert.equal(nav.results[0].source.code, undefined);
  assert.equal(nav.resolutionSources, undefined);
  assert.equal(nav.results[0].leadId, full.results[0].leadId);
});
test("JS/TS compiler results retain diagnostics and API facts independently of empty overlays", async () => {
  const directory = join(root, "compiler");
  await mkdir(directory);
  const environment = {
    PATH: "path",
    HOME: root,
    LANG: "C",
    NODE_OPTIONS: "-must-not-reach-child",
  };
  let calls = 0;
  const result = await compilerOverlay(
    {
      toolchain: {
        digest: "config-digest",
        config: {
          sourceCommit: "a".repeat(40),
          sourceDirectory: join(root, "trusted-tool"),
          toolDirectory: join(root, "deps"),
          nodeExecutable: "node",
          pythonExecutable: "python",
          expressMajor: 5,
        },
      },
      sourceCommit: "a".repeat(40),
      maps: [map],
      files: ["use.ts"],
      root: directory,
      sourceRoot: join(directory, "source"),
      environment,
    },
    async (
      _command: string,
      _args: string[],
      _cwd: string,
      env: NodeJS.ProcessEnv,
    ) => {
      assert.equal(env.NODE_OPTIONS, undefined);
      calls++;
      return calls === 1
        ? { code: 0, stdout: tsv, stderr: "full oracle diagnostic" }
        : { code: 1, stdout: "", stderr: "no overlay rules" };
    },
  );
  assert.equal(result.resolutionFacts.rows.length, 5);
  assert.equal(result.labels.size, 0);
  assert.ok(
    result.coverage.resolutionDiagnostics.some((row: string) =>
      row.startsWith("#unresolved"),
    ),
  );
  assert.match(result.coverage.diagnostics, /full oracle diagnostic/);
  assert.equal(environment.NODE_OPTIONS, "-must-not-reach-child");
});
