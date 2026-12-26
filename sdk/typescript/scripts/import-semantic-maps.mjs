import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { brotliCompressSync } from "node:zlib";
import { parse } from "yaml";
import { format } from "prettier";

// Maintainer build tool. Read a fixed Git snapshot; do not run dependency code.
const [source, revision = "HEAD"] = process.argv.slice(2);
if (!source)
  throw new Error(
    "Usage: node scripts/import-semantic-maps.mjs SOURCE [REVISION]",
  );
async function git(...args) {
  const child = spawn("git", ["-C", resolve(source), ...args], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  const output = [],
    errors = [];
  child.stdout.on("data", (part) => output.push(part));
  child.stderr.on("data", (part) => errors.push(part));
  await new Promise((accept, reject) => {
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? accept()
        : reject(new Error(Buffer.concat(errors).toString())),
    );
  });
  return Buffer.concat(output).toString("utf8");
}
const commit = (
  await git("rev-parse", "--verify", `${revision}^{commit}`)
).trim();
const read = (file) => git("show", `${commit}:${file}`);
const notices = await Promise.all(
  ["LICENSE", "NOTICE"].map(async (name) => [name, await read(name)]),
);
const files = (
  await git(
    "ls-tree",
    "-r",
    "--name-only",
    commit,
    "--",
    "rules",
    "coverage",
    "schema/roles.yaml",
  )
)
  .trim()
  .split("\n");
const engine = parse(await read("engine.yaml")).opengrep;
const vocabulary = parse(await read("schema/roles.yaml")).roles;
const maps = [];
for (const coverageFile of files.filter((file) =>
  file.endsWith("-coverage.json"),
)) {
  const coverage = JSON.parse(await read(coverageFile));
  const id = coverageFile.slice("coverage/".length, -"-coverage.json".length);
  const rules = [];
  const labels = {};
  for (const file of files.filter(
    (file) => file.startsWith(`rules/${id}/`) && file.endsWith(".yaml"),
  )) {
    const yaml = await read(file);
    for (const rule of parse(yaml).rules) {
      const { role, facet, api } = rule.metadata;
      if (!vocabulary[role]?.facets[facet])
        throw new Error(`Unknown label: ${rule.id}`);
      labels[rule.id] = { role, facet, api };
    }
    rules.push({
      name: file.split("/").at(-1),
      sha256: createHash("sha256").update(yaml).digest("hex"),
      yaml,
    });
  }
  if (!rules.length) throw new Error(`No rules for ${id}`);
  maps.push({
    id,
    language: coverage.lang,
    coverage: coverage.summary,
    rules,
    labels,
  });
}
if (!maps.length)
  throw new Error("No semantic maps found in the selected snapshot.");
const bundle = {
  schemaVersion: 1,
  source: {
    repository: "https://github.com/ppcavalcante/opensemantic-maps",
    commit,
  },
  engine: { version: engine.version, commit: engine.commit },
  vocabulary,
  maps,
};
const bytes = brotliCompressSync(Buffer.from(JSON.stringify(bundle)));
const destination = resolve(
  import.meta.dirname,
  "../../../plugins/codex-security/semantic-maps",
);
await mkdir(destination, { recursive: true });
for (const [name, text] of notices)
  await writeFile(resolve(destination, name), text);
// Match the existing tracked-plugin source import contract in the portable checker.
const sourceFileBytes = 150_000;
const parts = [];
for (let offset = 0; offset < bytes.length; offset += sourceFileBytes) {
  const name = `bundle.json.br.${String(parts.length).padStart(3, "0")}`;
  await writeFile(
    resolve(destination, name),
    bytes.subarray(offset, offset + sourceFileBytes),
  );
  parts.push(name);
}
await writeFile(
  resolve(destination, "manifest.json"),
  JSON.stringify(
    {
      schemaVersion: bundle.schemaVersion,
      source: bundle.source,
      engine: bundle.engine,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      parts,
      maps: maps.map(({ id, language, coverage }) => ({
        id,
        language,
        coverage,
      })),
    },
    null,
    2,
  ) + "\n",
);
const contractPath = resolve(destination, "../plugin-files.json");
const contract = JSON.parse(await readFile(contractPath, "utf8"));
contract.shippedExact = contract.shippedExact.filter(
  (path) =>
    !path.startsWith("semantic-maps/bundle.json.br") &&
    !notices.some(([name]) => path === `semantic-maps/${name}`),
);
const index = contract.shippedExact.indexOf("semantic-maps/manifest.json");
contract.shippedExact.splice(
  index,
  0,
  ...notices.map(([name]) => `semantic-maps/${name}`),
  ...parts.map((part) => `semantic-maps/${part}`),
);
await writeFile(
  contractPath,
  await format(JSON.stringify(contract), { parser: "json" }),
);
for (const name of await readdir(destination))
  if (/^bundle\.json\.br(?:\.\d+)?$/u.test(name) && !parts.includes(name))
    await unlink(resolve(destination, name));
console.log(
  `Imported ${maps.length} maps from ${commit}; ${bytes.length} compressed bytes.`,
);
