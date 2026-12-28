import assert from "node:assert/strict";
import { test } from "node:test";
import type { Inventory } from "../src/semantic-maps/types.ts";
import { importSource } from "./import-module.ts";

const { parseInventory, serializeInventory } = await importSource(
  "src/semantic-maps/inventory-storage.ts",
);
const { queryInventory } = await importSource("src/semantic-maps/query.ts");

test("shared diagnostic storage preserves every binding field and exact diagnostic order across all five families", () => {
  const records = [
    { file: "entry", kind: "compiler", message: "token_SYNTHETIC diagnostic" },
    { file: "helper", kind: "compiler", message: "unresolved dependency" },
  ];
  const inventory = {
    schemaVersion: 1,
    id: "inventory",
    snapshot: "snapshot",
    points: [],
    callBindings: ["go", "javascript", "python", "java", "php"].flatMap(
      (language) =>
        [records, structuredClone(records), [...records].reverse(), []].map(
          (diagnostics, index) => ({
            id: `${language}-${index}`,
            language,
            status: "partial",
            call: { file: "entry", fileSha256: "source" },
            arguments: [],
            target: null,
            bindings: [],
            gaps: ["callee-declaration-unresolved"],
            functionCandidates: [],
            diagnosticContext: {
              projectDiagnosticCount: 20,
              records: diagnostics,
            },
          }),
        ),
    ),
  } as unknown as Inventory;
  const before = structuredClone(inventory);
  const text = serializeInventory(inventory);
  const stored = JSON.parse(text);
  assert.equal(stored.bindingDiagnosticRecordSets.length, 3);
  assert.equal(stored.callBindings[0].diagnosticContext.recordsIndex, 0);
  assert.equal(stored.callBindings[1].diagnosticContext.recordsIndex, 0);
  assert.deepEqual(parseInventory(text), before);
  assert.deepEqual(inventory, before);
  assert.deepEqual(
    queryInventory(parseInventory(text), { includeControls: true }),
    queryInventory(inventory, { includeControls: true }),
  );
  assert.equal(parseInventory(text).bindingDiagnosticRecordSets, undefined);
});

test("diagnostics are serialized once rather than repeated per call, without dropping text", () => {
  const records = Array.from({ length: 100 }, (_, index) => ({
    file: "entry",
    kind: "compiler",
    message: `diagnostic ${index}: ${"exact diagnostic text ".repeat(20)}`,
  }));
  const inventory = {
    schemaVersion: 1,
    callBindings: Array.from({ length: 100 }, (_, index) => ({
      id: String(index),
      diagnosticContext: { projectDiagnosticCount: 100, records },
    })),
  } as unknown as Inventory;
  const compact = serializeInventory(inventory);
  assert.ok(compact.length < JSON.stringify(inventory).length / 50);
  assert.deepEqual(parseInventory(compact), inventory);
});

test("historical inline inventories and bindings without diagnostic context remain unchanged", () => {
  const legacy = {
    schemaVersion: 1,
    callBindings: [
      { id: "without" },
      {
        id: "inline",
        diagnosticContext: { projectDiagnosticCount: 3, records: [] },
      },
    ],
  } as unknown as Inventory;
  assert.deepEqual(parseInventory(JSON.stringify(legacy)), legacy);
  assert.deepEqual(parseInventory(serializeInventory(legacy)), legacy);
  const without = { schemaVersion: 1, callBindings: [{ id: "plain" }] };
  assert.equal(serializeInventory(without), JSON.stringify(without));
});

test("a missing stored diagnostic set fails instead of producing empty diagnostics", () => {
  assert.throws(
    () =>
      parseInventory(
        JSON.stringify({
          schemaVersion: 1,
          bindingDiagnosticRecordSets: [],
          callBindings: [
            {
              diagnosticContext: { projectDiagnosticCount: 2, recordsIndex: 0 },
            },
          ],
        }),
      ),
    /diagnostic record set is missing/,
  );
});
