import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { bundledPluginFiles } from "./plugin-contract.mjs";
import { localMarketplaceVersion } from "./local-marketplace-version.mjs";

const source = resolve(import.meta.dirname, "../_bundled_plugin");
const digest = createHash("sha256");
for (const file of (await bundledPluginFiles(source)).sort()) {
  digest
    .update(file)
    .update("\0")
    .update(await readFile(join(source, file)));
}
const dist = resolve(import.meta.dirname, "../../../dist");
await mkdir(dist, { recursive: true });
const destination = await mkdtemp(join(dist, "codex-security-marketplace-"));
const plugin = join(destination, "plugins", "codex-security");
await cp(source, plugin, { recursive: true });
const manifestPath = join(plugin, ".codex-plugin", "plugin.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
manifest.version = localMarketplaceVersion(
  manifest.version,
  digest.digest("hex"),
  Date.now(),
);
manifest.interface.displayName = "Codex Security (local fork)";
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
const registry = join(destination, ".agents", "plugins");
await mkdir(registry, { recursive: true });
await writeFile(
  join(registry, "marketplace.json"),
  JSON.stringify(
    {
      name: "codex-security-local",
      interface: { displayName: "Codex Security local fork" },
      plugins: [
        {
          name: "codex-security",
          source: { source: "local", path: "./plugins/codex-security" },
          policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
          category: "Security",
        },
      ],
    },
    null,
    2,
  ) + "\n",
);
console.log(destination);
