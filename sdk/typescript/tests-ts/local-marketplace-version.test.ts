import { createRequire } from "node:module";
import { describe, expect, test } from "bun:test";
import { localMarketplaceVersion } from "../scripts/local-marketplace-version.mjs";

const { compare, valid } = createRequire(import.meta.url)("semver");

describe("local marketplace version selection", () => {
  test("a new build outranks retained hash-only cache versions", () => {
    const version = localMarketplaceVersion(
      "0.1.0",
      "100000000000abcdef",
      1_700_000_000_000,
    );

    expect(compare(version, "0.1.0-local.ffffffffffff")).toBeGreaterThan(0);
    expect(
      compare(version, "0.1.0-local.capture.ffffffffffff"),
    ).toBeGreaterThan(0);
  });

  test("build order takes precedence over the payload hash", () => {
    const older = localMarketplaceVersion(
      "0.1.0",
      "ffffffffffffabcd",
      1_700_000_000_000,
    );
    const newer = localMarketplaceVersion(
      "0.1.0",
      "100000000000abcd",
      1_700_000_000_001,
    );

    expect(compare(newer, older)).toBeGreaterThan(0);
  });

  test("numeric-looking digests still produce valid semantic versions", () => {
    const version = localMarketplaceVersion(
      "0.1.0",
      "000000000000abcd",
      1_700_000_000_000,
    );

    expect(valid(version)).toBe(version);
  });
});
