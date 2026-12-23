import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliDecompress } from "node:zlib";
import { promisify } from "node:util";
import type { MapBundle } from "./types.js";

export async function loadMapBundle(pluginRoot: string): Promise<MapBundle> {
  const root = join(pluginRoot, "semantic-maps");
  const manifest = JSON.parse(
    await readFile(join(root, "manifest.json"), "utf8"),
  );
  if (
    !Array.isArray(manifest.parts) ||
    !manifest.parts.length ||
    !manifest.parts.every(
      (part: unknown) =>
        typeof part === "string" && /^bundle\.json\.br\.\d+$/u.test(part),
    )
  )
    throw new Error("Unsupported semantic-map bundle layout.");
  const bytes = Buffer.concat(
    await Promise.all(
      manifest.parts.map((part: string) => readFile(join(root, part))),
    ),
  );
  if (createHash("sha256").update(bytes).digest("hex") !== manifest.sha256)
    throw new Error("Semantic-map bundle does not match its manifest.");
  const bundle = JSON.parse(
    (await promisify(brotliDecompress)(bytes)).toString(),
  ) as MapBundle;
  if (
    bundle.schemaVersion !== 1 ||
    bundle.source.commit !== manifest.source.commit ||
    !bundle.maps.length
  )
    throw new Error("Unsupported or inconsistent semantic-map artifact.");
  return bundle;
}
