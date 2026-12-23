import { isTestSource, sha256 } from "./source.js";
import { syntaxSourceCapture } from "./syntax-source.js";
import type { EngineMatch } from "./normalize.js";
import type { StaticBinding } from "./bindings.js";
import type {
  CallSite,
  CapturedSource,
  FunctionSource,
  ValueSite,
} from "./types.js";

const languages = {
  go: ["go"],
  javascript: ["javascript", "typescript"],
  python: ["python"],
  java: ["java"],
  php: ["php"],
};
const rules = Object.entries(languages).flatMap(([language, names]) =>
  (["assignment", "return"] as const).map((kind) => ({
    id: `codex-security-value-syntax-${language}-${kind}`,
    language,
    kind,
    languages: names,
    severity: "INFO",
    message:
      "Captured assignment or return syntax, without propagated value inference",
    pattern:
      kind === "assignment"
        ? "$DEST = $VALUE"
        : `return $VALUE${["java", "php"].includes(language) ? ";" : ""}`,
  })),
);
export function valueSyntaxRules(selectedLanguages: string[]) {
  return rules
    .filter((rule) => selectedLanguages.includes(rule.language))
    .map(({ language: _, kind: __, ...rule }) => rule);
}
const ruleFor = (id: string) =>
  rules.find((rule) => id === rule.id || id.endsWith("." + rule.id));
export const isValueSyntaxMatch = (match: EngineMatch) =>
  ruleFor(match.check_id) !== undefined;

export const valueSiteLimitations = [
  "Value sites retain assignment destinations and returned expressions as syntax. A property assignment can invoke a setter or magic method; it does not prove a storage write, runtime receiver identity, value propagation or an effective control.",
  "callSiteIds and bindingIds join only when the entire captured value expression equals the exact call span and full-file hash. Callee dispatch and binding gaps remain unchanged. Nested calls, larger expressions and matching spellings do not establish a direct result association.",
  "Function candidates are the innermost complete captured declarations containing the statement. Incomplete function capture can omit a nested scope; candidates do not prove execution, path order, reaching definitions, alias identity or caller-to-return flow.",
  "Capture targets plain assignments/initializers and explicit value returns. Matcher lowering can also retain compound syntax with unavailable value evidence: overlapping destination/value spans keep an explicit gap and no direct result links. Other compound updates, implicit/named returns, unsupported syntax and parser gaps can be absent. Empty or unavailable lists do not establish absence of mutations or returns. Inspect full source and compiler diagnostics.",
];

const sameSpan = (a: CapturedSource, b: CapturedSource) =>
  a.file === b.file &&
  a.fileSha256 === b.fileSha256 &&
  a.startLine === b.startLine &&
  a.startColumn === b.startColumn &&
  a.endLine === b.endLine &&
  a.endColumn === b.endColumn;
const contains = (a: CapturedSource, b: CapturedSource) =>
  a.file === b.file &&
  a.fileSha256 === b.fileSha256 &&
  (a.startLine < b.startLine ||
    (a.startLine === b.startLine && a.startColumn <= b.startColumn)) &&
  (a.endLine > b.endLine ||
    (a.endLine === b.endLine && a.endColumn >= b.endColumn));

export function resolveValueSites(
  matches: EngineMatch[],
  inputRoot: string,
  sources: Map<string, Buffer>,
  bodies: FunctionSource[],
  callSites: Pick<CallSite, "id" | "source">[] = [],
  bindings: Pick<StaticBinding, "id" | "call">[] = [],
): ValueSite[] {
  const captureSource = syntaxSourceCapture(
    inputRoot,
    sources,
    "Value syntax",
    "value",
  );
  const sites = new Map<string, ValueSite>();
  for (const match of matches) {
    const rule = ruleFor(match.check_id);
    if (!rule) throw new Error(`Unknown value-syntax rule: ${match.check_id}`);
    const { source, capture, within } = captureSource(match);
    const meta = match.extra.metavars ?? {};
    const selected = (name: string) => {
      const span = capture(meta[name]?.start, meta[name]?.end);
      return span?.code && within(span) ? span : null;
    };
    let value = selected("$VALUE");
    const destination = rule.kind === "assignment" ? selected("$DEST") : null;
    const gaps: string[] = [];
    // The pinned JS matcher can lower x += call() with the whole assignment
    // as $VALUE. That is not a captured right-hand value expression.
    if (
      value &&
      destination &&
      (value.startLine < destination.endLine ||
        (value.startLine === destination.endLine &&
          value.startColumn < destination.endColumn)) &&
      (destination.startLine < value.endLine ||
        (destination.startLine === value.endLine &&
          destination.startColumn < value.endColumn))
    ) {
      gaps.push("assignment-destination-and-value-spans-overlap");
      value = null;
    }
    if (!value) gaps.push("value-source-unavailable");
    if (rule.kind === "assignment" && !destination)
      gaps.push("destination-source-unavailable");
    const expression = value
      ? { file: source.file, fileSha256: source.fileSha256, ...value }
      : null;
    const enclosing = bodies.filter((body) => contains(body, source));
    const nearest = enclosing.filter(
      (body) =>
        !enclosing.some(
          (inner) => !sameSpan(body, inner) && contains(body, inner),
        ),
    );
    const id = sha256(
      JSON.stringify([rule.language, rule.kind, source, value, destination]),
    );
    sites.set(id, {
      id,
      language: rule.language,
      kind: rule.kind,
      source,
      value,
      destination,
      gaps,
      callSiteIds: expression
        ? callSites
            .filter((site) => sameSpan(expression, site.source))
            .map((site) => site.id)
        : [],
      bindingIds: expression
        ? bindings
            .filter((binding) => sameSpan(expression, binding.call))
            .map((binding) => binding.id)
        : [],
      functionCandidates: nearest.map((body) => ({
        file: body.file,
        function: body.function,
        functionLine: body.startLine,
        functionColumn: body.startColumn,
        test: isTestSource(body.file),
      })),
    });
  }
  return [...sites.values()];
}
