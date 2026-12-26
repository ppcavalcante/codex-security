import { isTestSource, sha256 } from "./source.js";
import type { EngineMatch } from "./normalize.js";
import { syntaxSourceCapture } from "./syntax-source.js";
import type { CallSite, FunctionSource } from "./types.js";

const languages = {
  go: ["go"],
  javascript: ["javascript", "typescript"],
  python: ["python"],
  java: ["java"],
  php: ["php"],
};
const rules = Object.entries(languages).flatMap(([language, names]) =>
  (["invocation", "construction"] as const)
    .filter(
      (form) =>
        form === "invocation" ||
        ["javascript", "java", "php"].includes(language),
    )
    .map((form) => ({
      id: `codex-security-call-syntax-${language}-${form}`,
      language,
      form,
      languages: names,
      severity: "INFO",
      message: "Captured call syntax, without callee or parameter resolution",
      pattern:
        form === "invocation" ? "$CALL($...ARGS)" : "new $CALL($...ARGS)",
    })),
);

export function callSyntaxRules(selectedLanguages: string[]) {
  return rules
    .filter((rule) => selectedLanguages.includes(rule.language))
    .map(({ language: _, form: __, ...rule }) => rule);
}

const ruleFor = (id: string) =>
  rules.find((rule) => id === rule.id || id.endsWith("." + rule.id));
export const isCallSyntaxMatch = (match: EngineMatch) =>
  ruleFor(match.check_id) !== undefined;

export const callSiteLimitations = [
  "Call sites are syntax captures, not resolved project calls. They do not bind arguments to parameters, identify a receiver's runtime object, prove execution, dataflow or an enforced check. Go declaration references and API identities remain separate evidence; a shared line is not an exact-expression join.",
  "Argument capture retains the engine-reported variadic source span, including named/spread syntax and any reported delimiters. Empty means the engine captured no argument text, not a resolved formal arity. Missing spans remain unavailable. Read the full expression; do not split captures on commas or infer parameter order.",
  "Go invocation syntax can include type conversions, and Python class construction has invocation syntax. Function candidates are structural containment and can include outer declarations. Unsupported syntax or parser errors can omit sites; missing sites do not prove absence of calls or writes.",
  "The pinned stock PHP parser can lower grouped property invocations to call_user_func or method expressions. Engine callee/argument captures and named API points can therefore misidentify that syntax. Inspect the complete written expression and separate compiler evidence; these captures do not establish the called API.",
];

export function resolveCallSites(
  matches: EngineMatch[],
  inputRoot: string,
  sources: Map<string, Buffer>,
  bodies: FunctionSource[],
): CallSite[] {
  const sites = new Map<string, CallSite>();
  const bodiesByFile = new Map<string, FunctionSource[]>();
  const captureSource = syntaxSourceCapture(
    inputRoot,
    sources,
    "Call syntax",
    "call",
  );
  for (const match of matches) {
    const rule = ruleFor(match.check_id);
    if (!rule) throw new Error(`Unknown call-syntax rule: ${match.check_id}`);
    const { source, capture, within } = captureSource(match);
    const expression = source;
    const file = source.file;
    let localBodies = bodiesByFile.get(file);
    if (!localBodies) {
      localBodies = bodies.filter((body) => body.file === file);
      bodiesByFile.set(file, localBodies);
    }
    const metavars = match.extra.metavars ?? {};
    const callee = capture(metavars.$CALL?.start, metavars.$CALL?.end);
    const argument = metavars["$...ARGS"];
    const args = capture(argument?.start, argument?.end);
    const id = sha256(JSON.stringify([rule.language, rule.form, source]));
    sites.set(id, {
      id,
      language: rule.language,
      form: rule.form,
      source,
      callee: callee?.code && within(callee) ? callee : null,
      argumentCapture:
        args && within(args)
          ? args.code
            ? { state: "captured", span: args }
            : { state: "empty" }
          : { state: "unavailable" },
      functionCandidates: localBodies
        .filter(
          (body) =>
            (body.startLine < expression.startLine ||
              (body.startLine === expression.startLine &&
                body.startColumn <= expression.startColumn)) &&
            (body.endLine > expression.endLine ||
              (body.endLine === expression.endLine &&
                body.endColumn >= expression.endColumn)),
        )
        .map((body) => ({
          file,
          function: body.function,
          functionLine: body.startLine,
          functionColumn: body.startColumn,
          test: isTestSource(file),
        })),
    });
  }
  return [...sites.values()];
}
