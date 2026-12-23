import { languageByExtension } from "./source.js";
import type { Inventory } from "./types.js";

/** Describe the captured context, without treating compiler availability as success. */
export function reviewCaptureContext(inventory: Inventory, file: string) {
  const language = languageByExtension[file.split(".").at(-1) ?? ""];
  const captured = inventory.files?.find((source) => source.path === file);
  if (!captured || !language) return undefined;
  const compiler = inventory.coverage.compiler;
  const backends: Record<string, { checkedFiles?: string[] } | undefined> = {
    go: compiler?.go,
    javascript: compiler?.javascript,
    python: compiler?.python,
    java: compiler?.java,
    php: compiler?.php,
  };
  const checked = backends[language]?.checkedFiles;
  const bindingFactsAvailable =
    inventory.callBindings !== undefined &&
    (compiler?.bindingLanguages?.includes(language) ?? false);
  const bindings = inventory.callBindings?.filter(
    (row) => row.call.file === file,
  );
  const diagnostics = inventory.bindingDiagnosticContexts?.filter(
    (context) => context.language === language,
  );
  const inputCapture = inventory.compilerInputLanguages?.includes(language);
  return {
    file,
    fileSha256: captured.sha256,
    language,
    capturedSourceFileCount: inventory.files.filter(
      (source) =>
        languageByExtension[source.path.split(".").at(-1) ?? ""] === language,
    ).length,
    capturedFunctionCount:
      inventory.functionSources?.filter((source) => source.file === file)
        .length ?? null,
    compilerInputCapture: inputCapture ?? null,
    capturedCompilerInputCount:
      inputCapture && inventory.compilerInputs !== undefined
        ? inventory.compilerInputs.filter((input) =>
            language === "go"
              ? /(?:^|\/)go\.(?:mod|sum)$/u.test(input.path)
              : language === "python" && input.path.endsWith(".pyi"),
          ).length
        : null,
    fileListedByCompiler: checked?.includes(file) ?? null,
    bindingFactsAvailable,
    fileBindings: bindingFactsAvailable
      ? {
          total: bindings!.length,
          bound: bindings!.filter((row) => row.status === "bound").length,
          partial: bindings!.filter((row) => row.status === "partial").length,
          unresolved: bindings!.filter((row) => row.status === "unresolved")
            .length,
        }
      : null,
    diagnostics: diagnostics?.length
      ? {
          projectDiagnosticCount: diagnostics.reduce(
            (count, context) => count + context.projectDiagnosticCount,
            0,
          ),
          fileDiagnosticCount: diagnostics.reduce(
            (count, context) =>
              count + context.records.filter((row) => row.file === file).length,
            0,
          ),
        }
      : null,
    limitations: [
      "Build paths and excludes bound captured source. Query file/function filters focus that existing snapshot; they do not rebuild or expand compiler context.",
      "A listed file, available backend or empty diagnostic list does not establish complete resolution. Zero binding frames does not prove absence of calls. Counts describe the file, independently of the selected function and test filters.",
      "Excluded module metadata and supporting declarations remain excluded. Reuse an inventory with sufficient project/module context only within authorized scope; inspect source and the available diagnostic text when context is incomplete.",
    ],
  };
}
