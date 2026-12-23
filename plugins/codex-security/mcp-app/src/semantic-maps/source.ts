import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  directoryPaths,
  withInventoryEnvironment,
} from "../helpers/inventory-git.js";
import { linkedParent } from "../helpers/inventory-paths.js";
import { isWithin } from "../trusted-executable.js";
import { resolveScanTarget } from "../workbench/setup-inspection.js";
import { canonicalScanRoot } from "../workbench/state-path.js";
import type { MapBundle, Selection } from "./types.js";

export const languageByExtension: Record<string, string> = {
  go: "go",
  py: "python",
  java: "java",
  php: "php",
  phtml: "php",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "javascript",
  ts: "javascript",
  mts: "javascript",
  cts: "javascript",
  tsx: "javascript",
};
export const sha256 = (bytes: string | Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
export const slash = (path: string) => path.split(sep).join("/");
export const isTestSource = (file: string) =>
  /(?:^|\/)(?:tests?|testdata|__tests__)(?:\/|$)|(?:_test\.go|(?:^|\/)test_[^/]*\.py|[^/]*_test\.py|\.(?:test|spec)\.[^/]+)$/u.test(
    file,
  );

export function semanticTarget(
  targetPath: string,
  pluginRoot: string,
  stateRoot: string,
  environment: NodeJS.ProcessEnv = process.env,
) {
  const target = resolveScanTarget(targetPath);
  const privateRoots = [
    stateRoot,
    pluginRoot,
    process.env.CODEX_HOME || join(homedir(), ".codex"),
    ...(environment.CODEX_HOME ? [environment.CODEX_HOME] : []),
  ];
  for (const root of privateRoots) {
    const canonical = canonicalScanRoot(root, true);
    if (isWithin(target, canonical) || isWithin(canonical, target))
      throw new Error(
        "Semantic-map target must be separate from plugin, credential, and private state directories.",
      );
  }
  return target;
}
export function normalizeScopePaths(
  root: string,
  values: string[] | undefined,
) {
  return values?.map((value) => {
    if (isAbsolute(value))
      throw new Error("Semantic-map scope paths must be target-relative.");
    const path = resolve(root, value);
    if (!isWithin(root, path))
      throw new Error("Semantic-map scope must stay inside its target.");
    return slash(relative(root, path));
  });
}
const under = (file: string, prefix: string) =>
  !prefix || file === prefix || file.startsWith(prefix + "/");

export async function captureSource(
  root: string,
  selection: Selection,
  bundle: MapBundle,
  signal?: AbortSignal,
  options: {
    allowMissingPaths?: boolean;
    environment?: NodeJS.ProcessEnv;
    goCompilerInputs?: boolean;
    pythonCompilerInputs?: boolean;
  } = {},
) {
  const paths = normalizeScopePaths(root, selection.paths),
    excludes = normalizeScopePaths(root, selection.excludePaths);
  for (const path of paths ?? []) {
    try {
      await lstat(join(root, path));
    } catch (error) {
      if (
        !options.allowMissingPaths ||
        !["ENOENT", "ENOTDIR"].includes(
          (error as NodeJS.ErrnoException).code ?? "",
        )
      )
        throw error;
    }
  }
  const selectedMaps = selection.maps
    ? bundle.maps.filter((map) => selection.maps!.includes(map.id))
    : bundle.maps;
  for (const id of selection.maps ?? [])
    if (!bundle.maps.some((map) => map.id === id))
      throw new Error(`Unknown semantic map: ${id}`);
  const languages = new Set(selectedMaps.map((map) => map.language));
  const contents = new Map<string, Buffer>();
  const compilerInputs: { path: string; sha256: string }[] = [];
  const files: { path: string; sha256: string }[] = [];
  const unsupportedFiles: string[] = [],
    skippedLinks: string[] = [];
  const included = (path: string) =>
    (!paths || paths.some((p) => under(path, p))) &&
    !excludes?.some((p) => under(path, p));
  const possibleDirectory = (path: string) =>
    (!paths || paths.some((p) => under(path, p) || under(p, path))) &&
    !excludes?.some((p) => under(path, p));
  async function walk(directory: string): Promise<string[]> {
    const result: string[] = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      signal?.throwIfAborted();
      if (entry.name === ".git" || entry.name === ".svn") continue;
      const path = join(directory, entry.name),
        local = slash(relative(root, path));
      if (entry.isSymbolicLink()) {
        if (possibleDirectory(local)) skippedLinks.push(local);
      } else if (entry.isDirectory()) {
        if (possibleDirectory(local)) result.push(...(await walk(path)));
      } else if (entry.isFile() && included(local)) result.push(path);
    }
    return result;
  }
  const listed = await withInventoryEnvironment(
    options.environment ?? process.env,
    () =>
      directoryPaths(
        root,
        (path) => !possibleDirectory(slash(relative(root, path))),
      ),
  );
  const candidates = listed ?? (await walk(root));
  for (const absolute of [...new Set(candidates)].sort()) {
    signal?.throwIfAborted();
    const local = slash(relative(root, absolute));
    if (!included(local)) continue;
    const metadata = await lstat(absolute);
    if (
      metadata.isSymbolicLink() ||
      linkedParent(root, absolute) ||
      !isWithin(root, await realpath(absolute))
    ) {
      skippedLinks.push(local);
      continue;
    }
    if (!metadata.isFile()) continue;
    const language = languageByExtension[local.split(".").at(-1)!];
    if (
      (options.goCompilerInputs &&
        languages.has("go") &&
        /(?:^|\/)go\.(?:mod|sum)$/u.test(local)) ||
      (options.pythonCompilerInputs &&
        languages.has("python") &&
        local.endsWith(".pyi"))
    ) {
      const bytes = await readFile(absolute);
      contents.set(local, bytes);
      compilerInputs.push({ path: local, sha256: sha256(bytes) });
      continue;
    }
    if (!language || !languages.has(language)) {
      unsupportedFiles.push(local);
      continue;
    }
    const bytes = await readFile(absolute);
    contents.set(local, bytes);
    files.push({ path: local, sha256: sha256(bytes) });
  }
  const maps = selectedMaps.filter((map) =>
    files.some(
      (file) =>
        languageByExtension[file.path.split(".").at(-1)!] === map.language,
    ),
  );
  const snapshot = sha256(
    JSON.stringify({
      files,
      ...(options.goCompilerInputs || options.pythonCompilerInputs
        ? { compilerInputs }
        : {}),
      unsupportedFiles: unsupportedFiles.sort(),
      skippedLinks: skippedLinks.sort(),
    }),
  );
  return {
    files,
    contents,
    maps,
    snapshot,
    unsupportedFiles,
    skippedLinks,
    ...(options.goCompilerInputs || options.pythonCompilerInputs
      ? { compilerInputs }
      : {}),
  };
}
