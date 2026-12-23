// Maintainer helper for the local proof; not part of the public CLI.
import { execFileSync } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [sourceArgument, stateArgument, major = "5"] = process.argv.slice(2);
if (!sourceArgument || !stateArgument || !["4", "5"].includes(major)) {
  throw new Error(
    "Usage: node scripts/configure-local-semantic-compiler.mjs SOURCE_CHECKOUT PRIVATE_STATE_DIRECTORY [4|5]",
  );
}
const source = await realpath(sourceArgument);
const state = resolve(stateArgument);
const plugin = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../plugins/codex-security",
);
const manifest = JSON.parse(
  await readFile(join(plugin, "semantic-maps/manifest.json"), "utf8"),
);
const commit = manifest.source.commit;
const directory = join(state, "semantic-maps", "toolchains", commit);
const paths = [
  "build",
  "schema/roles.yaml",
  "tools/oracle/javascript/jsmap.js",
  "tools/oracle/go",
  "tools/oracle/bindings.json",
  "tools/oracle/python/bindings.py",
  "tools/oracle/python/oracle.py",
  "tools/oracle/python/resolve.py",
  "tools/oracle/python/requirements.txt",
  "tools/oracle/java/JavaMap.java",
  "tools/oracle/php",
  "tools/limit.py",
  "maps/php.yaml",
  "coverage/php-api-surface.txt",
  "coverage/java-api-surface.txt",
  ...manifest.maps
    .filter((map) => map.language === "go")
    .flatMap((map) => [
      `maps/${map.id}.yaml`,
      `coverage/${map.id}-api-surface.txt`,
    ]),
  "maps/javascript.yaml",
  "maps/javascript-ext-express.yaml",
  "coverage/javascript-api-surface.txt",
  "coverage/javascript-ext-express-api-surface.txt",
];
const git = (args) => execFileSync("git", ["-C", source, ...args]);
const files = git(["ls-tree", "-r", "--name-only", commit, "--", ...paths])
  .toString()
  .trim()
  .split("\n");
for (const file of files) {
  const destination = join(directory, file);
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
  const descriptor = openSync(destination, "w", 0o600);
  try {
    execFileSync("git", ["-C", source, "show", `${commit}:${file}`], {
      stdio: ["ignore", descriptor, "pipe"],
    });
  } finally {
    closeSync(descriptor);
  }
}
let previous = {};
try {
  previous = JSON.parse(
    await readFile(join(directory, "toolchain.json"), "utf8"),
  );
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const bindingProtocol = files.includes("tools/oracle/bindings.json")
  ? JSON.parse(
      await readFile(join(directory, "tools/oracle/bindings.json"), "utf8"),
    )
  : undefined;
if (bindingProtocol && bindingProtocol.schemaVersion !== 1)
  throw new Error("Unsupported compiler binding protocol.");
const config = {
  ...(previous.sourceCommit === commit ? previous : {}),
  sourceCommit: commit,
  sourceDirectory: directory,
  ...(bindingProtocol ? { bindingProtocolVersion: 1 } : {}),
  toolDirectory: join(source, "tools/oracle/javascript"),
  nodeExecutable: process.execPath,
  pythonExecutable: join(source, ".venv/bin/python"),
  expressMajor: Number(major),
};
// Validate the installed pinned tool before recording it. No repository scripts run.
execFileSync(
  config.nodeExecutable,
  [
    join(directory, "tools/oracle/javascript/jsmap.js"),
    "runtime",
    "--tool",
    config.toolDirectory,
  ],
  {
    env: Object.fromEntries(
      ["PATH", "HOME", "LANG"].flatMap((key) =>
        process.env[key] === undefined ? [] : [[key, process.env[key]]],
      ),
    ),
  },
);
execFileSync(config.pythonExecutable, ["-c", "import yaml"], {
  env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
});
await writeFile(
  join(directory, "toolchain.json"),
  `${JSON.stringify(config, null, 2)}\n`,
  { mode: 0o600 },
);
console.log(
  JSON.stringify({
    stateDirectory: state,
    sourceCommit: commit,
    expressMajor: Number(major),
  }),
);
