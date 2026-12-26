import { readFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { describe, expect, test } from "bun:test";

import { assertPublicPackageContents } from "../scripts/package-public-content.mjs";

import { cleanCompressedPayload } from "./package-tar-fixtures.js";

function splitAsset(bytes: Buffer, suffix = ".part-"): Map<string, Buffer> {
  const middle = Math.floor(bytes.length / 2);
  return new Map([
    [`package/runtime.mjs.br${suffix}001`, bytes.subarray(middle)],
    [`package/runtime.mjs.br${suffix}000`, bytes.subarray(0, middle)],
  ]);
}

describe("npm package public contents", () => {
  test.each([".part-", "."])(
    "reassembles out-of-order Brotli %s parts before checking their expanded contents",
    (suffix) => {
      expect(cleanCompressedPayload.toString("utf8")).toContain(" Go/w");
      assertPublicPackageContents(splitAsset(cleanCompressedPayload, suffix));
      const marker = brotliCompressSync(Buffer.from("go/synthetic-reference"));
      expect(() =>
        assertPublicPackageContents(splitAsset(marker, suffix)),
      ).toThrow("internal reference");
      const trailing = Buffer.concat([
        cleanCompressedPayload,
        Buffer.from("extra"),
      ]);
      expect(() =>
        assertPublicPackageContents(splitAsset(trailing, suffix)),
      ).toThrow("trailing Brotli data");
    },
  );

  test("checks the approved PNG digest before exempting binary contents", () => {
    const approved = readFileSync(
      new URL(
        "../../../plugins/codex-security/assets/logo.png",
        import.meta.url,
      ),
    );
    expect(() =>
      assertPublicPackageContents(new Map([["package/logo.png", approved]])),
    ).not.toThrow();
    const changed = Buffer.from(approved);
    const last = changed.length - 1;
    changed.writeUInt8(changed.readUInt8(last) ^ 1, last);
    expect(() =>
      assertPublicPackageContents(new Map([["package/logo.png", changed]])),
    ).toThrow("npm tarball contains an unexpected PNG asset");
  });

  test("keeps the expanded Brotli size bound", () => {
    const bytes = brotliCompressSync(Buffer.alloc(32 * 1024 * 1024 + 1));
    expect(() =>
      assertPublicPackageContents(new Map([["package/runtime.mjs.br", bytes]])),
    ).toThrow();
  });

  test("fits the larger semantic map bundle while retaining its expansion bound", () => {
    const path = "package/_bundled_plugin/semantic-maps/bundle.json.br.000";
    const larger = brotliCompressSync(Buffer.alloc(32 * 1024 * 1024 + 1));
    expect(() =>
      assertPublicPackageContents(new Map([[path, larger]])),
    ).not.toThrow();
    const oversized = brotliCompressSync(Buffer.alloc(64 * 1024 * 1024 + 1));
    expect(() =>
      assertPublicPackageContents(new Map([[path, oversized]])),
    ).toThrow();
  });

  test("checks compressed asset paths even when the payload is public", () => {
    expect(() =>
      assertPublicPackageContents(
        new Map([
          ["package/go/synthetic-reference.br", cleanCompressedPayload],
        ]),
      ),
    ).toThrow("npm tarball contains an internal reference.");
  });
});
