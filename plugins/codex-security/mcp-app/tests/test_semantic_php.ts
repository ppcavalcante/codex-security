import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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
const { phpOracle, phpSourceFiles, resolvePhpApis } = await importSource(
  "src/semantic-maps/php-oracle.ts",
  { define },
);
const { queryInventory } = await importSource("src/semantic-maps/query.ts", {
  define,
});
const root = await realpath(await mkdtemp(join(tmpdir(), "semantic-php-")));
after(() => rm(root, { recursive: true, force: true }));
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const map = {
  id: "php",
  language: "php",
  coverage: { symbols: 1, mapped: 1, excluded: 0, unreviewed: 0 },
  labels: {
    one: { api: "SPL.SplFileObject.fwrite", role: "sink", facet: "file-write" },
  },
  rules: [],
} as MapDefinition;
const tsv =
  "#phpstan\tarchive-hash\tstubs-commit\t0\n#file\t-\tuse.phtml\t1\n#fact\treceiver\tuse.phtml\t$destination\tSPL.SplFileObject\n#count\tinternal-error\t-\t0\nSPL.SplFileObject.fwrite\tcall\tuse.phtml\t3\ndate.DateInterval.y\tref\tuse.phtml\t4\nlanguage.include\tcall\tuse.phtml\t5\n#literal\tlanguage.include\tuse.phtml\t5\t0\n";
async function fixture(label: string) {
  const directory = join(root, label),
    sourceRoot = join(directory, "source"),
    sourceDirectory = join(directory, "tool"),
    sourceSha256: Record<string, string> = {};
  await mkdir(sourceRoot, { recursive: true });
  for (const path of phpSourceFiles) {
    const text = path.endsWith("phar.lock")
      ? "phar-sha256 archive-hash\nstubs-commit stubs-commit\n"
      : path;
    const file = join(sourceDirectory, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
    sourceSha256[path] = sha(text);
  }
  return {
    config: {
      sourceCommit: "a".repeat(40),
      sourceDirectory,
      toolDirectory: "unused",
      nodeExecutable: process.execPath,
      pythonExecutable: join(directory, "python"),
      expressMajor: 5,
      php: {
        executable: join(directory, "php"),
        phar: join(directory, "archive/phpstan.phar"),
        sourceSha256,
      },
    },
    maps: [map],
    files: ["use.phtml"],
    root: directory,
    sourceRoot,
    environment: {
      PATH: "inherited-path",
      LANG: label,
      PHPRC: "/live/php.ini",
      PHP_INI_SCAN_DIR: "/live/config",
      XDEBUG_CONFIG: "injected",
      PYTHONPATH: "/live/python",
    },
  };
}
function runner(observed: any[] = [], overlayCode = 0) {
  return async (
    command: string,
    args: string[],
    cwd: string,
    env: NodeJS.ProcessEnv,
  ) => {
    observed.push({ command, args, cwd, env });
    assert.deepEqual(args.slice(0, 2), ["-I", "-B"]);
    for (const key of [
      "PHPRC",
      "PHP_INI_SCAN_DIR",
      "XDEBUG_CONFIG",
      "PYTHONPATH",
    ])
      assert.equal(env[key], undefined, key);
    assert.ok(args[2].startsWith(join(cwd, "php-tool")));
    if (args.includes("oracle")) {
      await writeFile(args[args.indexOf("--out") + 1], tsv);
      return { code: 0, stdout: "", stderr: "full launcher diagnostic\n" };
    }
    return {
      code: overlayCode,
      stdout:
        overlayCode === 0
          ? JSON.stringify({
              rules: [
                {
                  id: "overlay-poi-php-write",
                  metadata: {
                    role: "sink",
                    facet: "file-write",
                    api: "SPL.SplFileObject.fwrite",
                  },
                },
              ],
            })
          : "",
      stderr: overlayCode
        ? "overlay cannot represent file scope\n"
        : "full overlay diagnostic\n",
    };
  };
}
test("PHP child requests isolate run trees and inherited ini/debug settings per scan", async () => {
  const observed: any[] = [];
  const a = await fixture("scan-a"),
    b = await fixture("scan-b");
  const [left, right] = await Promise.all([
    phpOracle(a, runner(observed)),
    phpOracle(b, runner(observed)),
  ]);
  assert.equal(left.coverage.receiverFacts, 1);
  assert.equal(left.coverage.resolvedApiUses, 3);
  assert.equal(right.labels.size, 1);
  assert.equal(left.overlayCompleted, true);
  assert.equal(left.coverage.counts["internal-error"], 1);
  assert.equal(left.coverage.literalIncludeOperands, 1);
  assert.match(
    left.coverage.diagnostics,
    /full launcher diagnostic\nfull overlay diagnostic/,
  );
  const calls = observed.filter((row) => row.args.includes("oracle"));
  assert.notEqual(calls[0].args[2], calls[1].args[2]);
  assert.notEqual(calls[0].command, calls[1].command);
  assert.equal(a.environment.PHPRC, "/live/php.ini");
  assert.equal(calls[0].args.includes("--scan-dirs"), false);
});
test("PHP refusal discards partial facts and a source pin mismatch runs no interpreter", async () => {
  const options = await fixture("refused");
  const failed = await phpOracle(
    options,
    async (_command: string, args: string[]) => {
      await writeFile(args[args.indexOf("--out") + 1], tsv);
      return { code: 4, stdout: "", stderr: "pinned runtime differs" };
    },
  );
  assert.equal(failed.succeeded, false);
  assert.deepEqual(failed.rows, []);
  assert.equal(failed.labels.size, 0);
  assert.equal(failed.coverage.phpstanBinding, undefined);
  assert.equal(failed.coverage.diagnostics, "pinned runtime differs");
  const mismatch = await fixture("wrong-source");
  mismatch.config.php.sourceSha256[phpSourceFiles[0]] = "wrong";
  await assert.rejects(
    phpOracle(mismatch, async () => {
      throw new Error("must not run");
    }),
    /digest differs/,
  );
  const outside = await fixture("outside");
  await assert.rejects(
    phpOracle(outside, async (_command: string, args: string[]) => {
      await writeFile(
        args[args.indexOf("--out") + 1],
        tsv.replaceAll("use.phtml", "outside.php"),
      );
      return { code: 0, stdout: "", stderr: "" };
    }),
    /outside selected/,
  );
});
test("PHP overlay refusal keeps actual API facts and diagnostics without adding overlay points", async () => {
  const facts = await phpOracle(await fixture("overlay-error"), runner([], 2));
  assert.equal(facts.succeeded, true);
  assert.equal(facts.overlayCompleted, false);
  assert.equal(facts.rows.length, 3);
  assert.equal(facts.labels.size, 0);
  assert.match(
    facts.coverage.limitations.join(" "),
    /overlay generation failed/,
  );
  assert.match(facts.coverage.diagnostics, /cannot represent/);
});
test("PHP resolutions preserve property references, literal operand syntax and navigation/source context", async () => {
  const facts = await phpOracle(await fixture("source"), runner());
  const text =
    "<?php\nfunction save() {\n  $destination->fwrite('é');\n  $value = $interval->y;\n  include 'fixed.php';\n}\n";
  const body: FunctionSource = {
    file: "use.phtml",
    function: "save",
    startLine: 2,
    startColumn: 1,
    endLine: 6,
    endColumn: 2,
    fileSha256: sha(text),
    code: text.split("\n").slice(1, 6).join("\n"),
  };
  const rows = resolvePhpApis(
    facts,
    [map],
    new Map([["use.phtml", Buffer.from(text)]]),
    [body],
  );
  assert.equal(rows[1].form, "ref");
  assert.equal(rows[2].literalIncludeOperand, true);
  assert.equal(
    rows[0].source.endColumn,
    Buffer.byteLength(rows[0].source.code) + 1,
  );
  const inventory = {
    id: "fixture",
    snapshot: "captured",
    points: [],
    functionSources: [body],
    phpResolutions: rows,
  } as unknown as Inventory;
  const query = {
    kind: "resolutions" as const,
    path: "use.phtml",
    function: "save",
  };
  const full = queryInventory(inventory, query);
  assert.equal(full.total, 3);
  assert.deepEqual(full.resolutionSources, [body]);
  assert.deepEqual(full.resolutionAvailability, {
    python: false,
    java: false,
    php: true,
    go: false,
    javascript: false,
  });
  assert.ok(
    !full.resolutionContextLimitations.some((line: string) =>
      line.includes("javac"),
    ),
  );
  const nav = queryInventory(inventory, { ...query, view: "navigation" });
  assert.ok(nav.results.every((row: any) => row.source.code === undefined));
  assert.equal(nav.resolutionSources, undefined);
  assert.deepEqual(
    nav.results.map((row: any) => row.leadId),
    full.results.map((row: any) => row.leadId),
  );
  const selected = queryInventory(inventory, { ...query, role: "sink" });
  assert.equal(selected.total, 1);
  assert.equal(selected.results[0].api, "SPL.SplFileObject.fwrite");
});
