import { createHash } from "node:crypto";
import { goResolutionLimitations } from "./go-oracle.js";
import { javascriptResolutionLimitations } from "./javascript-resolutions.js";
import { phpResolutionLimitations } from "./php-oracle.js";
import { javaResolutionLimitations } from "./java-oracle.js";
import { pythonResolutionLimitations } from "./python-oracle.js";
import { bindingLimitations } from "./bindings.js";
import type { StaticBinding } from "./bindings.js";
import { callSiteLimitations } from "./call-syntax.js";
import { valueSiteLimitations } from "./value-syntax.js";
import { reviewCaptureContext } from "./review-context.js";
import { isTestSource, languageByExtension } from "./source.js";
import type {
  ExpressRoute,
  GoCall,
  FunctionReference,
  FunctionSource,
  Inventory,
  Point,
  PythonResolution,
  JavaResolution,
  PhpResolution,
  GoResolution,
  JavascriptResolution,
  JavaSuppression,
  Query,
  CallSite,
  ValueSite,
  CapturedSource,
} from "./types.js";

const external = new Set(["http-request", "cli-arg", "env", "ipc"]);
const functionKey = (point: Point) =>
  JSON.stringify([
    point.where.file,
    point.where.function,
    point.where.functionLine,
    point.where.functionColumn,
  ]);
const siteKey = (point: Point) =>
  JSON.stringify([
    point.where.line,
    point.where.column,
    point.where.endLine,
    point.where.endColumn,
    point.labels.api,
  ]);

interface PointGroup {
  leadId: string;
  file: string;
  function: string | null;
  functionLine: number | null;
  functionColumn: number | null;
  points: Point[];
  controls?: Point[];
  source?: FunctionSource;
  registeredRoutes?: number;
  routeContexts?: RouteResult[];
  relatedCalls?: number;
  callContexts?: CallResult[];
  relatedResolutions?: number;
  declaredSuppressions?: number;
  suppressionContexts?: JavaSuppression[];
  resolutionContexts?: ResolutionResult[];
  callSites?: CallSite[];
  valueSites?: ValueSite[];
  bindingValueContexts?: BindingValueContext[];
  callBindings?: StaticBinding[];
  callerBindingContexts?: CallerBindingContext[];
}

type ResolutionResult = (
  | PythonResolution
  | JavaResolution
  | PhpResolution
  | GoResolution
  | JavascriptResolution
) & {
  leadId: string;
};
const resolutionResult = (
  inventory: Inventory,
  row:
    | PythonResolution
    | JavaResolution
    | PhpResolution
    | GoResolution
    | JavascriptResolution,
): ResolutionResult => ({
  ...row,
  leadId: createHash("sha256")
    .update(
      JSON.stringify([
        inventory.snapshot,
        "language" in row ? `${row.language}-resolution` : "python-resolution",
        row.file,
        row.line,
        row.api,
        row.form,
      ]),
    )
    .digest("hex"),
});

interface CallResult extends GoCall {
  leadId: string;
}
interface RouteResult extends ExpressRoute {
  leadId: string;
  file: string;
}
interface CallerBindingContext {
  binding: StaticBinding;
  callers: {
    reference: FunctionReference;
    source: FunctionSource;
    callBindings: StaticBinding[];
    valueSites?: ValueSite[];
    bindingValueContexts?: BindingValueContext[];
  }[];
}
interface BindingValueContext {
  bindingId: string;
  reference: FunctionReference;
  valueSites: ValueSite[];
}
interface ResolutionFunctionContext {
  reference: FunctionReference;
  resolutionLeadIds: string[];
  points: Point[];
  controls: Point[];
  resolutionContexts: ResolutionResult[];
  routeContexts?: RouteResult[];
  callContexts?: CallResult[];
  callSites?: CallSite[];
  valueSites?: ValueSite[];
  bindingValueContexts?: BindingValueContext[];
  callBindings?: StaticBinding[];
  callerBindingContexts?: CallerBindingContext[];
}
const under = (file: string, path: string | undefined) =>
  !path || file === path || file.startsWith(path.replace(/\/$/u, "") + "/");
const referenceKey = (reference: FunctionReference) =>
  JSON.stringify([
    reference.file,
    reference.function,
    reference.functionLine,
    reference.functionColumn,
  ]);
const sourceKey = (source: FunctionSource) =>
  JSON.stringify([
    source.file,
    source.function,
    source.startLine,
    source.startColumn,
  ]);
const routeResult = (
  inventory: Inventory,
  route: ExpressRoute,
): RouteResult => ({
  ...route,
  file: route.source.file,
  leadId: createHash("sha256")
    .update(
      JSON.stringify([
        inventory.snapshot,
        "routes",
        route.source.file,
        route.source.startLine,
        route.source.startColumn,
        route.source.endLine,
        route.source.endColumn,
        route.method,
      ]),
    )
    .digest("hex"),
});
function routeNavigation(route: RouteResult) {
  const { code: _, ...source } = route.source;
  return {
    leadId: route.leadId,
    file: route.file,
    pointIds: route.pointIds,
    apis: route.apis,
    method: route.method,
    path: { literal: route.path.literal },
    source,
    callbacks: route.callbacks.map(
      ({ argumentIndex, arrayPath, reference, unresolved }) => ({
        argumentIndex,
        arrayPath,
        ...(reference ? { reference } : { unresolved }),
      }),
    ),
  };
}
const routeLimitations = [
  "Only mapped Express HTTP registrations and direct captured callback declarations are linked. These are source references, not a proven runtime call chain, dataflow or authorization verdict.",
  "Callback order is route-local. Global app.use middleware, mounted router prefixes, conditional registration, dynamic/factory results and unmodeled mutations require separate source review. Missing relationships do not prove a handler is unreachable or unprotected.",
  "Assigned worker scope and test filters can omit registrations or callback source; references outside that scope are not returned.",
];

const callResult = (inventory: Inventory, call: GoCall): CallResult => ({
  ...call,
  leadId: createHash("sha256")
    .update(
      JSON.stringify([
        inventory.snapshot,
        "calls",
        call.caller.file,
        call.caller.line,
        call.callee.file,
        call.callee.line,
      ]),
    )
    .digest("hex"),
});
const callLimitations = [
  "Go static calls are captured declaration references, not call-site spans, proven runtime reachability, dataflow or authorization enforcement.",
  "Interface dispatch, function values, unsupported generic-call forms and missing dependencies can omit edges. Nested closure references may be attributed to their enclosing named function. Missing edges do not prove unreachability.",
  "Both endpoints must be within the assigned source scope. Missing or ambiguous declaration addresses remain unresolved.",
];
function facets(points: Point[]) {
  return Object.fromEntries(
    [...new Set(points.map((point) => point.labels.role))].map((role) => [
      role,
      [
        ...new Set(
          points
            .filter((point) => point.labels.role === role)
            .map((point) => point.labels.facet),
        ),
      ],
    ]),
  );
}

function navigationGroup({ points, controls, ...location }: PointGroup) {
  return {
    ...location,
    pointCount: points.length,
    roles: facets(points),
    ...(controls
      ? { controlCount: controls.length, controls: facets(controls) }
      : {}),
  };
}

export function queryInventory(inventory: Inventory, query: Query = {}) {
  const eligible = inventory.points.filter(
    (point) =>
      (query.includeTests || !point.where.test) &&
      (!query.path ||
        point.where.file === query.path ||
        point.where.file.startsWith(query.path.replace(/\/$/u, "") + "/")) &&
      (!query.function || point.where.function === query.function),
  );
  const matches = (point: Point) =>
    (!query.role || point.labels.role === query.role) &&
    (!query.facet || point.labels.facet === query.facet) &&
    (!query.api || point.labels.api === query.api);
  const routes = (inventory.expressRoutes ?? []).filter(
    (route) => query.includeTests || !route.test,
  );
  const calls = (inventory.goCalls ?? []).filter(
    (call) =>
      query.includeTests ||
      (!isTestSource(call.caller.file) && !isTestSource(call.callee.file)),
  );
  const resolutions = [
    ...(inventory.pythonResolutions ?? []),
    ...(inventory.javaResolutions ?? []),
    ...(inventory.phpResolutions ?? []),
    ...(inventory.goResolutions ?? []),
    ...(inventory.javascriptResolutions ?? []),
  ].filter((row) => query.includeTests || !row.test);
  const callSites = inventory.callSites?.filter(
    (site) => query.includeTests || !isTestSource(site.source.file),
  );
  const localBindings = (key: string) =>
    inventory.callBindings?.filter(
      (row) =>
        (query.includeTests || !isTestSource(row.call.file)) &&
        row.functionCandidates.some((ref) => referenceKey(ref) === key),
    );
  const valueSites = inventory.valueSites?.filter(
    (site) => query.includeTests || !isTestSource(site.source.file),
  );
  const localValueSites = (key: string) =>
    valueSites?.filter((site) =>
      site.functionCandidates.some((ref) => referenceKey(ref) === key),
    );
  const declarationKey = (source: CapturedSource) =>
    JSON.stringify([
      source.file,
      source.fileSha256,
      source.startLine,
      source.startColumn,
      source.endLine,
      source.endColumn,
    ]);
  const targetBodies = new Map(
    (inventory.functionSources ?? [])
      .filter((body) => query.includeTests || !isTestSource(body.file))
      .map((body) => [declarationKey(body), body]),
  );
  const bindingValueContexts = (key: string): BindingValueContext[] =>
    (localBindings(key) ?? []).flatMap((binding) => {
      const body =
        binding.target &&
        targetBodies.get(declarationKey(binding.target.source));
      if (!body) return [];
      const reference = {
        file: body.file,
        function: body.function,
        functionLine: body.startLine,
        functionColumn: body.startColumn,
        test: isTestSource(body.file),
      };
      return [
        {
          bindingId: binding.id,
          reference,
          valueSites: localValueSites(referenceKey(reference)) ?? [],
        },
      ];
    });
  const callerBindingContexts = (
    body: FunctionSource | undefined,
  ): CallerBindingContext[] => {
    if (!body) return [];
    const sameDeclaration = (source: StaticBinding["call"]) =>
      source.file === body.file &&
      source.fileSha256 === body.fileSha256 &&
      source.startLine === body.startLine &&
      source.startColumn === body.startColumn &&
      source.endLine === body.endLine &&
      source.endColumn === body.endColumn;
    return (inventory.callBindings ?? [])
      .filter(
        (row) =>
          row.target &&
          ["static-declaration", "method-declaration-candidate"].includes(
            row.dispatch,
          ) &&
          sameDeclaration(row.target.source) &&
          (query.includeTests || !isTestSource(row.call.file)),
      )
      .map((binding) => ({
        binding,
        callers: binding.functionCandidates.flatMap((reference) => {
          const source = inventory.functionSources?.find(
            (candidate) =>
              candidate.file === reference.file &&
              candidate.function === reference.function &&
              candidate.startLine === reference.functionLine &&
              candidate.startColumn === reference.functionColumn,
          );
          return source
            ? [
                {
                  reference,
                  source,
                  callBindings: localBindings(referenceKey(reference)) ?? [],
                  ...(valueSites
                    ? {
                        valueSites: localValueSites(referenceKey(reference)),
                        bindingValueContexts: bindingValueContexts(
                          referenceKey(reference),
                        ),
                      }
                    : {}),
                },
              ]
            : [];
        }),
      }));
  };
  const localCallSites = (key: string) =>
    callSites?.filter((site) =>
      site.functionCandidates.some((ref) => referenceKey(ref) === key),
    );
  let results: (
    Point | PointGroup | RouteResult | CallResult | ResolutionResult
  )[];
  if (query.kind === "resolutions") {
    results = resolutions
      .filter(
        (row) =>
          under(row.file, query.path) &&
          (!query.function ||
            row.functionCandidates.some(
              (ref) => ref.function === query.function,
            )) &&
          (!query.api || row.api === query.api) &&
          (!(query.role || query.facet) ||
            row.catalogLabels.some(
              (label) =>
                (!query.role || label.role === query.role) &&
                (!query.facet || label.facet === query.facet),
            )),
      )
      .map((row) => resolutionResult(inventory, row));
  } else if (query.kind === "calls") {
    results = calls
      .filter((call) => {
        const sites = [call.caller, call.callee];
        const selected = sites.some(
          (site) =>
            under(site.file, query.path) &&
            (!query.function || site.reference?.function === query.function),
        );
        return (
          selected &&
          (!(query.role || query.facet || query.api) ||
            inventory.points.some(
              (point) =>
                matches(point) &&
                sites.some(
                  (site) =>
                    site.reference &&
                    referenceKey(site.reference) === functionKey(point),
                ),
            ))
        );
      })
      .map((call) => callResult(inventory, call));
  } else if (query.kind === "routes") {
    const pointIndex = new Map(
      inventory.points.map((point) => [point.id, point]),
    );
    results = routes
      .filter(
        (route) =>
          (query.function
            ? route.callbacks.some(
                (callback) =>
                  callback.reference &&
                  callback.reference.function === query.function &&
                  under(callback.reference.file, query.path),
              )
            : under(route.source.file, query.path) ||
              route.callbacks.some(
                (callback) =>
                  callback.reference &&
                  under(callback.reference.file, query.path),
              )) &&
          route.pointIds.some((id) => {
            const point = pointIndex.get(id);
            return point && matches(point);
          }),
      )
      .map((route) => routeResult(inventory, route));
  } else if (!query.kind || query.kind === "points")
    results = eligible.filter(matches);
  else {
    const groups = new Map<string, Point[]>();
    for (const point of eligible) {
      if (!point.where.function) continue;
      const key = functionKey(point);
      const group = groups.get(key) ?? [];
      group.push(point);
      groups.set(key, group);
    }
    results = [];
    for (const group of groups.values()) {
      let selected: Point[] = [];
      if (query.kind === "source-sink") {
        const sources = group.filter(
          (p) =>
            p.labels.role === "source" &&
            (query.allSources || external.has(p.labels.facet)),
        );
        const sinks = group.filter(
          (p) =>
            p.labels.role === "sink" &&
            (!query.facet || p.labels.facet === query.facet),
        );
        const used = new Set<Point>();
        for (const source of sources)
          for (const sink of sinks)
            if (siteKey(source) !== siteKey(sink)) {
              used.add(source);
              used.add(sink);
            }
        selected = group.filter((p) => used.has(p));
      } else if (query.kind === "sink-sanitizer") {
        if (
          query.includeControls ||
          !group.some((p) => p.labels.role === "sanitizer")
        )
          selected = group.filter(
            (p) => p.labels.role === "sink" && matches(p),
          );
      } else if (
        query.includeControls ||
        !group.some((p) => p.labels.role === "guard")
      ) {
        selected = group.filter(
          (p) => p.labels.role === "entrypoint" && matches(p),
        );
      }
      if (selected.length && selected.some(matches)) {
        // Only a selected full-function query carries the captured body.
        // Broad queries and navigation keep their existing compact output.
        const source =
          query.view !== "navigation" &&
          query.path === group[0].where.file &&
          query.function
            ? inventory.functionSources?.find(
                (source) =>
                  source.file === group[0].where.file &&
                  source.function === group[0].where.function &&
                  source.startLine === group[0].where.functionLine &&
                  source.startColumn === group[0].where.functionColumn,
              )
            : undefined;
        const related = routes.filter((route) =>
          route.callbacks.some(
            (callback) =>
              callback.reference &&
              referenceKey(callback.reference) === functionKey(group[0]),
          ),
        );
        const relatedCalls = calls.filter((call) =>
          [call.caller, call.callee].some(
            (site) =>
              site.reference &&
              referenceKey(site.reference) === functionKey(group[0]),
          ),
        );
        const relatedResolutions = resolutions.filter((row) =>
          row.functionCandidates.some(
            (ref) => referenceKey(ref) === functionKey(group[0]),
          ),
        );
        const suppressions = (inventory.javaSuppressions ?? []).filter((span) =>
          group.some(
            (point) =>
              point.where.file === span.file &&
              point.where.line >= span.startLine &&
              point.where.line <= span.endLine,
          ),
        );
        results.push({
          ...(inventory.javaSuppressions !== undefined
            ? { declaredSuppressions: suppressions.length }
            : {}),
          ...(query.view !== "navigation" &&
          query.path === group[0].where.file &&
          query.function &&
          suppressions.length
            ? { suppressionContexts: suppressions }
            : {}),
          ...(inventory.pythonResolutions !== undefined ||
          inventory.javaResolutions !== undefined ||
          inventory.phpResolutions !== undefined ||
          inventory.goResolutions !== undefined ||
          inventory.javascriptResolutions !== undefined
            ? { relatedResolutions: relatedResolutions.length }
            : {}),
          ...(query.view !== "navigation" &&
          query.path === group[0].where.file &&
          query.function &&
          relatedResolutions.length
            ? {
                resolutionContexts: relatedResolutions.map((row) =>
                  resolutionResult(inventory, row),
                ),
              }
            : {}),
          ...(inventory.goCalls !== undefined
            ? { relatedCalls: relatedCalls.length }
            : {}),
          ...(query.view !== "navigation" &&
          query.path === group[0].where.file &&
          query.function &&
          relatedCalls.length
            ? {
                callContexts: relatedCalls.map((call) =>
                  callResult(inventory, call),
                ),
              }
            : {}),
          ...(inventory.expressRoutes !== undefined
            ? { registeredRoutes: related.length }
            : {}),
          ...(query.view !== "navigation" &&
          query.path === group[0].where.file &&
          query.function &&
          related.length
            ? {
                routeContexts: related.map((route) =>
                  routeResult(inventory, route),
                ),
              }
            : {}),
          leadId: createHash("sha256")
            .update(
              JSON.stringify([
                inventory.snapshot,
                query.kind,
                functionKey(group[0]),
              ]),
            )
            .digest("hex"),
          file: group[0].where.file,
          function: group[0].where.function,
          functionLine: group[0].where.functionLine,
          functionColumn: group[0].where.functionColumn,
          points: selected,
          ...(source ? { source } : {}),
          ...(source && query.includeControls && inventory.callBindings
            ? {
                callBindings: localBindings(functionKey(group[0])),
                callerBindingContexts: callerBindingContexts(source),
              }
            : {}),
          ...(source && query.includeControls && callSites
            ? { callSites: localCallSites(functionKey(group[0])) }
            : {}),
          ...(source && query.includeControls && valueSites
            ? {
                valueSites: localValueSites(functionKey(group[0])),
                bindingValueContexts: bindingValueContexts(
                  functionKey(group[0]),
                ),
              }
            : {}),
          ...(query.includeControls
            ? {
                controls: group.filter((p) =>
                  ["guard", "sanitizer"].includes(p.labels.role),
                ),
              }
            : {}),
        });
      }
    }
  }
  const offset = query.offset ?? 0,
    limit = query.limit ?? 50;
  const page = results.slice(offset, offset + limit);
  // Review only selected, returned API leads. Catalog labels never become POIs.
  const resolutionFunctionContexts = new Map<
    string,
    ResolutionFunctionContext
  >();
  const functionContext = (
    ref: FunctionReference,
  ): Omit<ResolutionFunctionContext, "resolutionLeadIds"> => {
    const key = referenceKey(ref);
    const local = eligible.filter((point) => functionKey(point) === key);
    const relatedRoutes = routes.filter((route) =>
      route.callbacks.some(
        (callback) =>
          callback.reference && referenceKey(callback.reference) === key,
      ),
    );
    const relatedCalls = calls.filter((call) =>
      [call.caller, call.callee].some(
        (site) => site.reference && referenceKey(site.reference) === key,
      ),
    );
    return {
      reference: ref,
      ...(callSites ? { callSites: localCallSites(key) } : {}),
      ...(valueSites
        ? {
            valueSites: localValueSites(key),
            bindingValueContexts: bindingValueContexts(key),
          }
        : {}),
      ...(inventory.callBindings
        ? {
            callBindings: localBindings(key),
            callerBindingContexts: callerBindingContexts(
              inventory.functionSources?.find(
                (body) =>
                  body.file === ref.file &&
                  body.function === ref.function &&
                  body.startLine === ref.functionLine &&
                  body.startColumn === ref.functionColumn,
              ),
            ),
          }
        : {}),
      resolutionContexts: resolutions
        .filter((candidate) =>
          candidate.functionCandidates.some(
            (reference) => referenceKey(reference) === key,
          ),
        )
        .map((candidate) => resolutionResult(inventory, candidate)),
      points: local.filter(
        (point) => !["guard", "sanitizer"].includes(point.labels.role),
      ),
      controls: local.filter((point) =>
        ["guard", "sanitizer"].includes(point.labels.role),
      ),
      ...(relatedRoutes.length
        ? {
            routeContexts: relatedRoutes.map((route) =>
              routeResult(inventory, route),
            ),
          }
        : {}),
      ...(relatedCalls.length
        ? {
            callContexts: relatedCalls.map((call) =>
              callResult(inventory, call),
            ),
          }
        : {}),
    };
  };
  const reviewResolutions =
    query.kind === "resolutions" &&
    query.includeControls &&
    query.view !== "navigation" &&
    query.path &&
    query.function &&
    page.some((row) => "catalogLabels" in row && row.file === query.path);
  if (reviewResolutions)
    for (const row of page) {
      if (!("catalogLabels" in row)) continue;
      for (const ref of row.functionCandidates) {
        if (
          ref.file !== query.path ||
          ref.function !== query.function ||
          (ref.test && !query.includeTests)
        )
          continue;
        const key = referenceKey(ref);
        const existing = resolutionFunctionContexts.get(key);
        if (existing) {
          if (!existing.resolutionLeadIds.includes(row.leadId))
            existing.resolutionLeadIds.push(row.leadId);
          continue;
        }
        resolutionFunctionContexts.set(key, {
          ...functionContext(ref),
          resolutionLeadIds: [row.leadId],
        });
      }
    }
  // An exact declaration selection can continue through helpers with no API lead.
  // These contexts do not create primary results or change their lead identities.
  const deliveredDeclarations = new Set([
    ...resolutionFunctionContexts.keys(),
    ...page.flatMap((row) =>
      "points" in row && row.source ? [sourceKey(row.source)] : [],
    ),
  ]);
  const functionContexts =
    query.includeControls &&
    query.view !== "navigation" &&
    query.path &&
    query.function
      ? (inventory.functionSources ?? [])
          .filter(
            (source) =>
              source.file === query.path &&
              source.function === query.function &&
              (query.includeTests || !isTestSource(source.file)) &&
              !deliveredDeclarations.has(sourceKey(source)),
          )
          .map((source) => ({
            ...functionContext({
              file: source.file,
              function: source.function,
              functionLine: source.startLine,
              functionColumn: source.startColumn,
              test: isTestSource(source.file),
            }),
            source,
          }))
      : [];
  const reviewContexts = [
    ...resolutionFunctionContexts.values(),
    ...functionContexts,
  ];
  const returnedRoutes = page
    .flatMap((row) =>
      "callbacks" in row
        ? [row]
        : "points" in row
          ? (row.routeContexts ?? [])
          : [],
    )
    .concat(reviewContexts.flatMap((context) => context.routeContexts ?? []));
  const alreadyDelivered = new Set([
    ...functionContexts.map((context) => sourceKey(context.source)),
    ...page.flatMap((row) =>
      "points" in row && row.source ? [sourceKey(row.source)] : [],
    ),
  ]);
  const callbackSources = new Map<string, FunctionSource>();
  if (query.view !== "navigation") {
    const sources = new Map(
      (inventory.functionSources ?? []).map((source) => [
        sourceKey(source),
        source,
      ]),
    );
    for (const route of returnedRoutes)
      for (const callback of route.callbacks) {
        const ref = callback.reference;
        if (!ref || (ref.test && !query.includeTests)) continue;
        const key = referenceKey(ref),
          source = sources.get(key);
        if (!source || alreadyDelivered.has(key)) continue;
        const contains =
          source.file === route.source.file &&
          (source.startLine > route.source.startLine ||
            (source.startLine === route.source.startLine &&
              source.startColumn >= route.source.startColumn)) &&
          (source.endLine < route.source.endLine ||
            (source.endLine === route.source.endLine &&
              source.endColumn <= route.source.endColumn));
        if (!contains) callbackSources.set(key, source);
      }
  }
  const returnedCalls = page
    .flatMap((row) =>
      "caller" in row ? [row] : "points" in row ? (row.callContexts ?? []) : [],
    )
    .concat(reviewContexts.flatMap((context) => context.callContexts ?? []));
  const callSources = new Map<string, FunctionSource>();
  if (query.view !== "navigation")
    for (const call of returnedCalls)
      for (const site of [call.caller, call.callee]) {
        const ref = site.reference;
        if (!ref) continue;
        const key = referenceKey(ref);
        if (alreadyDelivered.has(key)) continue;
        const source = inventory.functionSources?.find(
          (source) => sourceKey(source) === key,
        );
        if (source) callSources.set(key, source);
      }
  const returnedResolutions = page
    .flatMap((row) =>
      "catalogLabels" in row
        ? [row]
        : "points" in row
          ? (row.resolutionContexts ?? [])
          : [],
    )
    .concat(reviewContexts.flatMap((context) => context.resolutionContexts));
  const resolutionSources = new Map<string, FunctionSource>();
  if (query.view !== "navigation")
    for (const row of returnedResolutions)
      for (const ref of row.functionCandidates) {
        const key = referenceKey(ref);
        if (alreadyDelivered.has(key)) continue;
        const source = inventory.functionSources?.find(
          (source) => sourceKey(source) === key,
        );
        if (source) resolutionSources.set(key, source);
      }
  if (reviewResolutions) {
    // Keep candidate bodies in resolutionSources and deliver related bodies once.
    for (const key of resolutionSources.keys()) {
      callbackSources.delete(key);
      callSources.delete(key);
    }
    for (const key of callbackSources.keys()) callSources.delete(key);
  }
  const reviewingFunction = Boolean(
    reviewResolutions ||
    functionContexts.length ||
    (query.includeControls &&
      query.view !== "navigation" &&
      query.function &&
      page.some((row) => "points" in row && row.file === query.path)),
  );
  const reviewDiagnostics =
    query.includeControls &&
    query.view !== "navigation" &&
    query.path &&
    (reviewingFunction ||
      inventory.bindingDiagnosticContexts?.some((context) =>
        context.records.some((record) => record.file === query.path),
      ));
  const captureContext =
    query.includeControls && query.view !== "navigation" && query.path
      ? reviewCaptureContext(inventory, query.path)
      : undefined;
  return {
    inventoryId: inventory.id,
    kind: query.kind ?? "points",
    total: results.length,
    offset,
    results: page.map((result) => {
      if (query.view !== "navigation") return result;
      if ("catalogLabels" in result) {
        const { code: _, ...source } = result.source;
        return { ...result, source };
      }
      if ("callbacks" in result) return routeNavigation(result);
      if ("points" in result) return navigationGroup(result);
      if ("caller" in result) return result;
      const { code: _, ...location } = result;
      return location;
    }),
    ...(captureContext ? { captureContext } : {}),
    ...(reviewingFunction
      ? {
          callSiteAvailability: inventory.callSites !== undefined,
          valueSiteAvailability: inventory.valueSites !== undefined,
          valueSiteLimitations,
          bindingAvailability:
            inventory.coverage?.compiler?.bindingLanguages ?? [],
          bindingLimitations,
          callerBindingLimitations: [
            "Caller contexts match compiler target declarations to the selected captured declaration by exact source bounds and full-file hash. Method-declaration candidates retain their dispatch/receiver gaps and are not proven runtime callers. Their caller candidates are structural containment, not proof of execution or runtime dispatch. Other local bindings are source-review context, not inferred value flow. This is one incoming declaration step only; missing callers do not prove absence.",
          ],
          callSiteLimitations,
        }
      : {}),
    ...(reviewDiagnostics && inventory.bindingDiagnosticContexts !== undefined
      ? {
          bindingDiagnosticContexts: inventory.bindingDiagnosticContexts
            .filter(
              (context) =>
                context.language ===
                languageByExtension[query.path!.split(".").at(-1) ?? ""],
            )
            .map((context) => ({
              language: context.language,
              projectDiagnosticCount: context.projectDiagnosticCount,
              diagnosticFiles: [
                ...new Set(
                  context.records.flatMap((record) =>
                    record.file === null ? [] : [record.file],
                  ),
                ),
              ].map((file) => ({
                file,
                count: context.records.filter((record) => record.file === file)
                  .length,
              })),
              records: context.records.filter(
                (record) => record.file === query.path,
              ),
            })),
          bindingDiagnosticLimitations: [
            "Project counts describe available native diagnostics before worker filtering. Diagnostic files identify in-scope affected files; records retain exact available text for the selected file. Query another literal diagnostic file with includeControls in full view to inspect its messages, or request existing inventory details for all available in-scope diagnostics. Test diagnostics can affect the pass independently of test-source filters. Empty local/scoped records do not clear a project-wide gap or make a binding complete.",
          ],
        }
      : {}),
    ...(query.view === "navigation" ? { view: "navigation" as const } : {}),
    ...(functionContexts.length
      ? {
          functionContexts,
          functionReviewLimitations: [
            "An exact path/function selection with includeControls returns captured declarations even when no primary API or composition lead matches. Primary results, totals, pagination and lead identities remain separate. Same-name declarations retain distinct source bounds; names do not establish identity.",
            "Contexts contain recorded local facts and one incoming static declaration step. Follow caller references with another exact selection to inspect longer chains. Missing frames or contexts do not prove absence, runtime reachability, value flow or control enforcement; inspect source, coverage and unresolved dispatch.",
          ],
        }
      : {}),
    ...(reviewResolutions
      ? {
          resolutionFunctionContexts: [...resolutionFunctionContexts.values()],
          resolutionReviewLimitations: [
            "Function contexts join returned API leads to structural declaration candidates. Points and controls are recorded in that declaration, independently of API/catalog filters; they are not matched to an exact API expression or value.",
            "Same-declaration resolutionContexts retain API facts independently of the selecting API/catalog filters, including possible resource-identity counterevidence. Co-location does not bind a constructor, receiver or guard to the selected expression; inspect the captured source and unresolved aliases.",
            "Recorded guards and sanitizers may apply to another value, run later or occur on another branch. Empty controls do not establish missing protection in callers or middleware. Review captured source and control flow before deciding.",
            "Only existing captured call and route facts are attached. Missing contexts do not establish absence, reachability, dataflow or enforcement; inspect backend coverage and limitations. No project graph is inferred for other languages.",
          ],
        }
      : {}),
    ...(query.kind === "routes" || returnedRoutes.length
      ? {
          routeContextLimitations: [
            ...routeLimitations,
            ...(inventory.expressRoutes === undefined
              ? [
                  "This saved inventory has no route relationship facts; request current mapping to build them.",
                ]
              : []),
          ],
          ...(query.view !== "navigation"
            ? { callbackSources: [...callbackSources.values()] }
            : {}),
        }
      : {}),
    ...(query.kind === "calls" || returnedCalls.length
      ? {
          callContextLimitations: [
            ...callLimitations,
            ...(inventory.goCalls === undefined
              ? [
                  "This inventory has no Go oracle call facts; inspect compiler coverage and prepare current mapping with a configured, applicable Go toolchain.",
                ]
              : []),
          ],
          ...(query.view !== "navigation"
            ? { callSources: [...callSources.values()] }
            : {}),
        }
      : {}),
    ...(query.kind === "resolutions" || returnedResolutions.length
      ? {
          resolutionAvailability: {
            python: inventory.pythonResolutions !== undefined,
            java: inventory.javaResolutions !== undefined,
            php: inventory.phpResolutions !== undefined,
            go: inventory.goResolutions !== undefined,
            javascript: inventory.javascriptResolutions !== undefined,
          },
          resolutionContextLimitations: [
            ...(inventory.pythonResolutions !== undefined ||
            returnedResolutions.some((row) => !("language" in row))
              ? pythonResolutionLimitations
              : []),
            ...(inventory.javaResolutions !== undefined ||
            returnedResolutions.some(
              (row) => "language" in row && row.language === "java",
            )
              ? javaResolutionLimitations
              : []),
            ...(inventory.phpResolutions !== undefined
              ? phpResolutionLimitations
              : []),
            ...(inventory.goResolutions !== undefined
              ? goResolutionLimitations
              : []),
            ...(inventory.javascriptResolutions !== undefined
              ? javascriptResolutionLimitations
              : []),
            ...(inventory.pythonResolutions === undefined &&
            inventory.javaResolutions === undefined &&
            inventory.phpResolutions === undefined &&
            inventory.goResolutions === undefined &&
            inventory.javascriptResolutions === undefined
              ? [
                  "This inventory has no Python resolution facts, Java resolution facts, PHP resolution facts, Go resolution facts or JS/TS resolution facts; inspect compiler coverage and prepare current mapping with a configured applicable oracle.",
                ]
              : []),
          ],
          ...(query.view !== "navigation"
            ? { resolutionSources: [...resolutionSources.values()] }
            : {}),
        }
      : {}),
    nextOffset: offset + limit < results.length ? offset + limit : null,
    interpretation:
      "Points and co-location guide source review. They do not prove a vulnerability, dataflow, effective sanitizer, or enforced guard.",
  };
}

/** Navigation for every matching function, without repeating full point records. */
export function inventorySeeds(
  inventory: Inventory,
  options: Pick<Query, "includeControls"> = {},
) {
  return Object.fromEntries(
    (["source-sink", "sink-sanitizer", "entrypoint-guard"] as const).map(
      (kind) => {
        const query = queryInventory(inventory, {
          kind,
          ...options,
          limit: inventory.points.length,
        });
        return [
          kind,
          {
            total: query.total,
            ...(options.includeControls ? { includeControls: true } : {}),
            results: query.results.map((result) =>
              navigationGroup(result as PointGroup),
            ),
          },
        ];
      },
    ),
  );
}
