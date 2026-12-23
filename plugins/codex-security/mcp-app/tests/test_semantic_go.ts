import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import type {
  Inventory,
  MapDefinition,
  GoCall,
  FunctionSource,
} from "../src/semantic-maps/types.ts";
import { importSource } from "./import-module.ts";
const define = {
  __filename: JSON.stringify(import.meta.filename),
  __dirname: JSON.stringify(import.meta.dirname),
};
const { goOracle, resolveGoCalls } = await importSource(
  "src/semantic-maps/go-oracle.ts",
  { define },
);
const { captureSource } = await importSource("src/semantic-maps/source.ts", {
  define,
});
const { queryInventory } = await importSource("src/semantic-maps/query.ts");
const root = await realpath(await mkdtemp(join(tmpdir(), "semantic-go-")));
after(() => rm(root, { recursive: true, force: true }));
const map = {
  id: "go",
  language: "go",
  coverage: { symbols: 1, mapped: 1, excluded: 0, unreviewed: 0 },
  labels: {},
  rules: [
    {
      name: "synthetic.yaml",
      sha256: "",
      yaml: JSON.stringify({
        rules: [{ metadata: { pkg: "example.invalid/framework" } }],
      }),
    },
  ],
} as MapDefinition;
const bundle = {
  schemaVersion: 1,
  source: { repository: "synthetic", commit: "a".repeat(40) },
  engine: { version: "synthetic", commit: "" },
  vocabulary: {},
  maps: [map],
};
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
test("Go compiler manifests join the immutable snapshot only within explicitly selected scope", async () => {
  const target = join(root, "snapshot");
  await mkdir(target);
  await writeFile(
    join(target, "go.mod"),
    "module example.invalid/app\ngo 1.26\n",
  );
  await writeFile(join(target, "go.sum"), "synthetic sums\n");
  await writeFile(join(target, "main.go"), "package app\n");
  const ordinary = await captureSource(target, {}, bundle);
  assert.equal(ordinary.compilerInputs, undefined);
  assert.ok(
    ordinary.unsupportedFiles.includes("go.mod"),
    JSON.stringify({
      files: ordinary.files,
      unsupported: ordinary.unsupportedFiles,
      target,
    }),
  );
  const saved = await captureSource(target, {}, bundle, undefined, {
    goCompilerInputs: true,
  });
  assert.deepEqual(
    saved.compilerInputs.map((file: any) => file.path),
    ["go.mod", "go.sum"],
  );
  assert.equal(saved.files.length, 1);
  await writeFile(
    join(target, "go.mod"),
    "module example.invalid/changed\ngo 1.26\n",
  );
  const changed = await captureSource(target, {}, bundle, undefined, {
    goCompilerInputs: true,
  });
  assert.notEqual(saved.snapshot, changed.snapshot);
  assert.notEqual(
    saved.compilerInputs[0].sha256,
    changed.compilerInputs[0].sha256,
  );
  const scoped = await captureSource(
    target,
    { paths: ["main.go"] },
    bundle,
    undefined,
    { goCompilerInputs: true },
  );
  assert.deepEqual(scoped.compilerInputs, []);
  assert.equal(scoped.contents.has("go.mod"), false);
});
async function fixture(label: string) {
  const directory = join(root, label),
    sourceRoot = join(directory, "source"),
    oracle = join(directory, "oracle");
  await mkdir(sourceRoot, { recursive: true });
  await writeFile(oracle, "trusted synthetic executable");
  return {
    config: {
      sourceCommit: "a".repeat(40),
      sourceDirectory: join(directory, "tool"),
      toolDirectory: "unused",
      nodeExecutable: process.execPath,
      pythonExecutable: "python",
      expressMajor: 5,
      go: {
        oracleExecutable: oracle,
        oracleSha256: sha("trusted synthetic executable"),
        goExecutable: join(directory, "bin", "go"),
        goVersion: "go1.26.6",
      },
    },
    maps: [map],
    files: ["caller.go", "callee.go"],
    compilerInputs: [{ path: "go.mod", sha256: "snapshot-mod" }],
    root: directory,
    sourceRoot,
    environment: {
      PATH: "inherited-path",
      LANG: label,
      GOFLAGS: "-toolexec=untrusted",
      GOWORK: "/live/go.work",
      GOTOOLCHAIN: "auto",
      GOPRIVATE: "*",
      GOAUTH: "unrelated credential command",
    },
  };
}
test("Go child requests isolate caches and intentionally override resolution settings without mutating scan environments", async () => {
  const a = await fixture("scan-a"),
    b = await fixture("scan-b");
  const observed: any[] = [];
  const execute = async (
    command: string,
    args: string[],
    cwd: string,
    env: NodeJS.ProcessEnv,
  ) => {
    observed.push({ command, args, cwd, env });
    assert.equal(env.GOWORK, "off");
    assert.equal(env.GOENV, "off");
    assert.equal(env.GOTOOLCHAIN, "local");
    assert.equal(env.GOFLAGS, "-mod=readonly");
    assert.equal(env.GOPROXY, "off");
    assert.equal(env.GOVCS, "*:off");
    assert.equal(env.GOPRIVATE, "");
    assert.equal(env.GOAUTH, undefined);
    assert.equal(env.ORACLE_EXT, "example.invalid/framework");
    if (args[0] === "env") return { code: 0, stdout: "go1.26.6\n", stderr: "" };
    if (args[0] === "mod")
      return { code: 0, stdout: JSON.stringify({ Replace: [] }), stderr: "" };
    if (args[0] === "list") return { code: 0, stdout: "", stderr: "" };
    if (command === "python")
      return { code: 1, stdout: "", stderr: "error: no overlay rules" };
    return {
      code: 0,
      stdout:
        "#file\t-\tcaller.go\t1\n#file\t-\tcallee.go\t1\n#call\tcallee.go:2\tcaller.go\t2\nfmt.Println\tcall\tcaller.go\t3\n",
      stderr: "warning: 1 package errors (results may be partial)\n",
    };
  };
  const [left, right] = await Promise.all([
    goOracle(a, execute),
    goOracle(b, execute),
  ]);
  assert.equal(left.coverage.analyzedModules, 1);
  assert.equal(left.coverage.apiUses, 1);
  assert.deepEqual(left.apiRows, [
    { api: "fmt.Println", form: "call", file: "caller.go", line: 3 },
  ]);
  assert.equal(right.calls.length, 1);
  assert.match(left.coverage.diagnostics, /package errors/);
  assert.equal(a.environment.GOTOOLCHAIN, "auto");
  const first = observed.find((row) => row.env.LANG === "scan-a"),
    second = observed.find((row) => row.env.LANG === "scan-b");
  assert.notEqual(first.env.GOCACHE, second.env.GOCACHE);
  assert.ok(first.env.GOCACHE.startsWith(a.root));
  assert.ok(second.env.GOCACHE.startsWith(b.root));
  assert.equal(
    first.env.PATH.split(process.platform === "win32" ? ";" : ":")[0],
    join(a.root, "bin"),
  );
});
test("Go oracle retains native literal, field-key and parameter-signature declaration records", async () => {
  const options = await fixture("native-forms");
  const execute = async (command: string, args: string[]) => {
    if (args[0] === "env") return { code: 0, stdout: "go1.26.6", stderr: "" };
    if (args[0] === "mod") return { code: 0, stdout: "{}", stderr: "" };
    if (args[0] === "list") return { code: 0, stdout: "", stderr: "" };
    if (command === "python")
      return { code: 1, stdout: "", stderr: "no overlay rules" };
    return {
      code: 0,
      stdout: [
        "#file\t-\tcaller.go\t1",
        "net/url.URL\tlit\tcaller.go\t2",
        "net/url.URL.Scheme\tkey\tcaller.go\t2",
        "net/http.HandlerFunc\tdecl\tcaller.go\t3",
        "",
      ].join("\n"),
      stderr: "",
    };
  };
  const result = await goOracle(options, execute);
  assert.deepEqual(result.apiRows, [
    { api: "net/url.URL", form: "lit", file: "caller.go", line: 2 },
    { api: "net/url.URL.Scheme", form: "key", file: "caller.go", line: 2 },
    { api: "net/http.HandlerFunc", form: "decl", file: "caller.go", line: 3 },
  ]);
  assert.equal(result.coverage.apiUses, 3);
});
test("Go compiler does not follow local replacements outside captured input or run without a captured module", async () => {
  const options = await fixture("outside");
  let oracleRuns = 0;
  const execute = async (command: string, args: string[]) => {
    if (args[0] === "env") return { code: 0, stdout: "go1.26.6", stderr: "" };
    if (args[0] === "mod")
      return {
        code: 0,
        stdout: JSON.stringify({
          Replace: [{ New: { Path: "../../outside" } }],
        }),
        stderr: "full module diagnostic",
      };
    oracleRuns++;
    throw new Error("must not run");
  };
  const blocked = await goOracle(options, execute);
  assert.equal(oracleRuns, 0);
  assert.equal(blocked.coverage.analyzedModules, 0);
  assert.match(blocked.coverage.diagnostics, /full module diagnostic/);
  assert.match(blocked.coverage.limitations.join(" "), /outside the captured/);
  const absent = await goOracle(
    { ...(await fixture("missing-module")), compilerInputs: [] },
    execute,
  );
  assert.match(absent.coverage.limitations.join(" "), /No go.mod/);
  assert.equal(oracleRuns, 0);
  const mismatch = {
    ...options,
    config: {
      ...options.config,
      go: { ...options.config.go, oracleSha256: "wrong" },
    },
  };
  await assert.rejects(goOracle(mismatch, execute), /digest/);
});
const body = (
  file: string,
  name: string,
  line: number,
  column = 1,
): FunctionSource => ({
  file,
  function: name,
  startLine: line,
  startColumn: column,
  endLine: line + 1,
  endColumn: 2,
  fileSha256: "file-hash",
  code: `func ${name}() {}`,
});
const bodies = [body("caller.go", "Call", 2), body("callee.go", "Target", 2)];
const declarations = bodies.map((source) => ({
  check_id: "semantic-go-declaration",
  path: source.file,
  start: { line: source.startLine, col: source.startColumn },
  end: { line: source.endLine, col: source.endColumn },
  extra: {
    metavars: {
      $F: {
        abstract_content: source.function,
        start: { line: source.startLine },
      },
    },
  },
}));
test("Go declaration addresses resolve uniquely and leave same-line or missing identities explicit", () => {
  const raw = [
    {
      caller: { file: "caller.go", line: 2 },
      callee: { file: "callee.go", line: 2 },
    },
  ];
  const resolved = resolveGoCalls(raw, declarations, bodies, "/snapshot");
  assert.equal(resolved[0].caller.reference.function, "Call");
  assert.equal(resolved[0].callee.reference.function, "Target");
  const ambiguous = resolveGoCalls(
    raw,
    [...declarations, { ...declarations[1], start: { line: 2, col: 30 } }],
    [...bodies, body("callee.go", "Other", 2, 30)],
    "/snapshot",
  );
  assert.equal(ambiguous[0].callee.reference, undefined);
  assert.match(ambiguous[0].unresolved, /unique/);
});
test("Go call queries deliver captured endpoints once, preserve navigation and state unavailable facts on legacy snapshots", () => {
  const calls = resolveGoCalls(
    [
      {
        caller: { file: "caller.go", line: 2 },
        callee: { file: "callee.go", line: 2 },
      },
    ],
    declarations,
    bodies,
    "/snapshot",
  );
  const inventory = {
    schemaVersion: 1,
    id: "fixture",
    snapshot: "captured",
    points: [],
    functionSources: bodies,
    goCalls: calls,
  } as unknown as Inventory;
  const query = {
    kind: "calls" as const,
    path: "callee.go",
    function: "Target",
  };
  const full = queryInventory(inventory, query);
  assert.equal(full.results.length, 1);
  assert.deepEqual(full.callSources, bodies);
  assert.ok(full.results[0].leadId);
  assert.match(full.callContextLimitations.join(" "), /runtime/);
  const nav = queryInventory(inventory, { ...query, view: "navigation" });
  assert.equal(nav.callSources, undefined);
  assert.deepEqual(nav.results, full.results);
  assert.equal(
    queryInventory(inventory, { ...query, path: "unrelated.go" }).results
      .length,
    0,
  );
  const legacy = queryInventory({ ...inventory, goCalls: undefined }, query);
  assert.match(legacy.callContextLimitations.join(" "), /no Go oracle/);
  assert.equal(legacy.results.length, 0);
});

test("nested Go module rows retain root-relative addresses, type facts and scoped file identities", async () => {
  const options = await fixture("nested");
  options.files = ["child/caller.go", "child/callee.go"];
  options.compilerInputs = [{ path: "child/go.mod", sha256: "nested-mod" }];
  await mkdir(join(options.sourceRoot, "child"));
  const execute = async (command: string, args: string[]) => {
    if (args[0] === "env") return { code: 0, stdout: "go1.26.6", stderr: "" };
    if (args[0] === "mod") return { code: 0, stdout: "{}", stderr: "" };
    if (args[0] === "list")
      return {
        code: 0,
        stdout: "dependency unavailable offline\n",
        stderr: "",
      };
    if (command === "python")
      return { code: 1, stdout: "", stderr: "error: no overlay rules" };
    return {
      code: 0,
      stdout:
        "#file\t-\tcaller.go\t1\n#call\tcallee.go:2\tcaller.go\t3\nfmt.Println\tref\tcaller.go\t4\n#fact\tident\t.\tvalue\tos.File\n",
      stderr: "",
    };
  };
  const result = await goOracle(options, execute);
  assert.equal(result.calls[0].caller.file, "child/caller.go");
  assert.deepEqual(result.apiRows, [
    { api: "fmt.Println", form: "ref", file: "child/caller.go", line: 4 },
  ]);
  assert.equal(result.calls[0].callee.file, "child/callee.go");
  assert.deepEqual(result.coverage.checkedFiles, ["child/caller.go"]);
  assert.match(result.coverage.diagnostics, /dependency unavailable/);
});
test("Go endpoint resolution uses the callee name line while retaining the complete declaration span", () => {
  const source = body("callee.go", "Target", 1);
  const split = {
    ...declarations[1],
    start: { line: 1, col: 1 },
    extra: {
      metavars: { $F: { abstract_content: "Target", start: { line: 2 } } },
    },
  };
  const calls = resolveGoCalls(
    [
      {
        caller: { file: "caller.go", line: 2 },
        callee: { file: "callee.go", line: 2 },
      },
    ],
    [declarations[0], split],
    [bodies[0], source],
    "/snapshot",
  );
  assert.equal(calls[0].callee.reference.functionLine, 1);
  assert.equal(calls[0].unresolved, undefined);
});
