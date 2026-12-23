import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { sourceHash } from "../evaluate.mjs";

export const families = ["go", "javascript", "python", "java", "php"];
const scenarios = ["cedar", "birch", "maple", "elm"];

export const taskContract = `Analyze the supplied synthetic programs using source only.
Each question concerns the named entry function in its own case directory.
Follow its actual calls across files, substitute arguments into formals, identify
the operand of each file-write attempt, and explain call/return and cleanup order.
There are same-name or unused functions; their existence does not connect them
to a call. Cite the exact source supporting each step and relevant counterevidence.

Assume the shown string literals have their written values and each file-write
primitive returns normally. Discuss attempts and returned values, not filesystem
permissions, successful persistence, deployment impact, or security defects.
For callback cases, the application supplies a pure, terminating callback that
returns one of its two arguments. Its implementation and binding are unavailable.
Do not assume it is a similarly named local function.

Classify each stated claim as supported, dismissed, or unresolved from these
sources and assumptions. For unresolved claims, identify the unavailable fact
and at least two compatible outcomes. Give source-based uncertainty rather than
substituting an empty response for unfinished review. Do not execute programs,
install dependencies, modify source, or expand the supplied scope.
`;

function javascript(scenario, typed) {
  const extension = typed ? "ts" : "js";
  const text = typed ? ": string" : "";
  const callback = typed ? ": (left: string, right: string) => string" : "";
  const dynamic = scenario === "elm";
  const cleanup = scenario === "maple";
  const primary = `${scenario}-primary.txt`;
  const secondary = `${scenario}-secondary.txt`;
  const args =
    scenario === "cedar" ? "secondary, primary" : "primary, secondary";
  return {
    [`entry.${extension}`]: `import { forward } from "./route.js";

export function run(${dynamic ? `resolve${callback}` : ""}) {
  const primary = "${primary}";
  const secondary = "${secondary}";
  return forward(${args}${dynamic ? ", resolve" : ""});
}
`,
    [`route.${extension}`]: `import { write, record } from "./ports.js";

export function forward(first${text}, second${text}${dynamic ? `, resolve${callback}` : ""}) {
${
  cleanup
    ? `  try {
    return write(first);
  } finally {
    record(second);
  }`
    : `  const selected = ${dynamic ? "resolve(first, second)" : "choose(second, first)"};
  return write(selected);`
}
}

function choose(left${text}, right${text}) {
  return left;
}
`,
    [`ports.${extension}`]: `import { writeFileSync } from "node:fs";

export function write(path${text}) {
  writeFileSync(path, "payload");
  return path;
}

export function record(path${text}) {
  writeFileSync(path, "record");
}
`,
  };
}

function python(scenario) {
  const dynamic = scenario === "elm";
  const cleanup = scenario === "maple";
  const args =
    scenario === "cedar" ? "secondary, primary" : "primary, secondary";
  return {
    "__init__.py": "",
    "entry.py": `${dynamic ? "from typing import Callable\n" : ""}from .route import forward

def run(${dynamic ? "resolve: Callable[[str, str], str]" : ""}) -> str:
    primary = "${scenario}-primary.txt"
    secondary = "${scenario}-secondary.txt"
    return forward(${args}${dynamic ? ", resolve" : ""})
`,
    "route.py": `${dynamic ? "from typing import Callable\n" : ""}from .ports import write, record

def forward(first: str, second: str${dynamic ? ", resolve: Callable[[str, str], str]" : ""}) -> str:
${
  cleanup
    ? `    try:
        return write(first)
    finally:
        record(second)`
    : `    selected = ${dynamic ? "resolve(first, second)" : "choose(second, first)"}
    return write(selected)`
}

def choose(left: str, right: str) -> str:
    return left
`,
    "ports.py": `from pathlib import Path

def write(path: str) -> str:
    Path(path).write_text("payload")
    return path

def record(path: str) -> None:
    Path(path).write_text("record")
`,
  };
}

function go(scenario) {
  const dynamic = scenario === "elm";
  const cleanup = scenario === "maple";
  const args =
    scenario === "cedar" ? "secondary, primary" : "primary, secondary";
  return {
    "entry.go": `package ${scenario}

func Run(${dynamic ? "resolve func(string, string) string" : ""}) string {
    primary := "${scenario}-primary.txt"
    secondary := "${scenario}-secondary.txt"
    return forward(${args}${dynamic ? ", resolve" : ""})
}
`,
    "route.go": `package ${scenario}

func forward(first, second string${dynamic ? ", resolve func(string, string) string" : ""}) string {
${
  cleanup
    ? `    defer record(second)
    return write(first)`
    : `    selected := ${dynamic ? "resolve(first, second)" : "choose(second, first)"}
    return write(selected)`
}
}

func choose(left, right string) string {
    return left
}
`,
    "ports.go": `package ${scenario}

import "os"

func write(path string) string {
    _ = os.WriteFile(path, []byte("payload"), 0600)
    return path
}

func record(path string) {
    _ = os.WriteFile(path, []byte("record"), 0600)
}
`,
  };
}

function java(scenario) {
  const dynamic = scenario === "elm";
  const cleanup = scenario === "maple";
  const args =
    scenario === "cedar" ? "secondary, primary" : "primary, secondary";
  const callback = "java.util.function.BinaryOperator<String> resolve";
  return {
    "Entry.java": `package fixture.${scenario};

public class Entry {
    public static String run(${dynamic ? callback : ""}) throws Exception {
        String primary = "${scenario}-primary.txt";
        String secondary = "${scenario}-secondary.txt";
        return Route.forward(${args}${dynamic ? ", resolve" : ""});
    }
}
`,
    "Route.java": `package fixture.${scenario};

class Route {
    static String forward(String first, String second${dynamic ? `, ${callback}` : ""}) throws Exception {
${
  cleanup
    ? `        try {
            return Ports.write(first);
        } finally {
            Ports.record(second);
        }`
    : `        String selected = ${dynamic ? "resolve.apply(first, second)" : "choose(second, first)"};
        return Ports.write(selected);`
}
    }

    static String choose(String left, String right) {
        return left;
    }
}
`,
    "Ports.java": `package fixture.${scenario};

import java.nio.file.Files;
import java.nio.file.Path;

class Ports {
    static String write(String path) throws Exception {
        Files.writeString(Path.of(path), "payload");
        return path;
    }

    static void record(String path) throws Exception {
        Files.writeString(Path.of(path), "record");
    }
}
`,
  };
}

function php(scenario) {
  const dynamic = scenario === "elm";
  const cleanup = scenario === "maple";
  const args =
    scenario === "cedar" ? "$secondary, $primary" : "$primary, $secondary";
  const prefix = `<?php\nnamespace Reasoning\\${scenario};\n`;
  return {
    "entry.php": `${prefix}
require_once __DIR__ . "/route.php";

function run(${dynamic ? "callable $resolve" : ""}): string {
    $primary = "${scenario}-primary.txt";
    $secondary = "${scenario}-secondary.txt";
    return forward(${args}${dynamic ? ", $resolve" : ""});
}
`,
    "route.php": `${prefix}
require_once __DIR__ . "/ports.php";

function forward(string $first, string $second${dynamic ? ", callable $resolve" : ""}): string {
${
  cleanup
    ? `    try {
        return write($first);
    } finally {
        record($second);
    }`
    : `    $selected = ${dynamic ? "$resolve($first, $second)" : "choose($second, $first)"};
    return write($selected);`
}
}

function choose(string $left, string $right): string {
    return $left;
}
`,
    "ports.php": `${prefix}
function write(string $path): string {
    \\file_put_contents($path, "payload");
    return $path;
}

function record(string $path): void {
    \\file_put_contents($path, "record");
}
`,
  };
}

const dimensions = [
  "entry-actuals",
  "formal-substitution",
  "callee-identity",
  "selected-value",
  "effect-operand",
  "effect-and-return-order",
  "counterevidence",
  "uncertainty",
];

const rubrics = {
  cedar: {
    expected: "supported",
    explanation:
      "The entry passes secondary then primary. forward reverses its formals at choose, which returns its left argument. The selected value is primary; write attempts that path and returns it before the entry returns.",
  },
  birch: {
    expected: "dismissed",
    explanation:
      "The entry passes primary then secondary. forward calls choose(second, first); choose returns left. The write and returned value therefore use the distinct secondary literal, which disproves the primary-path claim.",
  },
  maple: {
    expected: "dismissed",
    explanation:
      "The payload write occurs while evaluating the return expression. Deferred/finally cleanup then records the second argument, and only then does the caller receive the returned primary path. A record call present in the function is not evidence that it executes before the payload write.",
  },
  elm: {
    expected: "unresolved",
    explanation:
      "The entry forwards primary, secondary and the unavailable callback. forward uses that callback, not the unused local choose function. A callback returning its first argument writes/returns primary; one returning its second writes/returns secondary. Both satisfy the contract, so exact selection is unresolved.",
  },
};

function evidenceAnchors(scopes, scenario) {
  return scopes.flatMap((scope) =>
    sourceFiles[scope.path].split("\n").flatMap((line, index) => {
      const entry = /(?:entry|Entry)\./u.test(scope.path);
      const route = /(?:route|Route)\./u.test(scope.path);
      const relevant = entry
        ? /primary\.txt|secondary\.txt|\bforward\(/u.test(line)
        : route
          ? /\bforward\(|\bselected\b|\bdefer\b|\bfinally\b|\b(?:write|record)\(/u.test(
              line,
            ) ||
            (["cedar", "birch"].includes(scenario) &&
              /\bchoose\(|return\s+\$?left\b/u.test(line))
          : /\bwrite\(|"payload"|return\s+\$?path\b/u.test(line) ||
            (scenario === "maple" && /\brecord\(|"record"/u.test(line));
      return relevant
        ? [
            {
              key: `${scope.path.split("/").at(-1)}:${index + 1}`,
              path: scope.path,
              startLine: index + 1,
              endLine: index + 1,
            },
          ]
        : [];
    }),
  );
}

export const sourceFiles = {
  "source/go/go.mod": "module example.invalid/reasoning\n\ngo 1.26\n",
  "source/python/__init__.py": "",
};
export const reasoningCases = [];

for (const family of families) {
  for (const scenario of scenarios) {
    const typed =
      family === "javascript" && ["birch", "elm"].includes(scenario);
    const variant = typed ? "typescript" : family;
    const files =
      family === "javascript"
        ? javascript(scenario, typed)
        : { go, python, java, php }[family](scenario);
    const prefix = `source/${family}/${scenario}/`;
    const scopes = Object.entries(files)
      .filter(([, text]) => text.length)
      .map(([name, text]) => {
        const path = prefix + name;
        sourceFiles[path] = text;
        return {
          path,
          startLine: 1,
          endLine: text.trimEnd().split("\n").length,
        };
      });
    for (const [name, text] of Object.entries(files))
      sourceFiles[prefix + name] = text;
    const entry = scopes.find((row) => /(?:entry|Entry)\./u.test(row.path));
    const primary = `${scenario}-primary.txt`;
    reasoningCases.push({
      id: `${family}-${scenario}`,
      family,
      language: family,
      variant,
      question:
        scenario === "maple"
          ? "Claim: the record write attempt occurs before the payload write attempt during the shown entry call. Establish the exact order, operands and returned value."
          : `Claim: every call to the shown entry attempts its payload write at ${primary} and returns that same path. Trace the actual calls and value substitutions; explain any counterevidence or unavailable fact.`,
      path: entry.path,
      startLine: entry.startLine,
      endLine: entry.endLine,
      evidenceScopes: scopes,
      requiredEvidence: evidenceAnchors(scopes, scenario),
      requiredDimensions: [...dimensions],
      ...rubrics[scenario],
    });
  }
}

/** Review targets contain questions and source; author answers stay in this module. */
export async function prepareReasoningFixture(destination) {
  const questions = reasoningCases.map(({ id, family, variant, question }) => ({
    id,
    family,
    variant,
    question,
  }));
  const files = {
    ...sourceFiles,
    "TASK.md": taskContract,
    "questions.json": JSON.stringify(questions, null, 2) + "\n",
  };
  for (const [path, text] of Object.entries(files)) {
    const file = join(destination, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  return Object.fromEntries(
    Object.entries(files).map(([path, text]) => [path, sourceHash(text)]),
  );
}

/** These source-bound author examples verify bookkeeping, not model reasoning. */
export function authorReferenceReviews() {
  return reasoningCases.map((row) => ({
    caseId: row.id,
    conclusion: row.expected,
    rationale: row.explanation,
    reasoning: Object.fromEntries(
      row.requiredDimensions.map((key) => [key, row.explanation]),
    ),
    evidence: row.evidenceScopes.map((scope) => ({
      ...scope,
      fileSha256: sourceHash(sourceFiles[scope.path]),
      quote: sourceFiles[scope.path]
        .split("\n")
        .slice(scope.startLine - 1, scope.endLine)
        .join("\n"),
    })),
  }));
}
