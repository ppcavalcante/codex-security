import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import type {
  Inventory,
  MapDefinition,
  FunctionSource,
} from "../src/semantic-maps/types.ts";
import { importSource } from "./import-module.ts";
const define = {
  __filename: JSON.stringify(import.meta.filename),
  __dirname: JSON.stringify(import.meta.dirname),
};
const { pythonOracle, resolvePythonApis } = await importSource(
  "src/semantic-maps/python-oracle.ts",
  { define },
);
const { captureSource } = await importSource("src/semantic-maps/source.ts", {
  define,
});
const { queryInventory } = await importSource("src/semantic-maps/query.ts", {
  define,
});
const root = await realpath(await mkdtemp(join(tmpdir(), "semantic-python-")));
after(() => rm(root, { recursive: true, force: true }));
const map = {
  id: "python",
  language: "python",
  coverage: { symbols: 1, mapped: 1, excluded: 0, unreviewed: 0 },
  labels: {
    one: { api: "pathlib.Path.write_text", role: "sink", facet: "file-write" },
  },
  rules: [],
} as MapDefinition;
const bundle = {
  schemaVersion: 1,
  source: { repository: "synthetic", commit: "a".repeat(40) },
  engine: { version: "synthetic", commit: "" },
  vocabulary: {},
  maps: [map],
};
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
test("Python stub edits invalidate only snapshots that captured their selected inputs", async () => {
  const target = join(root, "snapshot");
  await mkdir(target);
  await writeFile(join(target, "use.py"), "import fixture\n");
  await writeFile(join(target, "fixture.pyi"), "value: str\n");
  const ordinary = await captureSource(target, {}, bundle);
  assert.equal(ordinary.compilerInputs, undefined);
  const saved = await captureSource(target, {}, bundle, undefined, {
    pythonCompilerInputs: true,
  });
  assert.deepEqual(
    saved.compilerInputs.map((file: any) => file.path),
    ["fixture.pyi"],
  );
  assert.equal(saved.files.length, 1);
  await writeFile(join(target, "fixture.pyi"), "value: int\n");
  const changed = await captureSource(target, {}, bundle, undefined, {
    pythonCompilerInputs: true,
  });
  assert.notEqual(saved.snapshot, changed.snapshot);
  const scoped = await captureSource(
    target,
    { paths: ["use.py"] },
    bundle,
    undefined,
    { pythonCompilerInputs: true },
  );
  assert.deepEqual(scoped.compilerInputs, []);
  assert.equal(scoped.contents.has("fixture.pyi"), false);
});
async function fixture(label: string) {
  const directory = join(root, label),
    sourceDirectory = join(directory, "tool"),
    sourceRoot = join(directory, "source"),
    oracleDirectory = join(sourceDirectory, "tools/oracle/python");
  await mkdir(sourceRoot, { recursive: true });
  await mkdir(oracleDirectory, { recursive: true });
  for (const name of ["oracle", "resolve"])
    await writeFile(join(oracleDirectory, name + ".py"), name);
  return {
    config: {
      sourceCommit: "a".repeat(40),
      sourceDirectory,
      toolDirectory: "unused",
      nodeExecutable: process.execPath,
      pythonExecutable: "base-python",
      expressMajor: 5,
      python: {
        executable: join(directory, "python"),
        platform: "darwin",
        sourceSha256: { oracle: sha("oracle"), resolve: sha("resolve") },
      },
    },
    maps: [map],
    files: ["use.py"],
    root: directory,
    sourceRoot,
    environment: {
      PATH: "inherited-path",
      LANG: label,
      PYTHONPATH: "/live-target",
      MYPYPATH: "/live-stubs",
      PYTHONHOME: "/unrelated-runtime",
    },
  };
}
test("Python child requests use the pinned interpreter and isolated trusted script path per scan", async () => {
  const observed: any[] = [];
  const a = await fixture("scan-a"),
    b = await fixture("scan-b");
  const execute = async (
    command: string,
    args: string[],
    cwd: string,
    env: NodeJS.ProcessEnv,
  ) => {
    observed.push({ command, args, cwd, env });
    assert.equal(env.PYTHONPATH, undefined);
    assert.equal(env.MYPYPATH, undefined);
    assert.equal(env.PYTHONHOME, undefined);
    assert.deepEqual(args.slice(0, 3), ["-I", "-B", "-c"]);
    assert.equal(args.at(-1), "darwin");
    return {
      code: 0,
      stdout:
        "#file\t-\tuse.py\t1\npathlib.Path.write_text\tcall\tuse.py\t2\n#count\tambiguous\tuse.py\t3\n",
      stderr: "full diagnostic",
    };
  };
  const [left, right] = await Promise.all([
    pythonOracle(a, execute),
    pythonOracle(b, execute),
  ]);
  assert.equal(left.coverage.resolvedApiUses, 1);
  assert.deepEqual(left.coverage.counts, { ambiguous: 1 });
  assert.deepEqual(left.coverage.resolutionDiagnostics, [
    "#count\tambiguous\tuse.py\t3",
  ]);
  assert.equal(left.coverage.diagnostics, "full diagnostic");
  assert.equal(right.rows.length, 1);
  assert.notEqual(observed[0].cwd, observed[1].cwd);
  assert.notEqual(observed[0].command, observed[1].command);
  assert.equal(a.environment.PYTHONPATH, "/live-target");
  const mismatch = {
    ...a,
    config: {
      ...a.config,
      python: {
        ...a.config.python,
        sourceSha256: { ...a.config.python.sourceSha256, resolve: "wrong" },
      },
    },
  };
  await assert.rejects(pythonOracle(mismatch, execute), /digest/);
});
test("failed Python resolution preserves diagnostics without accepting partial facts", async () => {
  const result = await pythonOracle(await fixture("failure"), async () => ({
    code: 2,
    stdout: "pathlib.Path.write_text\tcall\tuse.py\t2\n",
    stderr: "oracle: pin mismatch",
  }));
  assert.deepEqual(result.rows, []);
  assert.equal(result.coverage.resolvedApiUses, 0);
  assert.match(result.coverage.limitations.join(" "), /no partial/);
  assert.equal(result.coverage.diagnostics, "oracle: pin mismatch");
  const options = await fixture("outside");
  await assert.rejects(
    pythonOracle(options, async () => ({
      code: 0,
      stdout: "#file\t-\toutside.py\t1\n",
      stderr: "",
    })),
    /outside selected/,
  );
});
const text =
  "def outer():\n    def inner():\n        return target.write_text('é')\n    return inner\n";
const bodies: FunctionSource[] = [
  {
    file: "use.py",
    function: "outer",
    startLine: 1,
    startColumn: 1,
    endLine: 4,
    endColumn: 17,
    fileSha256: sha(text),
    code: text.trimEnd(),
  },
  {
    file: "use.py",
    function: "inner",
    startLine: 2,
    startColumn: 5,
    endLine: 3,
    endColumn: 45,
    fileSha256: sha(text),
    code: "def inner():\n        return target.write_text('é')",
  },
];
const rows = resolvePythonApis(
  [{ api: "pathlib.Path.write_text", form: "ref", file: "use.py", line: 3 }],
  [map],
  new Map([["use.py", Buffer.from(text)]]),
  bodies,
);
const inventory = {
  schemaVersion: 1,
  id: "fixture",
  snapshot: "captured",
  points: [],
  functionSources: bodies,
  pythonResolutions: rows,
} as unknown as Inventory;
test("Python resolution facts retain forms, catalog labels, UTF-8 captured lines and all structural candidates", () => {
  assert.equal(rows[0].form, "ref");
  assert.equal(rows[0].catalogLabels[0].role, "sink");
  assert.equal(rows[0].functionCandidates.length, 2);
  assert.equal(
    rows[0].source.endColumn,
    Buffer.byteLength(rows[0].source.code) + 1,
  );
  const query = {
    kind: "resolutions" as const,
    path: "use.py",
    function: "inner",
    role: "sink" as const,
  };
  const full = queryInventory(inventory, query);
  assert.equal(full.results.length, 1);
  assert.deepEqual(full.resolutionSources, bodies);
  assert.ok(full.results[0].leadId);
  assert.match(full.resolutionContextLimitations.join(" "), /not.*call/);
  const nav = queryInventory(inventory, { ...query, view: "navigation" });
  assert.equal(nav.results[0].source.code, undefined);
  assert.equal(nav.resolutionSources, undefined);
  assert.equal(nav.results[0].leadId, full.results[0].leadId);
  assert.equal(
    queryInventory(inventory, { ...query, role: "source" }).results.length,
    0,
  );
  assert.equal(
    queryInventory(inventory, { ...query, path: "unrelated.py" }).results
      .length,
    0,
  );
  const edited = queryInventory({ ...inventory, snapshot: "changed" }, query);
  assert.notEqual(edited.results[0].leadId, full.results[0].leadId);
  const legacy = queryInventory(
    { ...inventory, pythonResolutions: undefined },
    query,
  );
  assert.match(
    legacy.resolutionContextLimitations.join(" "),
    /no Python resolution/,
  );
});
test("selected POI compositions attach resolution context without promoting catalog roles into POIs", () => {
  const point = {
    id: "one",
    where: {
      file: "use.py",
      function: "outer",
      functionLine: 1,
      functionColumn: 1,
      line: 3,
      column: 1,
      endLine: 3,
      endColumn: 5,
      test: false,
    },
    labels: { api: "synthetic.write", role: "sink", facet: "file-write" },
    code: "target.write_text",
  };
  const query = {
    kind: "sink-sanitizer" as const,
    path: "use.py",
    function: "outer",
  };
  const full = queryInventory(
    { ...inventory, points: [point] } as unknown as Inventory,
    query,
  );
  assert.equal(full.results[0].relatedResolutions, 1);
  assert.equal(full.results[0].resolutionContexts[0].form, "ref");
  assert.equal(full.results[0].points.length, 1);
  assert.deepEqual(full.resolutionSources, [bodies[1]]);
  const nav = queryInventory(
    { ...inventory, points: [point] } as unknown as Inventory,
    { ...query, view: "navigation" },
  );
  assert.equal(nav.results[0].relatedResolutions, 1);
  assert.equal(nav.results[0].resolutionContexts, undefined);
  assert.equal(nav.results[0].source, undefined);
});
