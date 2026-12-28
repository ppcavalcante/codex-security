import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod/v4";
import {
  SemanticMaps,
  type SemanticMapBinding,
} from "../semantic-maps/service.js";
import { roles } from "../semantic-maps/types.js";
import {
  semanticMapModelContext,
  semanticMapQueryResponse,
} from "../semantic-maps/presentation.js";
import { readingAnnotations, writingAnnotations } from "./tool-annotations.js";

export function registerSemanticMapTools(
  server: McpServer,
  pluginRoot: string,
  binding?: SemanticMapBinding,
) {
  const service = new SemanticMaps(pluginRoot, undefined, binding);
  const targetPath = z
    .string()
    .min(1)
    .describe(
      "Absolute authorized local repository or source directory. Use the same target when querying a saved inventory.",
    );
  const meta = { ui: { visibility: ["model"] } };
  async function result(operation: () => Promise<object>) {
    try {
      const data = await operation();
      return {
        content: [{ type: "text" as const, text: JSON.stringify(data) }],
        structuredContent: data as Record<string, unknown>,
      };
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: error instanceof Error ? error.message : String(error),
          },
        ],
      };
    }
  }
  server.registerTool(
    "get_codex_security_semantic_map_status",
    {
      title: "Inspect semantic-map dependencies and coverage",
      description:
        "Inspect bundled maps and pinned Opengrep availability. Supply preparationId to check background readiness without waiting; continue source review while preparing. Supply inventoryId for full unabridged diagnostics, coverage lists and the function navigation index. Ordinary queries return coverage summaries to avoid repeating those details. Makes no network or model requests.",
      inputSchema: z.strictObject({
        targetPath,
        inventoryId: z.uuid().optional(),
        preparationId: z.uuid().optional(),
      }),
      annotations: readingAnnotations,
      _meta: meta,
    },
    ({ targetPath, inventoryId, preparationId }, extra) =>
      result(async () =>
        preparationId
          ? semanticMapModelContext(
              await service.preparation(targetPath, preparationId),
            )
          : inventoryId
            ? service.details(targetPath, inventoryId, extra.signal)
            : service.status(targetPath, extra.signal),
      ),
  );
  server.registerTool(
    "build_codex_security_semantic_map",
    {
      title: "Build a source semantic inventory",
      description:
        "Prepare a private persistent POI inventory for an authorized target and explicit scope using pinned Opengrep. Reuses the same source/scope/map/toolchain snapshot; edits create a new inventory. Reads current source, including selected untracked files. Returns inventoryId, snapshot, diagnostics, coverage limits, and freshness. Uses configured compiler overlays when available and reports the actual mapping mode. Points do not establish vulnerabilities or dataflow. Requires a separately installed pinned Opengrep on PATH. Source remains unchanged.",
      inputSchema: z.strictObject({
        targetPath,
        paths: z.array(z.string().min(1)).optional(),
        excludePaths: z.array(z.string().min(1)).optional(),
        maps: z.array(z.string().min(1)).optional(),
      }),
      annotations: { ...writingAnnotations, idempotentHint: false },
      _meta: meta,
    },
    ({ targetPath, ...selection }, extra) =>
      result(() => service.ensure(targetPath, selection, extra.signal)),
  );
  server.registerTool(
    "query_codex_security_semantic_map",
    {
      title: "Query a saved semantic inventory",
      description:
        "For code orchestration, retain structuredContent and emit metadata separately from one selected declaration or caller packet per outer reply; preserve full evidence fields and avoid printing whole batches or both MCP representations. Follow references/semantic-maps.md#deliver-selected-evidence. Filter POIs or compose them by enclosing function. Supply preparationId from managed context to query the shared background preparation: returns preparing immediately until ready, without starting another build. Continue other review work rather than polling. Omit both IDs to prepare or reuse current source within the worker's bound scope. Explicit inventoryId retains historical meaning and freshness. Composition groups carry stable leadIds. kind:resolutions returns source-bound API facts across Go, JS/TS, Python, Java and PHP. Preserve each oracle's forms: Go call/ref/write/lit/key/decl, JS/TS call/new/read/write/event, and the original Python/Java/PHP forms. Go call can include named type conversions. Rows retain possible catalogLabels and structural functionCandidates; role/facet filters apply to catalog labels, not detected operations. Full replies include captured lines and deduplicated resolutionSources; navigation omits code. Selected function compositions attach resolutionContexts. Full kind:resolutions queries with includeControls:true, a literal file path and exact function also return deduplicated resolutionFunctionContexts: declaration reference, returned resolutionLeadIds, recorded operation points and separate local controls, independent of catalog filters. Each function context also retains resolutionContexts for all captured same-declaration API facts independently of the selecting API/catalog filters, preserving constructor/resource-identity counterevidence even when it has no catalog labels. Co-location does not bind a constructor to a receiver or prove file side effects. Primary result and receipt lead selection remain unchanged. Selected full API review contexts and selected full compositions with includeControls:true also attach callSites when captured: exact invocation/construction expression, callee span, variadic argumentCapture and structural functionCandidates across all five families. callSiteAvailability distinguishes older inventories without capture. Spans retain original source bytes; empty capture is not formal arity and PHP constructor argument spans can include delimiters. These syntax facts do not resolve callees, bind arguments to parameters or infer callers/dataflow. Existing incident Go callContexts and Express routeContexts join captured related bodies without inferring other project graphs. API-only functions can have empty lists. These are structural review evidence, not exact-expression matches, effective checks or validation verdicts. Pagination selects leads before contexts; navigation and broad replies remain compact. JS/TS rows retain oracleShape, literalArgumentIndexes for call/new rows and dependencyReceiver typing provenance; these are line-level metadata, not safety or execution verdicts. Java rows retain shapes and unverified suppressionContexts; inventory-detail javaSuppressions can include error files. PHP literalIncludeOperand records syntax only. Check five-family resolutionAvailability and compiler coverage; older inventories explicitly lack newly added facts. Some oracle uses and diagnostics can be omitted. These facts do not establish execution or project calls. kind:calls returns Go oracle declaration references, with callSources in full replies and related callContexts on selected functions. These references can omit dynamic calls and do not prove execution. kind:routes returns mapped Express registrations and ordered callback references; path/function can select a handler declaration. Full replies include deduplicated callbackSources; navigation omits code. Selected full function compositions also carry routeContexts when captured. References do not prove enforcement or resolve global middleware, mounts or factories. Successful queries return queryReceipt metadata; retain its id with the existing review surface. Use view:navigation first with a kind and literal file path to return compact function anchors, lead IDs, facet summaries and counts without code. Copy an exact returned function and file path into a full query for selected evidence. Newly built inventories for Go, Python, Java, JS/TS and PHP also return that function's captured body as source, with byte columns, file hash and the same snapshot; inspect it before requesting the same source again. Navigation and broad queries omit bodies. Older inventories and functions without complete captured spans retain point snippets only. The body alone does not establish caller behavior or middleware enforcement. Do not guess export names. Point navigation retains labels and locations without code. view defaults to full, preserving full point records. Run map queries separately from large source-output commands to avoid combined-output truncation. Coverage counts and limitations accompany results; the details reference retrieves full diagnostic text and coverage lists. includeControls defaults to false, preserving the absence queries. Set it to true to retain sink/entrypoint groups even when checks are recorded, and return local guards/sanitizers separately as controls for any composition. These are unverified checks, not proof of protection. Co-location and absent recorded guards/sanitizers do not prove dataflow or missing controls. Tests are excluded by default. Exact selected full file/function queries with includeControls:true can also return functionContexts for captured helper declarations with no primary API leads. Compiler-selected method-declaration-candidate frames include available written receiverSource and remain partial without complete associations or runtime receiver identity. Follow incoming callerBindingContexts by exact returned references to inspect another declaration step. bindingDiagnosticContexts identify affected in-scope files and include exact messages for the selected file. A full query with a literal diagnostic path and includeControls:true can inspect that file without a function selector; inventory details retain all available in-scope diagnostic records. Worker filtering and empty local diagnostics do not clear project-wide gaps. Selected full function reviews also carry valueSites across all five families: exact assignment/initializer destinations and explicit returned value expressions. callSiteIds and bindingIds associate only an entire value expression with the same captured call span and file hash; dispatch and binding gaps remain unchanged. valueSiteAvailability distinguishes older inventories. Overlapping destination/value spans from matcher lowering retain explicit capture gaps and no direct result links. Caller packets retain their local valueSites. bindingValueContexts join local bindings to exact captured target references and their valueSites by complete declaration bounds and file hash, independently of display names. Excluded targets have no packet, and candidate dispatch remains unproven. Nested calls and larger expressions do not imply a direct result association, and property assignment syntax does not prove a storage write or runtime receiver identity. Offset defaults to 0 and limit to 50, without a maximum page size.",
      inputSchema: z.strictObject({
        targetPath,
        inventoryId: z.uuid().optional(),
        preparationId: z.uuid().optional(),
        view: z.enum(["full", "navigation"]).optional(),
        kind: z
          .enum([
            "points",
            "source-sink",
            "sink-sanitizer",
            "entrypoint-guard",
            "routes",
            "calls",
            "resolutions",
          ])
          .optional(),
        role: z.enum(roles).optional(),
        facet: z.string().optional(),
        api: z.string().optional(),
        path: z.string().optional(),
        function: z.string().optional(),
        includeTests: z.boolean().optional(),
        allSources: z.boolean().optional(),
        includeControls: z.boolean().optional(),
        offset: z.number().int().nonnegative().optional(),
        limit: z.number().int().positive().optional(),
      }),
      annotations: { ...writingAnnotations, idempotentHint: true },
      _meta: meta,
    },
    ({ targetPath, inventoryId, preparationId, ...query }, extra) =>
      result(async () => {
        if (preparationId) {
          const prepared = await service.preparation(targetPath, preparationId);
          if (prepared.status !== "ready")
            return semanticMapModelContext(prepared);
          inventoryId = prepared.inventoryId as string;
        }
        const id =
          inventoryId ??
          (await service.ensure(targetPath, {}, extra.signal)).inventoryId;
        return semanticMapQueryResponse(
          await service.query(targetPath, id, query, extra.signal),
          targetPath,
        );
      }),
  );
}
