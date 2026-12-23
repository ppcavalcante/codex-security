import ts from "semantic-map-typescript";

export interface Anchor {
  name: string;
  line: number;
  column: number;
  scope: string;
  start: number;
  end: number;
}

// Parse syntax only. Do not load tsconfig, imports, plugins, or repository code.
export function javascriptAnchors(file: string, text: string) {
  const kind = /\.tsx$/u.test(file)
    ? ts.ScriptKind.TSX
    : /\.jsx$/u.test(file)
      ? ts.ScriptKind.JSX
      : /\.(?:ts|mts|cts)$/u.test(file)
        ? ts.ScriptKind.TS
        : ts.ScriptKind.JS;
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.ESNext,
    true,
    kind,
  );
  const anchors: Anchor[] = [];
  function name(node: ts.Node): string {
    const named = node as ts.NamedDeclaration;
    if (named.name) return named.name.getText(source);
    let current = node;
    while (
      current.parent &&
      (ts.isParenthesizedExpression(current.parent) ||
        ts.isAsExpression(current.parent) ||
        ts.isSatisfiesExpression(current.parent) ||
        ts.isNonNullExpression(current.parent))
    )
      current = current.parent;
    const parent = current.parent;
    if (
      parent &&
      (ts.isVariableDeclaration(parent) ||
        ts.isPropertyAssignment(parent) ||
        ts.isPropertyDeclaration(parent))
    )
      return parent.name.getText(source);
    if (
      parent &&
      ts.isBinaryExpression(parent) &&
      parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
    )
      return parent.left.getText(source);
    if (parent && ts.isExportAssignment(parent)) return "default";
    return `<anonymous>:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
  }
  function visit(node: ts.Node) {
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node) ||
        ts.isMethodDeclaration(node) ||
        ts.isGetAccessor(node) ||
        ts.isSetAccessor(node) ||
        ts.isConstructorDeclaration(node)) &&
      node.body
    ) {
      const start = node.getStart(source),
        position = source.getLineAndCharacterOfPosition(start);
      const lineStart = source.getPositionOfLineAndCharacter(position.line, 0);
      let shown = ts.isConstructorDeclaration(node)
        ? "constructor"
        : name(node);
      if (node.parent && ts.isClassLike(node.parent))
        shown = `${name(node.parent)}.${shown}`;
      anchors.push({
        name: shown,
        line: position.line + 1,
        column: Buffer.byteLength(text.slice(lineStart, start)) + 1,
        start,
        end: node.end,
        scope: ts.isArrowFunction(node) ? "arrow" : "function",
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return {
    source,
    anchors,
    diagnostics:
      (
        source as ts.SourceFile & {
          parseDiagnostics?: readonly ts.Diagnostic[];
        }
      ).parseDiagnostics ?? [],
  };
}

export function javascriptAnchor(
  parsed: ReturnType<typeof javascriptAnchors>,
  text: string,
  line: number,
  column: number,
) {
  // Opengrep columns count UTF-8 bytes, while TypeScript spans use UTF-16 offsets.
  const lineStart = parsed.source.getPositionOfLineAndCharacter(line - 1, 0);
  const prefix = Buffer.from(text.slice(lineStart).split("\n", 1)[0])
    .subarray(0, column - 1)
    .toString();
  const position = lineStart + prefix.length;
  return (
    parsed.anchors
      .filter((a) => a.start <= position && position < a.end)
      .sort((a, b) => b.start - a.start || a.end - b.end)[0] ?? {
      name: "<module>",
      line: 1,
      column: 1,
      scope: "module",
    }
  );
}
