import assert from "node:assert/strict";
import { test } from "node:test";
import { admitBindingFrame, scopeBindingFrames } from "./contract.mjs";

const source = {
  "ports.ts":
    "export function transfer(first: string, second: string) { return second; }\n",
  "entry.ts": "relay(right, left); relay(left, right);\n",
  "empty.ts": 'export function zero() { return ""; }\nzero();\n',
};
function span(file, text, start = 0) {
  const bytes = Buffer.from(source[file]),
    at = bytes.indexOf(text, start);
  assert.ok(at >= 0);
  return { file, start: at, end: at + Buffer.byteLength(text) };
}
function frame() {
  return {
    language: "javascript",
    backend: "fixture-only",
    dispatch: "static-declaration",
    receiver: "none",
    call: span("entry.ts", "relay(right, left)"),
    arguments: [
      { kind: "positional", source: span("entry.ts", "right") },
      { kind: "positional", source: span("entry.ts", "left") },
    ],
    target: {
      name: "transfer",
      source: span("ports.ts", source["ports.ts"].trim()),
      parameters: [
        {
          name: "first",
          kind: "positional",
          source: span("ports.ts", "first: string"),
        },
        {
          name: "second",
          kind: "positional",
          source: span("ports.ts", "second: string"),
        },
      ],
    },
    gaps: [],
  };
}

test("exact source associations retain reversed actuals, hashes and producer provenance", () => {
  const result = admitBindingFrame(frame(), source, {
    adapterSha256: "test-producer",
  });
  assert.equal(result.status, "bound");
  assert.deepEqual(
    result.bindings.map((row) => [
      row.argument.code,
      row.parameterName,
      row.parameter.code,
    ]),
    [
      ["right", "first", "first: string"],
      ["left", "second", "second: string"],
    ],
  );
  assert.equal(result.provenance.adapterSha256, "test-producer");
  assert.equal(result.call.fileSha256.length, 64);
  assert.equal(result.target.source.code, source["ports.ts"].trim());
});
test("resolved empty signature is bound without inventing parameter associations", () => {
  const raw = frame();
  raw.call = span("empty.ts", "zero()", source["empty.ts"].indexOf("\n"));
  raw.arguments = [];
  raw.target = {
    name: "zero",
    source: span("empty.ts", source["empty.ts"].split("\n")[0]),
    parameters: [],
  };
  const result = admitBindingFrame(raw, source);
  assert.equal(result.status, "bound");
  assert.deepEqual(result.bindings, []);
  assert.deepEqual(result.gaps, []);
});
test("callee spelling and matching argument count do not resolve a callable value", () => {
  const raw = frame();
  raw.target = null;
  raw.dispatch = "unresolved";
  raw.receiver = "unresolved";
  const result = admitBindingFrame(raw, source);
  assert.equal(result.status, "unresolved");
  assert.deepEqual(result.bindings, []);
});
test("named/spread/default/receiver frames preserve source but emit no positional binding", () => {
  for (const change of [
    (r) => (r.arguments[0].kind = "named"),
    (r) => (r.arguments[0].kind = "spread"),
    (r) => (r.target.parameters[1].kind = "defaulted"),
    (r) => (r.target.parameters[1].kind = "variadic"),
    (r) => (r.receiver = "explicit"),
    (r) => r.arguments.pop(),
  ]) {
    const raw = frame();
    change(raw);
    const result = admitBindingFrame(raw, source);
    assert.equal(result.status, "partial");
    assert.deepEqual(result.bindings, []);
    assert.ok(result.gaps.length > 0);
  }
});
test("source admission rejects mixed call/declaration spans before they can leak across scope", () => {
  const raw = frame();
  raw.arguments[0].source = span("ports.ts", "first");
  assert.throws(() => admitBindingFrame(raw, source), /outside its exact call/);
  const other = frame();
  other.target.parameters[0].source = span("entry.ts", "right");
  assert.throws(
    () => admitBindingFrame(other, source),
    /outside its exact declaration/,
  );
  const absent = frame();
  absent.call.file = "missing.ts";
  assert.throws(
    () => admitBindingFrame(absent, source),
    /outside the captured/,
  );
});
test("off-scope callee and parameter source is removed, with a retained unresolved caller frame", () => {
  const admitted = admitBindingFrame(frame(), source);
  const [scoped] = scopeBindingFrames([admitted], ["entry.ts"]);
  assert.equal(scoped.target, null);
  assert.deepEqual(scoped.bindings, []);
  assert.equal(scoped.status, "unresolved");
  assert.equal(JSON.stringify(scoped).includes("return second"), false);
  assert.deepEqual(scopeBindingFrames([admitted], ["ports.ts"]), []);
});
test("snapshots distinguish changed callee source while stored evidence remains historical", () => {
  const previous = admitBindingFrame(frame(), source),
    saved = JSON.parse(JSON.stringify(previous));
  const changed = {
    ...source,
    "ports.ts": source["ports.ts"].replace("return second", "return first "),
  };
  const next = admitBindingFrame(frame(), changed);
  assert.notEqual(next.snapshot, previous.snapshot);
  assert.notEqual(next.id, previous.id);
  assert.deepEqual(previous, saved);
  assert.equal(previous.target.source.code.includes("return second"), true);
});
test("two calls on one line retain separate byte identities", () => {
  const first = admitBindingFrame(frame(), source),
    raw = frame();
  raw.call = span("entry.ts", "relay(left, right)");
  raw.arguments = [
    { kind: "positional", source: span("entry.ts", "left", raw.call.start) },
    { kind: "positional", source: span("entry.ts", "right", raw.call.start) },
  ];
  const second = admitBindingFrame(raw, source);
  assert.notEqual(first.id, second.id);
  assert.equal(first.call.start < second.call.start, true);
});
