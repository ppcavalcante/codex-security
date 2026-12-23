import assert from "node:assert/strict";
import { test } from "node:test";
import type { Inventory, MapDefinition } from "../src/semantic-maps/types.ts";
import { importSource } from "./import-module.ts";
const { normalizePoints } = await importSource(
  "src/semantic-maps/normalize.ts",
  {
    define: {
      __filename: JSON.stringify(import.meta.filename),
      __dirname: JSON.stringify(import.meta.dirname),
    },
  },
);
const { queryInventory, inventorySeeds } = await importSource(
  "src/semantic-maps/query.ts",
);
function fixture(
  files: Record<string, string>,
  registrations: { file: string; text: string; api?: string }[],
) {
  const labels = Object.fromEntries(
    registrations.map((r, i) => [
      `poi-route-${i}`,
      {
        role: "entrypoint",
        facet: "http-handler",
        api: r.api ?? "express.Application.get",
      },
    ]),
  );
  const map = {
    id: "javascript-ext-express",
    language: "javascript",
    labels,
    rules: [],
    coverage: { symbols: 0, mapped: 0, excluded: 0, unreviewed: 0 },
  } as MapDefinition;
  const matches = registrations.map((r, i) => {
    const text = files[r.file],
      start = text.indexOf(r.text);
    assert.ok(start >= 0);
    function position(offset: number) {
      const before = text.slice(0, offset),
        lines = before.split("\n");
      return { line: lines.length, col: Buffer.byteLength(lines.at(-1)!) + 1 };
    }
    return {
      check_id: `poi-route-${i}`,
      path: r.file,
      start: position(start),
      end: position(start + r.text.length),
      extra: { lines: r.text },
    };
  });
  const normalized = normalizePoints(
    matches,
    [map],
    "/snapshot",
    new Map(
      Object.entries(files).map(([file, text]) => [file, Buffer.from(text)]),
    ),
  );
  return {
    schemaVersion: 1,
    id: "fixture",
    snapshot: "snapshot",
    points: normalized.points,
    functionSources: normalized.functionSources,
    expressRoutes: normalized.expressRoutes,
  } as Inventory;
}
const common = {
  "app.js":
    "const c = require('./controllers'); const auth = require('./guards');\napp.get('/items/:id', auth.requireMember, c.show);\napp.post('/items', [auth.requireMember, [auth.checkInput]], c.create);\nconst unrelated = {get(){}}; unrelated.get('/not-a-route', c.show);",
  "controllers.js":
    "exports.show = (req,res) => res.send(req.params.id);\nexports.create = function create(req,res) { res.send(req.body); };",
  "guards.js":
    "exports.requireMember = (req,res,next) => { if (!req.user) return res.sendStatus(401); next(); };\nexports.checkInput = (req,res,next) => { next(); };",
};
const registrations = [
  { file: "app.js", text: "app.get('/items/:id', auth.requireMember, c.show)" },
  {
    file: "app.js",
    text: "app.post('/items', [auth.requireMember, [auth.checkInput]], c.create)",
    api: "express.IRouter.post",
  },
];
test("mapped Express registrations link captured CommonJS callback declarations and preserve order", () => {
  const inventory = fixture(common, registrations);
  assert.equal(inventory.expressRoutes!.length, 2);
  const rows = inventory.expressRoutes!;
  assert.equal(rows[0].method, "GET");
  assert.equal(rows[0].path.literal, "/items/:id");
  assert.deepEqual(
    rows[0].callbacks.map((c) => c.reference?.file),
    ["guards.js", "controllers.js"],
  );
  assert.deepEqual(
    rows[0].callbacks.map((c) => c.reference?.function),
    ["exports.requireMember", "exports.show"],
  );
  assert.deepEqual(
    rows[1].callbacks.map((c) => [c.argumentIndex, c.arrayPath]),
    [
      [1, [0]],
      [1, [1, 0]],
      [2, []],
    ],
  );
  assert.equal(rows[1].callbacks[2].reference?.function, "create");
  assert.ok(
    inventory.functionSources!.some(
      (f) =>
        f.function === "exports.requireMember" &&
        f.code.includes("res.sendStatus(401)"),
    ),
  );
  assert.ok(!JSON.stringify(rows).includes("not-a-route"));
});
test("route queries select a handler and return deduplicated callback source, with compact navigation", () => {
  const inventory = fixture(common, registrations);
  const full = queryInventory(inventory, {
    kind: "routes",
    path: "controllers.js",
    function: "exports.show",
  });
  assert.equal(full.total, 1);
  assert.equal(full.results[0].source.file, "app.js");
  assert.deepEqual(
    full.callbackSources.map((f: { function: string }) => f.function),
    ["exports.requireMember", "exports.show"],
  );
  assert.ok(
    full.routeContextLimitations.some((s: string) =>
      s.includes("Global app.use"),
    ),
  );
  const navigation = queryInventory(inventory, {
    kind: "routes",
    path: "app.js",
    view: "navigation",
  });
  assert.equal(navigation.total, 2);
  assert.equal(navigation.results[0].leadId, full.results[0].leadId);
  assert.equal("code" in navigation.results[0].source, false);
  assert.equal("expression" in navigation.results[0].callbacks[0], false);
  assert.equal("callbackSources" in navigation, false);
  const page = queryInventory(inventory, {
    kind: "routes",
    offset: 1,
    limit: 1,
  });
  assert.equal(page.results.length, 1);
  assert.equal(page.nextOffset, null);
  assert.equal(
    page.callbackSources.filter(
      (f: { function: string }) => f.function === "exports.requireMember",
    ).length,
    1,
  );
  assert.equal(
    queryInventory(inventory, { kind: "routes", role: "sink" }).total,
    0,
  );
  assert.equal(
    queryInventory(inventory, { kind: "routes", api: "express.IRouter.post" })
      .total,
    1,
  );
});
test("named ESM imports, aliases, local functions, destructured require and same-name exports retain identities", () => {
  const files = {
    "app.ts":
      "import { handle as show } from './a'; import * as other from './b'; const { check: guard } = require('./guards'); function local(req,res) {} const alias = local;\napp.get('/a', guard, show); app.get('/b', other.handle); app.get('/local', alias);",
    "a.ts": "export function handle(req,res) { res.send('a'); }",
    "b.ts": "export const handle = (req,res) => res.send('b');",
    "guards.js": "exports.check = function check(req,res,next) { next(); };",
  };
  const saved = fixture(
    files,
    [
      "app.get('/a', guard, show)",
      "app.get('/b', other.handle)",
      "app.get('/local', alias)",
    ].map((text) => ({ file: "app.ts", text })),
  );
  assert.deepEqual(
    saved.expressRoutes!.map((r) => r.callbacks.at(-1)?.reference?.file),
    ["a.ts", "b.ts", "app.ts"],
  );
  assert.equal(
    saved.expressRoutes![0].callbacks[0].reference?.function,
    "check",
  );
  assert.equal(
    saved.expressRoutes![2].callbacks[0].reference?.function,
    "local",
  );
});
test("factories, reassignment, parameter callbacks and dynamic paths remain explicit source questions", () => {
  const files = {
    "app.js":
      "const c = require('./controllers'); let mutable = c.handle; mutable = c.other; const dynamic = makeCallbacks();\napp.get(pathForUser(), guardFactory(), mutable, dynamic.handle, c[action]);\nfunction install(callback) { app.get('/parameter', callback); }",
    "controllers.js":
      "exports.handle = (req,res) => res.send('a'); exports.other = (req,res) => res.send('b');",
  };
  const saved = fixture(
    files,
    [
      "app.get(pathForUser(), guardFactory(), mutable, dynamic.handle, c[action])",
      "app.get('/parameter', callback)",
    ].map((text) => ({ file: "app.js", text })),
  );
  assert.equal(saved.expressRoutes![0].path.literal, null);
  assert.equal(saved.expressRoutes![0].path.expression, "pathForUser()");
  assert.ok(
    saved
      .expressRoutes!.flatMap((r) => r.callbacks)
      .every((c) => !c.reference && c.unresolved),
  );
  const rewritten = fixture(
    {
      "app.js": "function handle() {} handle = another; app.get('/x', handle);",
    },
    [{ file: "app.js", text: "app.get('/x', handle)" }],
  );
  assert.equal(rewritten.expressRoutes![0].callbacks[0].reference, undefined);
});
test("route-object chains, inline Unicode locations, unknown mount prefixes and test filtering", () => {
  const code =
    "const π = 1; app.route('/inline').get((req,res) => { res.send('INLINE_BODY'); });";
  const call =
    "app.route('/inline').get((req,res) => { res.send('INLINE_BODY'); })";
  const saved = fixture(
    {
      "app.js": code,
      "test/routes.test.js": "app.get('/test', (req,res) => res.end());",
    },
    [
      { file: "app.js", text: call, api: "express.IRoute.get" },
      {
        file: "test/routes.test.js",
        text: "app.get('/test', (req,res) => res.end())",
      },
    ],
  );
  assert.equal(
    saved.expressRoutes![0].source.startColumn,
    Buffer.byteLength("const π = 1; ") + 1,
  );
  assert.equal(saved.expressRoutes![0].path.literal, "/inline");
  const full = queryInventory(saved, { kind: "routes" });
  assert.equal(full.total, 1);
  assert.equal(full.callbackSources.length, 0);
  assert.ok(full.results[0].source.code.includes("INLINE_BODY"));
  const nav = queryInventory(saved, { kind: "routes", view: "navigation" });
  assert.equal(JSON.stringify(nav).includes("INLINE_BODY"), false);
  assert.equal(
    queryInventory(saved, { kind: "routes", includeTests: true }).total,
    2,
  );
});
test("querying old inventories preserves point behavior and reports unavailable route facts", () => {
  const saved = fixture(common, registrations);
  const points = queryInventory(saved).results;
  delete saved.expressRoutes;
  assert.deepEqual(queryInventory(saved).results, points);
  const unavailable = queryInventory(saved, { kind: "routes" });
  assert.equal(unavailable.total, 0);
  assert.ok(
    unavailable.routeContextLimitations.some((s: string) =>
      s.includes("no route relationship facts"),
    ),
  );
});

test("selected function groups carry route context without duplicating an already delivered body", () => {
  const saved = fixture(common, registrations);
  const ref = saved.expressRoutes![0].callbacks[1].reference!;
  saved.points.push({
    ...saved.points[0],
    id: "synthetic-operation",
    map: "javascript",
    labels: {
      role: "sink",
      facet: "file-write",
      api: "example.write",
      origin: "map",
    },
    where: {
      ...saved.points[0].where,
      file: ref.file,
      line: ref.functionLine,
      column: ref.functionColumn,
      function: ref.function,
      functionLine: ref.functionLine,
      functionColumn: ref.functionColumn,
    },
  });
  const options = {
    kind: "sink-sanitizer" as const,
    path: ref.file,
    function: ref.function,
    includeControls: true,
  };
  const full = queryInventory(saved, options);
  assert.equal(full.results[0].registeredRoutes, 1);
  assert.equal(full.results[0].routeContexts[0].source.file, "app.js");
  assert.equal(full.results[0].source.function, ref.function);
  assert.deepEqual(
    full.callbackSources.map((source: { function: string }) => source.function),
    ["exports.requireMember"],
  );
  const navigation = queryInventory(saved, { ...options, view: "navigation" });
  assert.equal(navigation.results[0].registeredRoutes, 1);
  assert.equal("routeContexts" in navigation.results[0], false);
  assert.equal("source" in navigation.results[0], false);
  assert.equal(full.results[0].leadId, navigation.results[0].leadId);
  assert.equal(
    inventorySeeds(saved, { includeControls: true })[
      "sink-sanitizer"
    ].results.find((row: { file: string }) => row.file === ref.file)
      .registeredRoutes,
    1,
  );
});
test("duplicate map APIs describe one registration and route lead identity retains snapshot binding", () => {
  const saved = fixture(common, [
    registrations[0],
    { ...registrations[0], api: "express.IRouter.get" },
  ]);
  assert.equal(saved.points.length, 2);
  assert.equal(saved.expressRoutes!.length, 1);
  assert.equal(saved.expressRoutes![0].pointIds.length, 2);
  assert.deepEqual(saved.expressRoutes![0].apis, [
    "express.Application.get",
    "express.IRouter.get",
  ]);
  const before = queryInventory(saved, {
    kind: "routes",
    api: "express.IRouter.get",
  });
  assert.equal(before.total, 1);
  assert.notEqual(
    before.results[0].leadId,
    queryInventory({ ...saved, snapshot: "edited" }, { kind: "routes" })
      .results[0].leadId,
  );
});
test("snapshot-only module lookup does not execute modules or invent global, external or shadowed bindings", () => {
  const saved = fixture(
    {
      "app.js":
        "const c = require('./controllers'); const external = require('missing-package');\napp.get('/captured', c.handle); app.get('/external', external.handle); app.get('/global', missingGlobal);",
      "controllers.js":
        "throw new Error('SOURCE_MUST_NOT_EXECUTE'); exports.handle = (req,res) => res.end(); function missingGlobal() {}",
    },
    [
      "app.get('/captured', c.handle)",
      "app.get('/external', external.handle)",
      "app.get('/global', missingGlobal)",
    ].map((text) => ({ file: "app.js", text })),
  );
  assert.equal(
    saved.expressRoutes![0].callbacks[0].reference?.file,
    "controllers.js",
  );
  assert.equal(saved.expressRoutes![1].callbacks[0].reference, undefined);
  assert.equal(saved.expressRoutes![2].callbacks[0].reference, undefined);
  const shadowed = fixture(
    {
      "app.js":
        "function require() { return {}; } const c = require('./controllers'); app.get('/shadowed', c.handle);",
      "controllers.js": common["controllers.js"],
    },
    [{ file: "app.js", text: "app.get('/shadowed', c.handle)" }],
  );
  assert.equal(shadowed.expressRoutes![0].callbacks[0].reference, undefined);
  const mutated = fixture(
    {
      ...common,
      "app.js":
        "const c = require('./controllers'); c.show = c.create; app.get('/changed', c.show);",
    },
    [{ file: "app.js", text: "app.get('/changed', c.show)" }],
  );
  assert.equal(mutated.expressRoutes![0].callbacks[0].reference, undefined);
});
