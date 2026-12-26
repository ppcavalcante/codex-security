import { execFileSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  symlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { brotliDecompressSync } from "node:zlib";
import { afterEach, expect, test } from "bun:test";
import { createTemporaryDirectories } from "./support/temporary-directories.js";

const sdk = resolve(import.meta.dirname, "..");
const directories = createTemporaryDirectories(false);
afterEach(directories.cleanup);

async function fixture(includeNotice = true) {
  const root = await directories.create("semantic-import-");
  const source = join(root, "dependency");
  const consumer = join(root, "consumer");
  const script = join(
    consumer,
    "sdk/typescript/scripts/import-semantic-maps.mjs",
  );
  const plugin = join(consumer, "plugins/codex-security");
  const files: Record<string, string> = {
    LICENSE: "Synthetic dependency license\r\n",
    ...(includeNotice ? { NOTICE: "Synthetic dependency notice\n" } : {}),
    "engine.yaml": 'opengrep:\n  version: "1.30.0"\n  commit: engine-source\n',
    "schema/roles.yaml":
      "roles:\n  sink:\n    facets:\n      file-write: write\n",
    "coverage/python-coverage.json": JSON.stringify({
      lang: "python",
      summary: { symbols: 1, mapped: 1, excluded: 0, unreviewed: 0 },
    }),
    "rules/python/poi-sink.yaml":
      "rules:\n  - id: synthetic-write\n    metadata:\n      role: sink\n      facet: file-write\n      api: sample.write\n    pattern: sample.write(...)\n",
  };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(source, path)), { recursive: true });
    await writeFile(join(source, path), text);
  }
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", source, ...args], { encoding: "utf8" });
  git("init", "-q");
  git("add", ".");
  git(
    "-c",
    "user.name=Synthetic Author",
    "-c",
    "user.email=synthetic@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-qm",
    "Synthetic dependency",
  );
  const commit = git("rev-parse", "HEAD").trim();
  await mkdir(dirname(script), { recursive: true });
  await copyFile(join(sdk, "scripts/import-semantic-maps.mjs"), script);
  await symlink(
    join(sdk, "node_modules"),
    join(consumer, "sdk/typescript/node_modules"),
    "junction",
  );
  await mkdir(join(plugin, "semantic-maps"), { recursive: true });
  await writeFile(join(plugin, "semantic-maps/bundle.json.br.999"), "obsolete");
  await writeFile(
    join(plugin, "plugin-files.json"),
    JSON.stringify({
      shippedExact: [
        "semantic-maps/bundle.json.br.999",
        "semantic-maps/manifest.json",
      ],
    }),
  );
  return {
    source,
    plugin,
    files,
    commit,
    run: () =>
      execFileSync("node", [script, source, commit], {
        encoding: "utf8",
        stdio: "pipe",
      }),
  };
}

test("imports immutable provenance and exact notices through the shipping contract", async () => {
  const f = await fixture();
  await writeFile(join(f.source, "LICENSE"), "Uncommitted replacement\n");
  f.run();
  f.run();
  const destination = join(f.plugin, "semantic-maps");
  const manifest = JSON.parse(
    await readFile(join(destination, "manifest.json"), "utf8"),
  );
  expect(manifest.source).toEqual({
    repository: "https://github.com/ppcavalcante/opensemantic-maps",
    commit: f.commit,
  });
  const bytes = Buffer.concat(
    await Promise.all(
      manifest.parts.map((part: string) => readFile(join(destination, part))),
    ),
  );
  expect(createHash("sha256").update(bytes).digest("hex")).toBe(
    manifest.sha256,
  );
  const bundle = JSON.parse(brotliDecompressSync(bytes).toString());
  expect(bundle.source).toEqual(manifest.source);
  expect(bundle.engine).toEqual({ version: "1.30.0", commit: "engine-source" });
  for (const name of ["LICENSE", "NOTICE"])
    expect(await readFile(join(destination, name))).toEqual(
      Buffer.from(f.files[name]!),
    );
  const contract = JSON.parse(
    await readFile(join(f.plugin, "plugin-files.json"), "utf8"),
  );
  for (const name of ["LICENSE", "NOTICE", ...manifest.parts])
    expect(
      contract.shippedExact.filter(
        (path: string) => path === `semantic-maps/${name}`,
      ),
    ).toHaveLength(1);
  expect(await readdir(destination)).not.toContain("bundle.json.br.999");
});

test("missing dependency notices fail before replacing the current artifact", async () => {
  const f = await fixture(false);
  expect(f.run).toThrow();
  expect(
    await readFile(join(f.plugin, "semantic-maps/bundle.json.br.999"), "utf8"),
  ).toBe("obsolete");
  expect(await readdir(join(f.plugin, "semantic-maps"))).toEqual([
    "bundle.json.br.999",
  ]);
});
