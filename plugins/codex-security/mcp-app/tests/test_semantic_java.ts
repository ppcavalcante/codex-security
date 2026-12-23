import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import type {
  FunctionSource,
  Inventory,
  MapDefinition,
} from "../src/semantic-maps/types.ts";
import { importSource } from "./import-module.ts";
const define = {
  __filename: JSON.stringify(import.meta.filename),
  __dirname: JSON.stringify(import.meta.dirname),
};
const { javaOracle, resolveJavaApis } = await importSource(
  "src/semantic-maps/java-oracle.ts",
  { define },
);
const { queryInventory } = await importSource("src/semantic-maps/query.ts", {
  define,
});
const root = await realpath(await mkdtemp(join(tmpdir(), "semantic-java-")));
after(() => rm(root, { recursive: true, force: true }));
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const fingerprint =
  "vendor=Synthetic;runtime=27;ct.sym=synthetic-ct;modules=synthetic-modules";
const surface = `# jdk-fingerprint: ${fingerprint}\n`;
const map = {
  id: "java",
  language: "java",
  coverage: { symbols: 1, mapped: 1, excluded: 0, unreviewed: 0 },
  labels: {
    one: {
      api: "java.nio.file.Files.exists",
      role: "guard",
      facet: "file-exists",
    },
  },
  rules: [],
} as MapDefinition;
async function fixture(label: string) {
  const directory = join(root, label),
    sourceRoot = join(directory, "source"),
    sourceDirectory = join(directory, "tool");
  await mkdir(sourceRoot, { recursive: true });
  await mkdir(join(sourceDirectory, "tools/oracle/java"), { recursive: true });
  await mkdir(join(sourceDirectory, "coverage"));
  await writeFile(
    join(sourceDirectory, "tools/oracle/java/JavaMap.java"),
    "trusted synthetic oracle",
  );
  await writeFile(
    join(sourceDirectory, "coverage/java-api-surface.txt"),
    surface,
  );
  return {
    config: {
      sourceCommit: "a".repeat(40),
      sourceDirectory,
      toolDirectory: "unused",
      nodeExecutable: process.execPath,
      pythonExecutable: "base-python",
      expressMajor: 5,
      java: {
        executable: join(directory, "jdk/bin/java"),
        oracleSha256: sha("trusted synthetic oracle"),
        surfaceSha256: sha(surface),
      },
    },
    maps: [map],
    files: ["Use.java", "Broken.java"],
    root: directory,
    sourceRoot,
    environment: {
      PATH: "inherited-path",
      LANG: label,
      JAVA_TOOL_OPTIONS: "-injected-agent",
      JDK_JAVA_OPTIONS: "-injected-options",
      _JAVA_OPTIONS: "-injected-more",
      JDK_JAVAC_OPTIONS: "-injected-processor",
      CLASSPATH: "live-target",
      JAVA_HOME: "unrelated-jdk",
    },
  };
}
async function sidecars(
  args: string[],
  spans = "Use.java\t1\t4\tmember\tSYNTHETIC_KEY\t1\n",
) {
  await writeFile(args[args.indexOf("--spans") + 1], "#spans\t1\n" + spans);
  await writeFile(
    args[args.indexOf("--shapes") + 1],
    "#shapes\tstatic-call,method-ref\njava.nio.file.Files.exists\tmethod-ref\tUse.java\t3\n",
  );
}
const output = `#jdk\t${fingerprint}\t-\t0\n#file\t-\tUse.java\t1\njava.nio.file.Files.exists\tref\tUse.java\t3\n#count\terror-file\tBroken.java\t2\n`;
test("Java child requests select each pinned runtime with isolated classpaths and no inherited JVM injection settings", async () => {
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
    assert.equal(args[0], "--class-path");
    assert.equal(args[args.indexOf("--classpath") + 1], "");
    assert.equal(args[args.indexOf("--jars") + 1], args[1]);
    assert.ok(args[1].startsWith(cwd));
    for (const key of [
      "JAVA_HOME",
      "JAVA_TOOL_OPTIONS",
      "JDK_JAVA_OPTIONS",
      "_JAVA_OPTIONS",
      "JDK_JAVAC_OPTIONS",
      "CLASSPATH",
    ])
      assert.equal(env[key], undefined, key);
    await sidecars(args);
    return { code: 0, stdout: output, stderr: "complete diagnostic text" };
  };
  const [left, right] = await Promise.all([
    javaOracle(a, execute),
    javaOracle(b, execute),
  ]);
  assert.equal(left.coverage.jdkFingerprint, fingerprint);
  assert.deepEqual(left.coverage.counts, { "error-file": 1 });
  assert.deepEqual(left.coverage.resolutionDiagnostics, [
    "#count\terror-file\tBroken.java\t2",
  ]);
  assert.equal(left.coverage.diagnostics, "complete diagnostic text");
  assert.equal(right.rows[0].form, "ref");
  assert.notEqual(observed[0].command, observed[1].command);
  assert.notEqual(observed[0].args[1], observed[1].args[1]);
  assert.equal(a.environment.JAVA_TOOL_OPTIONS, "-injected-agent");
});
test("Java pin and upstream failures retain diagnostics without accepting partial sidecars", async () => {
  const options = await fixture("failure");
  const failed = await javaOracle(options, async () => ({
    code: 4,
    stdout: output,
    stderr: "JavaMap: the JDK fingerprint differs",
  }));
  assert.deepEqual(failed.rows, []);
  assert.deepEqual(failed.suppressions, []);
  assert.equal(failed.coverage.jdkFingerprint, undefined);
  assert.equal(failed.succeeded, false);
  assert.match(failed.coverage.diagnostics, /fingerprint differs/);
  assert.match(failed.coverage.limitations.join(" "), /no partial/);
  await assert.rejects(
    javaOracle(
      {
        ...options,
        config: {
          ...options.config,
          java: { ...options.config.java, oracleSha256: "wrong" },
        },
      },
      async () => {
        throw new Error("must not execute");
      },
    ),
    /digest/,
  );
  await assert.rejects(
    javaOracle(await fixture("wrong-jdk"), async () => ({
      code: 0,
      stdout: output.replace(fingerprint, "wrong-jdk"),
      stderr: "",
    })),
    /fingerprint differs/,
  );
  await assert.rejects(
    javaOracle(await fixture("outside"), async () => ({
      code: 0,
      stdout: output.replaceAll("Use.java", "Outside.java"),
      stderr: "",
    })),
    /outside selected/,
  );
});
const text =
  "class Use {\n  Object refs() {\n    return Files::exists; // é\n  }\n}\n";
const body: FunctionSource = {
  file: "Use.java",
  function: "refs",
  startLine: 2,
  startColumn: 3,
  endLine: 4,
  endColumn: 4,
  fileSha256: sha(text),
  code: "Object refs() {\n    return Files::exists; // é\n  }",
};
async function facts(label: string) {
  const options = await fixture(label);
  return javaOracle(options, async (_command: string, args: string[]) => {
    await sidecars(args);
    return { code: 0, stdout: output, stderr: "" };
  });
}
test("Java facts retain method-reference shapes, structural candidates and unverified suppression metadata", async () => {
  const captured = resolveJavaApis(
    await facts("source"),
    [map],
    new Map([["Use.java", Buffer.from(text)]]),
    [body],
  );
  const row = captured.resolutions[0];
  assert.equal(row.language, "java");
  assert.equal(row.form, "ref");
  assert.deepEqual(row.shapes, ["method-ref"]);
  assert.equal(row.catalogLabels[0].role, "guard");
  assert.equal(row.functionCandidates[0].function, "refs");
  assert.equal(row.suppressionContexts[0].otherValues, 1);
  assert.deepEqual(row.suppressionContexts[0].keys, ["SYNTHETIC_KEY"]);
  assert.equal(row.source.endColumn, Buffer.byteLength(row.source.code) + 1);
  assert.equal(row.source.fileSha256, sha(text));
  const inventory = {
    id: "fixture",
    snapshot: "captured",
    points: [],
    functionSources: [body],
    javaResolutions: captured.resolutions,
    javaSuppressions: captured.suppressions,
  } as unknown as Inventory;
  const query = {
    kind: "resolutions" as const,
    path: "Use.java",
    function: "refs",
  };
  const full = queryInventory(inventory, query);
  assert.equal(full.results.length, 1);
  assert.deepEqual(full.resolutionSources, [body]);
  assert.match(
    full.resolutionContextLimitations.join(" "),
    /suppression effect/,
  );
  const nav = queryInventory(inventory, { ...query, view: "navigation" });
  assert.equal(nav.results[0].source.code, undefined);
  assert.equal(nav.resolutionSources, undefined);
  assert.equal(nav.results[0].leadId, full.results[0].leadId);
  assert.equal(
    queryInventory(inventory, { ...query, role: "sink" }).results.length,
    0,
  );
  const edited = queryInventory({ ...inventory, snapshot: "changed" }, query);
  assert.notEqual(edited.results[0].leadId, full.results[0].leadId);
  const {
    language: _language,
    shapes: _shapes,
    suppressionContexts: _suppressions,
    ...python
  } = row;
  const mixed = queryInventory(
    { ...inventory, pythonResolutions: [python] },
    query,
  );
  assert.equal(mixed.results.length, 2);
  assert.notEqual(mixed.results[0].leadId, mixed.results[1].leadId);
});
test("selected Java POI compositions attach suppression syntax even when compiler errors omit API facts", () => {
  const span = {
    file: "Use.java",
    startLine: 1,
    endLine: 4,
    level: "member",
    keys: ["SYNTHETIC_KEY"],
    otherValues: 0,
    fileSha256: sha(text),
  };
  const point = {
    id: "one",
    where: {
      file: "Use.java",
      function: "refs",
      functionLine: 2,
      functionColumn: 3,
      line: 3,
      column: 1,
      endLine: 3,
      endColumn: 5,
      test: false,
    },
    labels: { api: "synthetic.write", role: "sink", facet: "file-write" },
    code: "Files::exists",
  };
  const inventory = {
    id: "fixture",
    snapshot: "captured",
    points: [point],
    functionSources: [body],
    javaResolutions: [],
    javaSuppressions: [span],
  } as unknown as Inventory;
  const query = {
    kind: "sink-sanitizer" as const,
    path: "Use.java",
    function: "refs",
  };
  const full = queryInventory(inventory, query);
  assert.deepEqual(full.results[0].suppressionContexts, [span]);
  assert.equal(full.results[0].declaredSuppressions, 1);
  assert.equal(full.results[0].relatedResolutions, 0);
  assert.equal(full.results[0].points.length, 1);
  const nav = queryInventory(inventory, { ...query, view: "navigation" });
  assert.equal(nav.results[0].declaredSuppressions, 1);
  assert.equal(nav.results[0].suppressionContexts, undefined);
  assert.equal(nav.results[0].source, undefined);
});
