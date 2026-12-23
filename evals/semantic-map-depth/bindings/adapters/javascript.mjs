import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const input = JSON.parse(fs.readFileSync(0, "utf8"));
const require = createRequire(import.meta.url),
  ts = require(input.typescript);
const root = path.resolve(input.root),
  texts = new Map(
    input.files.map((file) => [
      path.resolve(root, file),
      fs.readFileSync(path.resolve(root, file), "utf8"),
    ]),
  );
const options = {
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  types: [],
  strict: true,
  noEmit: true,
};
const host = ts.createCompilerHost(options);
const library = path.dirname(ts.getDefaultLibFilePath(options));
const permitted = (file) =>
  texts.has(path.resolve(file)) ||
  path.resolve(file).startsWith(library + path.sep);
const read = (file) =>
  texts.get(path.resolve(file)) ??
  (permitted(file) ? fs.readFileSync(file, "utf8") : undefined);
host.readFile = read;
host.fileExists = (file) => permitted(file) && fs.existsSync(file);
host.getSourceFile = (file, version) => {
  const text = read(file);
  return text === undefined
    ? undefined
    : ts.createSourceFile(file, text, version, true);
};
const program = ts.createProgram([...texts.keys()], options, host),
  checker = program.getTypeChecker();
const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length)
  throw new Error(
    ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCurrentDirectory: () => root,
      getCanonicalFileName: (f) => f,
      getNewLine: () => "\n",
    }),
  );
function span(node) {
  const source = node.getSourceFile(),
    text = source.text;
  return {
    file: path.relative(root, source.fileName).split(path.sep).join("/"),
    start: Buffer.byteLength(text.slice(0, node.getStart(source))),
    end: Buffer.byteLength(text.slice(0, node.end)),
  };
}
for (const source of program.getSourceFiles()) {
  if (!texts.has(path.resolve(source.fileName))) continue;
  function visit(node) {
    if (ts.isCallExpression(node)) {
      let symbol = checker.getSymbolAtLocation(
        ts.isPropertyAccessExpression(node.expression)
          ? node.expression.name
          : node.expression,
      );
      if (symbol?.flags & ts.SymbolFlags.Alias)
        symbol = checker.getAliasedSymbol(symbol);
      const declaration = symbol?.valueDeclaration;
      let target = null,
        gaps = [];
      if (
        declaration &&
        ts.isFunctionDeclaration(declaration) &&
        declaration.body &&
        texts.has(path.resolve(declaration.getSourceFile().fileName))
      ) {
        target = {
          name: declaration.name?.text ?? "",
          source: span(declaration),
          parameters: declaration.parameters.map((param) => ({
            name: param.name.getText(),
            kind: param.dotDotDotToken
              ? "variadic"
              : param.initializer
                ? "defaulted"
                : param.questionToken
                  ? "optional"
                  : ts.isIdentifier(param.name)
                    ? "positional"
                    : "destructured",
            source: span(param),
          })),
        };
      } else gaps.push("callee-is-not-a-direct-project-function-declaration");
      const arguments_ = node.arguments.map((arg) => ({
        kind: ts.isSpreadElement(arg) ? "spread" : "positional",
        source: span(arg),
      }));
      console.log(
        JSON.stringify({
          language: "javascript",
          backend: "typescript-symbol",
          dispatch: target ? "static-declaration" : "unresolved",
          receiver: target ? "none" : "unresolved",
          call: span(node),
          arguments: arguments_,
          target,
          gaps,
        }),
      );
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
