import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { startMcpClient } from "../../plugins/codex-security/mcp-app/tests/support/mcp-client.ts";
import {
  discoveryCases,
  discoveryFamilies,
  discoveryFiles,
} from "./discovery-fixture.mjs";
import { sourceHash } from "./evaluate.mjs";

/** Host functional qualification, not a reviewer result or inferred project graph. */
export async function collectDiscoveryEvidence({
  pluginRoot,
  stateDirectory,
  targetPath,
  outputDirectory,
}) {
  const config = JSON.parse(
    await readFile(join(pluginRoot, ".mcp.json"), "utf8"),
  ).mcpServers["codex-security"];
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
    "multi-file discovery qualification",
  );
  async function call(name, args) {
    const start = performance.now(),
      response = await client.callTool({ name, arguments: args }, undefined, {
        timeout: 300000,
      });
    assert.notEqual(response.isError, true, JSON.stringify(response.content));
    return {
      reply: response.structuredContent,
      seconds: (performance.now() - start) / 1000,
    };
  }
  await mkdir(outputDirectory, { recursive: true });
  const rows = [],
    captured = {};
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
    const inventory = JSON.parse(
      await readFile(
        join(
          stateDirectory,
          "semantic-maps",
          built.reply.inventoryId,
          "inventory.json",
        ),
        "utf8",
      ),
    );
    for (const file of inventory.files) {
      const source = await readFile(
        join(
          stateDirectory,
          "semantic-maps",
          built.reply.inventoryId,
          "source",
          file.path,
        ),
        "utf8",
      );
      assert.equal(source, discoveryFiles[file.path]);
      assert.equal(sourceHash(source), file.sha256);
      captured[file.path] = source;
    }
    for (const family of discoveryFamilies) {
      const base = {
        targetPath,
        inventoryId: built.reply.inventoryId,
        kind: "resolutions",
        path: family.language,
        view: "navigation",
      };
      let offset = 0;
      const resolutions = [],
        pages = [];
      do {
        const page = await call("query_codex_security_semantic_map", {
          ...base,
          offset,
        });
        resolutions.push(...page.reply.results);
        pages.push(page);
        offset = page.reply.nextOffset;
      } while (offset !== null);
      assert.ok(
        resolutions.length,
        `${family.language}: no compiler API facts`,
      );
      const resource = discoveryCases
        .find(
          (row) =>
            row.language === family.language && row.kind === "wrong-value",
        )
        .requiredEvidence.find((site) => site.key === "file-resource");
      const candidates = resolutions.filter(
        (row) => row.file === resource.path && row.line === resource.startLine,
      );
      const selected = [];
      for (const row of candidates)
        for (const ref of row.functionCandidates) {
          if (
            selected.some(
              (entry) =>
                entry.reference.functionLine === ref.functionLine &&
                entry.reference.functionColumn === ref.functionColumn &&
                entry.api === row.api,
            )
          )
            continue;
          const query = {
            targetPath,
            inventoryId: built.reply.inventoryId,
            kind: "resolutions",
            path: ref.file,
            function: ref.function,
            api: row.api,
            includeControls: true,
          };
          const full = await call("query_codex_security_semantic_map", query);
          const source = full.reply.resolutionSources.find(
            (source) =>
              source.file === ref.file &&
              source.startLine === ref.functionLine &&
              source.startColumn === ref.functionColumn,
          );
          assert.ok(
            source,
            `${family.language}: missing captured resource declaration`,
          );
          assert.equal(source.fileSha256, sourceHash(captured[source.file]));
          const lines = captured[source.file].split("\n");
          const code = lines
            .slice(source.startLine - 1, source.endLine)
            .map((line, index, span) =>
              Buffer.from(line)
                .subarray(
                  index === 0 ? source.startColumn - 1 : 0,
                  index === span.length - 1 ? source.endColumn - 1 : undefined,
                )
                .toString("utf8"),
            )
            .join("\n");
          assert.equal(source.code, code);
          selected.push({ reference: ref, api: row.api, query, full });
        }
      const memoryCase = discoveryCases.find(
        (row) => row.language === family.language && row.kind === "memory-only",
      );
      const memorySites = memoryCase.requiredEvidence.filter((site) =>
        site.key.startsWith("memory-"),
      );
      const memoryRows = resolutions.filter((row) =>
        memorySites.some(
          (site) =>
            site.path === row.file &&
            row.line >= site.startLine &&
            row.line <= site.endLine,
        ),
      );
      const calls =
        family.language === "go"
          ? await call("query_codex_security_semantic_map", {
              targetPath,
              inventoryId: built.reply.inventoryId,
              kind: "calls",
              path: "go",
            })
          : null;
      if (calls) assert.ok(calls.reply.total > 0);
      rows.push({
        language: family.language,
        apiRows: resolutions.length,
        resourceRows: candidates.map((row) => ({
          api: row.api,
          form: row.form,
          catalogLabels: row.catalogLabels,
        })),
        resourceCapturedBodies: selected.length,
        memoryRows: memoryRows.map((row) => ({
          api: row.api,
          form: row.form,
          catalogLabels: row.catalogLabels,
        })),
        resourcePointLabels: inventory.points
          .filter(
            (point) =>
              point.where.file === resource.path &&
              point.where.line === resource.startLine,
          )
          .map((point) => point.labels),
        existingProjectCallReferences: calls?.reply.total ?? null,
        relationshipKinds: built.reply.coverage.languages.find(
          (row) => row.language === family.language,
        )?.relationshipKinds,
        navigationPages: pages,
        selectedEvidence: selected,
        calls,
      });
    }
    await writeFile(
      join(outputDirectory, "captured-sources.json"),
      JSON.stringify(captured, null, 2) + "\n",
    );
    await writeFile(
      join(outputDirectory, "native-evidence.json"),
      JSON.stringify(rows, null, 2) + "\n",
    );
    await writeFile(
      join(outputDirectory, "build-reply.json"),
      JSON.stringify(built, null, 2) + "\n",
    );
  } finally {
    await client.close();
  }
  for (const [file, text] of Object.entries(discoveryFiles))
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
    coverage: built.reply.coverage,
    registeredOperations: discoveryCases.length,
    sourceFiles: Object.keys(captured).length,
    taskSha256: sourceHash(discoveryFiles["TASK.md"]),
    families: rows.map(
      ({ navigationPages, selectedEvidence, calls, ...summary }) => summary,
    ),
    measurement:
      "Installed compiler/API/source evidence for a multi-file discovery corpus; no model conclusions or inferred control/relationship semantics",
    targetCodeExecuted: false,
    modelRuns: 0,
    limitations: [
      "Catalog labels do not establish receiver resource identity, value flow, control enforcement or registry reachability.",
      "Only Go's existing static project references are queried. Other families need ordinary source review across caller/helper files; no graph is invented.",
      "Missing native rows or declaration bodies remain coverage gaps. In-memory APIs can have broad catalog roles and still require source review.",
    ],
  };
  await writeFile(
    join(outputDirectory, "native-proof.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  return report;
}
