import { METHODS } from "node:http";
import { posix } from "node:path";
import ts from "semantic-map-typescript";
import { type Anchor, javascriptAnchors } from "./anchors.js";
import { isTestSource, sha256 } from "./source.js";
import type {
  ExpressRoute,
  FunctionReference,
  Point,
  RouteCallback,
} from "./types.js";

const methods = new Set([
  ...METHODS.map((method) => method.toLowerCase()),
  "all",
]);
const root = "/__semantic_snapshot__";
type Parsed = ReturnType<typeof javascriptAnchors>;

/** Link mapped Express calls to direct declarations in the captured source only. */
export function expressRoutes(
  points: Point[],
  parsed: Map<string, Parsed>,
  sources: Map<string, Buffer>,
  captureFunction: (file: string, anchor: Anchor) => void,
  limitation: (message: string) => void,
): ExpressRoute[] {
  const registrations = points.filter(
    (point) =>
      point.map === "javascript-ext-express" &&
      point.labels.role === "entrypoint" &&
      /^express\.(?:Application|IRouter|IRoute)\./u.test(point.labels.api) &&
      methods.has(point.labels.api.split(".").at(-1)!),
  );
  if (!registrations.length) return [];
  const files = new Map(
    [...parsed].map(([file, value]) => [
      posix.join(root, file),
      value.source.text,
    ]),
  );
  const ast = new Map<string, ts.SourceFile>();
  const directories = new Set<string>();
  for (const file of files.keys()) {
    let directory = posix.dirname(file);
    while (directory !== "/") {
      directories.add(directory);
      directory = posix.dirname(directory);
    }
  }
  // No default libraries, tsconfig, filesystem reads, dependency loading or emit.
  const host: ts.CompilerHost = {
    getSourceFile(file, version) {
      const text = files.get(file);
      if (text === undefined) return undefined;
      let source = ast.get(file);
      if (!source) {
        source = ts.createSourceFile(file, text, version, true);
        ast.set(file, source);
      }
      return source;
    },
    getDefaultLibFileName: () => "",
    getCurrentDirectory: () => root,
    getCanonicalFileName: (file) => file,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: (file) => files.has(file),
    readFile: (file) => files.get(file),
    directoryExists: (directory) => directories.has(directory),
    getDirectories: () => [],
    realpath: (file) => file,
    writeFile() {},
  };
  const program = ts.createProgram(
    [...files.keys()],
    {
      allowJs: true,
      checkJs: true,
      noLib: true,
      noEmit: true,
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      allowSyntheticDefaultImports: true,
      moduleDetection: ts.ModuleDetectionKind.Force,
    },
    host,
  );
  const checker = program.getTypeChecker();
  const changed = new Set<ts.Symbol>();
  const calls = new Map<string, ts.CallExpression[]>();
  const location = (node: ts.Node) => {
    const source = node.getSourceFile(),
      text = source.text;
    const start = node.getStart(source),
      end = node.end;
    const from = source.getLineAndCharacterOfPosition(start),
      to = source.getLineAndCharacterOfPosition(end);
    return {
      file: posix.relative(root, source.fileName),
      startLine: from.line + 1,
      startColumn:
        Buffer.byteLength(
          text.slice(source.getPositionOfLineAndCharacter(from.line, 0), start),
        ) + 1,
      endLine: to.line + 1,
      endColumn:
        Buffer.byteLength(
          text.slice(source.getPositionOfLineAndCharacter(to.line, 0), end),
        ) + 1,
    };
  };
  const callKey = (
    file: string,
    line: number,
    column: number,
    method: string,
  ) => JSON.stringify([file, line, column, method]);
  function collect(node: ts.Node) {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    ) {
      const symbol = checker.getSymbolAtLocation(node.left);
      if (
        symbol &&
        !(
          symbol.declarations?.length === 1 &&
          (symbol.declarations[0] as ts.Node) === node.left
        )
      )
        changed.add(symbol);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      methods.has(node.expression.name.text)
    ) {
      const at = location(node),
        key = callKey(
          at.file,
          at.startLine,
          at.startColumn,
          node.expression.name.text,
        );
      calls.set(key, [...(calls.get(key) ?? []), node]);
    }
    ts.forEachChild(node, collect);
  }
  for (const source of program.getSourceFiles()) collect(source);
  const unwrap = (node: ts.Expression): ts.Expression =>
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
      ? unwrap(node.expression)
      : node;
  const constant = (node: ts.VariableDeclaration) =>
    ts.isVariableDeclarationList(node.parent) &&
    Boolean(node.parent.flags & ts.NodeFlags.Const);
  const relativeRequire = (node: ts.Expression) => {
    node = unwrap(node);
    return (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require" &&
      !checker.getSymbolAtLocation(node.expression)?.declarations?.length &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0]) &&
      node.arguments[0].text.startsWith(".")
    );
  };
  function requiredExport(node: ts.Expression, name: string) {
    node = unwrap(node);
    if (!relativeRequire(node) || !ts.isCallExpression(node)) return undefined;
    const specifier = node.arguments[0] as ts.StringLiteralLike;
    const resolved = ts.resolveModuleName(
      specifier.text,
      node.getSourceFile().fileName,
      program.getCompilerOptions(),
      host,
    ).resolvedModule;
    const source = resolved && program.getSourceFile(resolved.resolvedFileName);
    const symbol = source && checker.getSymbolAtLocation(source);
    return (
      symbol &&
      checker.getExportsOfModule(symbol).find((symbol) => symbol.name === name)
    );
  }
  function requiredProperty(node: ts.Expression, name: string) {
    if (!ts.isIdentifier(node)) return undefined;
    const declaration = checker.getSymbolAtLocation(node)?.declarations?.[0];
    return declaration &&
      ts.isVariableDeclaration(declaration) &&
      constant(declaration) &&
      declaration.initializer
      ? requiredExport(declaration.initializer, name)
      : undefined;
  }
  function stableObject(
    node: ts.Expression,
    seen = new Set<ts.Symbol>(),
  ): boolean {
    node = unwrap(node);
    if (ts.isObjectLiteralExpression(node))
      return !node.properties.some(ts.isSpreadAssignment);
    if (relativeRequire(node)) return true;
    if (!ts.isIdentifier(node)) return false;
    const symbol = checker.getSymbolAtLocation(node);
    if (!symbol || seen.has(symbol) || changed.has(symbol)) return false;
    seen.add(symbol);
    if (symbol.flags & ts.SymbolFlags.Alias)
      return Boolean(
        symbol.declarations?.some(
          (d) =>
            ts.isNamespaceImport(d) ||
            ts.isImportClause(d) ||
            (ts.isVariableDeclaration(d) &&
              constant(d) &&
              Boolean(d.initializer && relativeRequire(d.initializer))),
        ),
      );
    const declaration = symbol.valueDeclaration;
    return Boolean(
      declaration &&
      ts.isVariableDeclaration(declaration) &&
      constant(declaration) &&
      declaration.initializer &&
      stableObject(declaration.initializer, seen),
    );
  }
  function direct(
    node: ts.Expression,
    seen = new Set<ts.Symbol>(),
    suppliedSymbol?: ts.Symbol,
  ): ts.Node | undefined {
    node = unwrap(node);
    if (
      (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
      node.body
    )
      return node;
    let symbol: ts.Symbol | undefined = suppliedSymbol;
    if (!symbol && ts.isIdentifier(node))
      symbol = checker.getSymbolAtLocation(node);
    else if (
      !symbol &&
      ts.isPropertyAccessExpression(node) &&
      stableObject(node.expression)
    )
      symbol =
        requiredProperty(node.expression, node.name.text) ??
        checker.getSymbolAtLocation(node);
    else if (
      !symbol &&
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression) &&
      stableObject(node.expression)
    )
      symbol =
        requiredProperty(node.expression, node.argumentExpression.text) ??
        checker.getPropertyOfType(
          checker.getTypeAtLocation(node.expression),
          node.argumentExpression.text,
        );
    if (!symbol || seen.has(symbol) || changed.has(symbol)) return undefined;
    seen.add(symbol);
    if (symbol.flags & ts.SymbolFlags.Alias)
      symbol = checker.getAliasedSymbol(symbol);
    if (changed.has(symbol) || symbol.declarations?.length !== 1)
      return undefined;
    const declaration = symbol.declarations[0];
    if (
      (ts.isFunctionDeclaration(declaration) ||
        ts.isMethodDeclaration(declaration)) &&
      declaration.body
    )
      return declaration;
    if (
      ts.isVariableDeclaration(declaration) &&
      constant(declaration) &&
      declaration.initializer
    )
      return direct(declaration.initializer, seen);
    if (ts.isExportAssignment(declaration))
      return direct(declaration.expression, seen);
    if (ts.isPropertyAssignment(declaration))
      return direct(declaration.initializer, seen);
    if (ts.isShorthandPropertyAssignment(declaration)) {
      const value = checker.getShorthandAssignmentValueSymbol(declaration);
      return value ? direct(declaration.name, seen, value) : undefined;
    }
    if (
      ts.isPropertyAccessExpression(declaration) &&
      ts.isBinaryExpression(declaration.parent) &&
      declaration.parent.left === declaration
    )
      return direct(declaration.parent.right, seen);
    if (
      ts.isBindingElement(declaration) &&
      !declaration.initializer &&
      ts.isObjectBindingPattern(declaration.parent) &&
      ts.isVariableDeclaration(declaration.parent.parent)
    ) {
      const variable = declaration.parent.parent;
      if (
        constant(variable) &&
        variable.initializer &&
        relativeRequire(variable.initializer)
      ) {
        const name = declaration.propertyName ?? declaration.name;
        if (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) {
          const exported = requiredExport(variable.initializer, name.text);
          if (exported) return direct(node, seen, exported);
        }
      }
    }
    return undefined;
  }
  function reference(node: ts.Expression): FunctionReference | undefined {
    const declaration = direct(node);
    if (!declaration) return undefined;
    const source = declaration.getSourceFile(),
      file = posix.relative(root, source.fileName);
    const anchor = parsed
      .get(file)
      ?.anchors.find((anchor) => anchor.start === declaration.getStart(source));
    if (!anchor) return undefined;
    captureFunction(file, anchor);
    return {
      file,
      function: anchor.name,
      functionLine: anchor.line,
      functionColumn: anchor.column,
      test: isTestSource(file),
    };
  }
  const hashes = new Map<string, string>();
  const result = new Map<string, ExpressRoute>();
  for (const point of registrations) {
    const method = point.labels.api.split(".").at(-1)!;
    const call = calls
      .get(
        callKey(point.where.file, point.where.line, point.where.column, method),
      )
      ?.find((call) => {
        const at = location(call);
        return (
          at.endLine === point.where.endLine &&
          at.endColumn === point.where.endColumn
        );
      });
    if (!call) {
      limitation(
        `Mapped Express registration at ${point.where.file}:${point.where.line} has no matching syntax call; route context is incomplete.`,
      );
      continue;
    }
    const at = location(call),
      key = JSON.stringify([
        at.file,
        at.startLine,
        at.startColumn,
        at.endLine,
        at.endColumn,
      ]);
    const existing = result.get(key);
    if (existing) {
      existing.pointIds.push(point.id);
      if (!existing.apis.includes(point.labels.api))
        existing.apis.push(point.labels.api);
      continue;
    }
    const receiver = (call.expression as ts.PropertyAccessExpression)
      .expression;
    const chainedPath =
      ts.isCallExpression(receiver) &&
      ts.isPropertyAccessExpression(receiver.expression) &&
      receiver.expression.name.text === "route"
        ? receiver.arguments[0]
        : undefined;
    const routeObject =
      point.labels.api.startsWith("express.IRoute.") ||
      chainedPath !== undefined;
    const path = routeObject ? chainedPath : call.arguments[0];
    const callbacks: RouteCallback[] = [];
    function callback(
      node: ts.Expression,
      argumentIndex: number,
      arrayPath: number[],
    ) {
      const value = unwrap(node);
      if (ts.isArrayLiteralExpression(value)) {
        value.elements.forEach((element, index) =>
          callback(element, argumentIndex, [...arrayPath, index]),
        );
        return;
      }
      const target = reference(value);
      callbacks.push({
        argumentIndex,
        arrayPath,
        expression: node.getText(node.getSourceFile()),
        ...(target
          ? { reference: target }
          : {
              unresolved:
                "No direct captured callback declaration resolved in the captured source; factories, mutable/dynamic references and external modules require source review.",
            }),
      });
    }
    call.arguments.forEach((node, index) => {
      if (index >= (routeObject ? 0 : 1)) callback(node, index, []);
    });
    if (!callbacks.length) continue;
    let hash = hashes.get(at.file);
    if (!hash) {
      hash = sha256(sources.get(at.file)!);
      hashes.set(at.file, hash);
    }
    result.set(key, {
      pointIds: [point.id],
      apis: [point.labels.api],
      method: method.toUpperCase(),
      path: {
        expression: path?.getText(path.getSourceFile()) ?? null,
        literal: path && ts.isStringLiteralLike(path) ? path.text : null,
      },
      source: {
        ...at,
        fileSha256: hash,
        code: call.getText(call.getSourceFile()),
      },
      callbacks,
      test: point.where.test,
    });
  }
  return [...result.values()];
}
