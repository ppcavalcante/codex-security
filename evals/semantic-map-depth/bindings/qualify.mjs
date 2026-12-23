import assert from "node:assert/strict";
import { scopeBindingFrames } from "./contract.mjs";

/** Author qualification assertions for the fixture; not model-quality scores. */
export function qualifyFixtureBindings(language, records) {
  assert.equal(records.length, language === "php" ? 7 : 6);
  const bound = records.filter((row) => row.status === "bound");
  assert.equal(bound.length, 3);
  assert.deepEqual(
    bound.map((row) => row.bindings.map((binding) => binding.parameterName)),
    [["first", "second"], ["first", "second"], []],
  );
  const prefix = language === "php" ? "$" : "";
  assert.deepEqual(
    bound.map((row) => row.bindings.map((binding) => binding.argument.code)),
    [
      [prefix + "right", prefix + "left"],
      [prefix + "left", prefix + "right"],
      [],
    ],
  );
  const formal = {
    go: ["first", "second"],
    javascript: ["first: string", "second: string"],
    python: ["first: str", "second: str"],
    java: ["String first", "String second"],
    php: ["string $first", "string $second"],
  }[language];
  assert.deepEqual(
    bound
      .slice(0, 2)
      .map((row) => row.bindings.map((binding) => binding.parameter.code)),
    [formal, formal],
  );
  assert.ok(
    bound.every(
      (row) => !row.target.source.file.toLowerCase().includes("other"),
    ),
  );
  assert.equal(new Set(bound.map((row) => row.id)).size, 3);
  const partial = records.filter((row) => row.status === "partial");
  assert.equal(partial.length, language === "php" ? 3 : 2);
  assert.ok(partial.every((row) => row.bindings.length === 0));
  assert.ok(partial.some((row) => row.arguments.length === 0));
  assert.equal(records.filter((row) => row.status === "unresolved").length, 1);
  const entry =
    language === "go"
      ? "entry/entry.go"
      : language === "java"
        ? "sample/Entry.java"
        : "entry." +
          (language === "javascript"
            ? "ts"
            : language === "python"
              ? "py"
              : "php");
  const scoped = scopeBindingFrames(records, [entry]);
  assert.ok(
    scoped.every((row) => row.target === null && row.bindings.length === 0),
  );
  assert.deepEqual(JSON.parse(JSON.stringify(records)), records);
  return {
    language,
    frames: records.length,
    bound: bound.length,
    partial: partial.length,
    unresolved: 1,
    scopeFilteringPassed: true,
  };
}
