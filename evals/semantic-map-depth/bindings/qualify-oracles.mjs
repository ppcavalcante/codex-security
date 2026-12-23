import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawn } from "node:child_process";
import {
  prepareBindingFixture,
  bindingFiles,
  bindingFamilies,
} from "./fixture.mjs";
import { qualifyFixtureBindings } from "./qualify.mjs";
import { admitBindingFrame } from "./contract.mjs";

/** Runs only trusted oracle tooling against generated source; no reviewer model or target program runs. */
export async function qualifyProductionOracles({
  dependency: dependencyArgument,
  toolchain: config,
  outputDirectory,
}) {
  const root = resolve(outputDirectory),
    dependency = resolve(dependencyArgument);
  await mkdir(root, { recursive: true });
  const target = join(root, "target");
  await prepareBindingFixture(target);
  await mkdir(join(root, "empty"), { recursive: true });
  async function run(label, exe, args, cwd = root, env = {}) {
    const child = spawn(exe, args, {
      cwd,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        LANG: "C",
        ...env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout = [],
      stderr = [];
    child.stdout.on("data", (d) => stdout.push(d));
    child.stderr.on("data", (d) => stderr.push(d));
    const code = await new Promise((ok, no) => {
      child.on("close", ok);
      child.on("error", no);
    });
    const out = Buffer.concat(stdout).toString(),
      err = Buffer.concat(stderr).toString();
    await writeFile(join(root, label + ".stdout"), out);
    await writeFile(join(root, label + ".stderr"), err);
    assert.equal(code, 0, label + ": " + err + "\n" + out);
    return out;
  }
  const goEnv = {
    GOPATH: process.env.GOPATH,
    GOROOT: process.env.GOROOT,
    GOWORK: "off",
    GOENV: "off",
    GOTOOLCHAIN: "local",
    GOPROXY: "off",
    GOSUMDB: "off",
  };
  await run(
    "go-build",
    config.go.goExecutable,
    ["build", "-o", join(root, "go-oracle"), "."],
    join(dependency, "tools/oracle/go"),
    goEnv,
  );
  const outcomes = [];
  for (const language of bindingFamilies) {
    const base = join(target, language),
      files = Object.keys(bindingFiles)
        .filter((f) => f.startsWith(language + "/") && !f.endsWith("go.mod"))
        .map((f) => f.slice(language.length + 1));
    const list = join(root, language + "-files.txt"),
      sidecar = join(root, language + "-bindings.json");
    await writeFile(list, files.join("\n") + "\n");
    let exe,
      args,
      cwd = root,
      env = {};
    if (language === "go") {
      exe = join(root, "go-oracle");
      args = ["--bindings", sidecar, "./..."];
      cwd = base;
      env = goEnv;
    }
    if (language === "javascript") {
      exe = config.nodeExecutable;
      args = [
        join(dependency, "tools/oracle/javascript/jsmap.js"),
        "oracle",
        "--tool",
        config.toolDirectory,
        "--surface",
        join(dependency, "coverage/javascript-api-surface.txt"),
        "--root",
        base,
        "--files",
        list,
        "--deps",
        join(root, "empty"),
        "--bindings",
        sidecar,
      ];
    }
    if (language === "python") {
      exe = config.python.executable;
      args = [
        "-I",
        "-B",
        "-c",
        'import runpy,sys; directory=sys.argv.pop(1);sys.path.insert(0,directory);runpy.run_path(directory+"/oracle.py",run_name="__main__")',
        join(dependency, "tools/oracle/python"),
        "--root",
        base,
        "--files",
        list,
        "--platform",
        config.python.platform,
        "--bindings",
        sidecar,
      ];
    }
    if (language === "java") {
      exe = config.java.executable;
      args = [
        "--class-path",
        join(root, "empty"),
        "--add-exports",
        "jdk.compiler/com.sun.tools.javac.code=ALL-UNNAMED",
        join(dependency, "tools/oracle/java/JavaMap.java"),
        "oracle",
        "--root",
        base,
        "--files",
        list,
        "--classpath",
        "",
        "--jars",
        join(root, "empty"),
        "--surface",
        join(dependency, "coverage/java-api-surface.txt"),
        "--spans",
        join(root, "java-spans.tsv"),
        "--shapes",
        join(root, "java-shapes.tsv"),
        "--bindings",
        sidecar,
      ];
      env = {};
    }
    if (language === "php") {
      exe = config.pythonExecutable;
      args = [
        join(dependency, "tools/oracle/php/launch.py"),
        "oracle",
        "--php",
        config.php.executable,
        "--phar",
        config.php.phar,
        "--root",
        base,
        "--files",
        list,
        "--surface",
        join(dependency, "coverage/php-api-surface.txt"),
        "--out",
        join(root, "php-oracle.tsv"),
        "--bindings",
        sidecar,
      ];
    }
    const enabled = await run(language, exe, args, cwd, env);
    const enabledApi =
      language === "php"
        ? await readFile(join(root, "php-oracle.tsv"), "utf8")
        : enabled;
    const without = args.slice();
    const flag = without.indexOf("--bindings");
    without.splice(flag, 2);
    const legacy = await run(language + "-legacy", exe, without, cwd, env);
    assert.equal(enabled, legacy, language + " legacy stdout");
    if (language === "php")
      assert.equal(
        enabledApi,
        await readFile(join(root, "php-oracle.tsv"), "utf8"),
        "PHP legacy TSV",
      );
    const doc = JSON.parse(await readFile(sidecar, "utf8"));
    assert.equal(doc.schemaVersion, 1);
    assert.equal(doc.language, language);
    const sources = Object.fromEntries(
      files.map((f) => [f, bindingFiles[language + "/" + f]]),
    );
    const records = doc.frames.map((f) => admitBindingFrame(f, sources));
    const qualification = qualifyFixtureBindings(language, records);
    outcomes.push(qualification);
    await writeFile(
      join(root, language + "-records.json"),
      JSON.stringify(records, null, 2),
    );
    console.log(JSON.stringify(qualification));
    if (language === "python") {
      const entry = join(base, "entry.py"),
        original = await readFile(entry, "utf8"),
        negativeSidecar = join(root, "python-missing-import-bindings.json");
      try {
        await writeFile(
          entry,
          original.replace(
            "from ports import",
            "from absent_namespace.ports import",
          ),
        );
        const negative = args.map((value) =>
          value === sidecar ? negativeSidecar : value,
        );
        const enhanced = await run(
          "python-missing-import",
          exe,
          negative,
          cwd,
          env,
        );
        const without = negative.slice(),
          index = without.indexOf("--bindings");
        without.splice(index, 2);
        assert.equal(
          enhanced,
          await run("python-missing-import-legacy", exe, without, cwd, env),
        );
        const gaps = JSON.parse(await readFile(negativeSidecar, "utf8"));
        assert.ok(gaps.frames.length > 0);
        assert.ok(
          gaps.frames.every(
            (frame) =>
              frame.target === null &&
              frame.gaps.includes("compiler-diagnostics-present"),
          ),
        );
      } finally {
        await writeFile(entry, original);
      }
    }
    if (language === "php") {
      const brokenList = join(root, "php-broken-files.txt"),
        negativeSidecar = join(root, "php-broken-bindings.json"),
        negativeTsv = join(root, "php-broken.tsv");
      await writeFile(join(base, "broken.php"), "<?php function broken( {\n");
      await writeFile(brokenList, [...files, "broken.php"].join("\n") + "\n");
      const negative = args.map((value) =>
        value === list
          ? brokenList
          : value === sidecar
            ? negativeSidecar
            : value === join(root, "php-oracle.tsv")
              ? negativeTsv
              : value,
      );
      await run("php-parse-error", exe, negative, cwd, env);
      const enhanced = await readFile(negativeTsv, "utf8");
      const without = negative.slice(),
        index = without.indexOf("--bindings");
      without.splice(index, 2);
      await run("php-parse-error-legacy", exe, without, cwd, env);
      assert.equal(enhanced, await readFile(negativeTsv, "utf8"));
      const gaps = JSON.parse(await readFile(negativeSidecar, "utf8"));
      assert.ok(
        gaps.diagnostics.some((text) => text.startsWith("broken.php:")),
      );
      assert.ok(gaps.frames.length > 0);
    }
  }
  const proof = {
    status: "passed",
    outcomes,
    targetExecuted: false,
    compilerPass: "existing production oracles",
    legacyApiOutput: "unchanged",
  };
  await writeFile(
    join(root, "qualification.json"),
    JSON.stringify(proof, null, 2) + "\n",
  );
  return proof;
}
