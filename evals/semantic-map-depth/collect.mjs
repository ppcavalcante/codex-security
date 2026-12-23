import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { startMcpClient } from "../../plugins/codex-security/mcp-app/tests/support/mcp-client.ts";
import { depthCases, fixtureFiles } from "./fixture.mjs";
import { sourceHash } from "./evaluate.mjs";

/** Local native retrieval probe. It does not launch a reviewer or execute targets. */
export async function collectDepthEvidence({
  pluginRoot,
  stateDirectory,
  targetPath,
  outputDirectory,
}) {
  const manifest = JSON.parse(
    await readFile(join(pluginRoot, ".mcp.json"), "utf8"),
  );
  const config = manifest.mcpServers["codex-security"];
  const client = await startMcpClient(
    {
      command: join(pluginRoot, config.command),
      args: config.args,
      cwd: pluginRoot,
      env: {
        ...process.env,
        ...config.env,
        CODEX_SECURITY_PLUGIN_ROOT: pluginRoot,
        CODEX_SECURITY_STATE_DIR: stateDirectory,
      },
    },
    "controlled semantic-depth retrieval",
  );
  async function call(name, args) {
    const start = performance.now();
    const response = await client.callTool(
      { name, arguments: args },
      undefined,
      { timeout: 300000 },
    );
    assert.notEqual(response.isError, true, JSON.stringify(response.content));
    return {
      reply: response.structuredContent,
      seconds: (performance.now() - start) / 1000,
    };
  }
  const records = [];
  let built;
  try {
    built = await call("build_codex_security_semantic_map", {
      targetPath,
      maps: ["go", "javascript", "python", "java", "php"],
    });
    assert.equal(built.reply.coverage.mode, "compiler-enriched");
    assert.deepEqual([...built.reply.coverage.compiler.languages].sort(), [
      "go",
      "java",
      "javascript",
      "php",
      "python",
    ]);
    const inventoryRoot = join(
      stateDirectory,
      "semantic-maps",
      built.reply.inventoryId,
    );
    const captured = {};
    for (const file of built.reply.coverage.languages.flatMap((language) =>
      depthCases
        .filter((row) => row.language === language.language)
        .map((row) => row.path),
    )) {
      if (captured[file] !== undefined) continue;
      captured[file] = await readFile(
        join(inventoryRoot, "source", file),
        "utf8",
      );
      assert.equal(captured[file], fixtureFiles[file]);
    }
    for (const path of Object.keys(captured)) {
      const base = {
        targetPath,
        inventoryId: built.reply.inventoryId,
        kind: "resolutions",
        path,
      };
      const nav = await call("query_codex_security_semantic_map", {
        ...base,
        view: "navigation",
      });
      assert.equal(
        nav.reply.nextOffset,
        null,
        "Collect every API fact in this controlled file.",
      );
      for (const testCase of depthCases.filter((row) => row.path === path)) {
        const sink = nav.reply.results.find(
          (row) =>
            row.catalogLabels.some(
              (label) => label.role === "sink" && label.facet === "file-write",
            ) &&
            row.functionCandidates.some(
              (ref) =>
                ref.file === path && ref.functionLine === testCase.startLine,
            ),
        );
        assert.ok(sink, `No source-bound file-write API for ${testCase.id}`);
        const ref = sink.functionCandidates.find(
          (ref) => ref.file === path && ref.functionLine === testCase.startLine,
        );
        const query = { ...base, function: ref.function, api: sink.api };
        const ordinary = await call("query_codex_security_semantic_map", query);
        const contextual = await call("query_codex_security_semantic_map", {
          ...query,
          includeControls: true,
        });
        assert.deepEqual(contextual.reply.results, ordinary.reply.results);
        assert.deepEqual(
          contextual.reply.resolutionSources,
          ordinary.reply.resolutionSources,
        );
        assert.equal(ordinary.reply.resolutionFunctionContexts, undefined);
        const context = contextual.reply.resolutionFunctionContexts.find(
          (row) =>
            row.reference.functionLine === ref.functionLine &&
            row.reference.functionColumn === ref.functionColumn,
        );
        assert.ok(context, testCase.id);
        assert.ok(
          context.points.some(
            (point) =>
              point.labels.role === "sink" && point.labels.api === sink.api,
          ),
        );
        const body = contextual.reply.resolutionSources.find(
          (row) =>
            row.file === path &&
            row.startLine === ref.functionLine &&
            row.startColumn === ref.functionColumn,
        );
        assert.ok(body, `No captured body for ${testCase.id}`);
        assert.equal(body.fileSha256, sourceHash(captured[path]));
        assert.equal(body.startLine, testCase.startLine);
        assert.ok(body.endLine <= testCase.endLine);
        const lines = captured[path].split("\n");
        const span = lines
          .slice(body.startLine - 1, body.endLine)
          .map((line, index, rows) =>
            Buffer.from(line)
              .subarray(
                index === 0 ? body.startColumn - 1 : 0,
                index === rows.length - 1 ? body.endColumn - 1 : undefined,
              )
              .toString("utf8"),
          )
          .join("\n");
        assert.equal(body.code, span);
        records.push({
          caseId: testCase.id,
          language: testCase.language,
          query,
          ordinary,
          contextual,
          delivered: {
            apiLeads: contextual.reply.results.length,
            recordedPoints: context.points.length,
            recordedControls: context.controls.length,
            capturedBodyBytes: Buffer.byteLength(body.code),
            ordinaryReplyBytes: Buffer.byteLength(
              JSON.stringify(ordinary.reply),
            ),
            contextualReplyBytes: Buffer.byteLength(
              JSON.stringify(contextual.reply),
            ),
          },
        });
      }
    }
    await mkdir(outputDirectory, { recursive: true });
    await writeFile(
      join(outputDirectory, "captured-sources.json"),
      JSON.stringify(captured, null, 2) + "\n",
    );
    await writeFile(
      join(outputDirectory, "retrieval-records.json"),
      JSON.stringify(records, null, 2) + "\n",
    );
    await writeFile(
      join(outputDirectory, "build-reply.json"),
      JSON.stringify(built, null, 2) + "\n",
    );
  } finally {
    await client.close();
  }
  for (const [file, text] of Object.entries(fixtureFiles))
    assert.equal(await readFile(join(targetPath, file), "utf8"), text);
  const report = {
    status: "passed",
    inventoryId: built.reply.inventoryId,
    snapshot: built.reply.snapshot,
    buildSeconds: built.seconds,
    buildReused: built.reply.reused === true,
    pluginVersion: JSON.parse(
      await readFile(join(pluginRoot, ".codex-plugin/plugin.json"), "utf8"),
    ).version,
    artifact: built.reply.artifact,
    cases: records.length,
    assumptionsSha256: sourceHash(fixtureFiles["TASK.md"]),
    languages: Object.fromEntries(
      [...new Set(depthCases.map((row) => row.language))].map((language) => [
        language,
        {
          cases: records.filter((row) => row.language === language).length,
          recordedControls: records
            .filter((row) => row.language === language)
            .reduce((sum, row) => sum + row.delivered.recordedControls, 0),
        },
      ]),
    ),
    coverage: built.reply.coverage,
    measurement:
      "Same installed plugin with ordinary versus contextual queries; not a regular-plugin comparison or model evaluation",
    targetCodeExecuted: false,
    auditModelCalls: 0,
    auditTokenUsage: null,
    limitations: [
      "Delivered source and recorded controls do not establish that a reviewer read them or reached a correct conclusion.",
      "Unmapped language checks must be assessed from captured source, including equality, ordering and unknown policy callbacks.",
      "Queries run ordinary then contextual in fixed order after a build; round-trip timings and bytes are diagnostics, not controlled model cost or speedup measurements.",
    ],
  };
  assert.equal(report.cases, depthCases.length);
  await writeFile(
    join(outputDirectory, "retrieval-proof.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  return report;
}
