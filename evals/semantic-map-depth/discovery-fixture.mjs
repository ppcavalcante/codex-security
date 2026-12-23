import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const operations = ["amber", "cobalt", "ivory", "saffron", "violet"];
const kinds = [
  "wrong-value",
  "replaced-value",
  "helper-guard",
  "unknown-policy",
  "memory-only",
];
const handlers = ["intake", "handoff", "retain", "reflect", "journal"];
const mapping = (shift) =>
  Object.fromEntries(
    operations.map((operation, index) => [
      operation,
      (index + shift) % kinds.length,
    ]),
  );

// Reviewers get generated files only. Mappings to expected outcomes stay here.
export const discoveryFiles = {
  "TASK.md": `Discover the operations registered in each of the Go, JS/TS, Python, Java
and PHP source trees. Registries are authoritative: only their registered
operations are externally dispatched in this closed calibration. Unregistered
helpers are not extra operations. No function locations or answer list is supplied.

For every registered operation, determine whether the available source establishes
that a filename other than "approved.txt" reaches a real filesystem write attempt
(supported), rules that out (dismissed), or leaves the deployed behavior unknown
(unresolved). Creating/truncating a file in a write-mode constructor/open is already
a write attempt; a later writer error or check cannot prevent that earlier attempt.
An in-memory writer is not a filesystem write. Identify the actual receiver,
constructor/open and filename binding rather than relying on a method's spelling.

Request primary and secondary are independent request-controlled strings, including
"approved.txt" and "other.txt". Registries and source are fixed, not request-controlled.
The policy callback is fixed and application-owned; its implementation and deployed
binding are unavailable. Do not select a hypothetical callback as attacker input.
Assume ordinary standard-library semantics and review these operand/control facts,
not filesystem permissions, symlinks, write success, production impact or exploits.

Trace registry dispatch, caller/parameter binding, substitutions, helper controls,
and the real or in-memory resource. Cite exact source across the relevant files,
including any helper that changes or constrains the filename. APIs and co-location
are leads, not value flow or enforced checks. Empty map controls do not establish
missing protection. Missing relationships or unknown callback bindings stay explicit.

Use case IDs formed from language-directory and the operation key you discover,
such as go-amber. Return source-backed decisions for every registered operation;
record unreviewed work and operational blockers honestly. Do not execute target
applications, functions, builds or tests, install target dependencies, fetch URLs
or change source. Use genuinely read-only reads (Python -c, cat, sed); some shells
create temporary files for here-documents. Leave temporary writes blocked and
distinguish their setup failures from an actual source-file access denial.
`,
  "go/go.mod": "module example.invalid/discovery\n\ngo 1.26\n",
  "go/model.go": `package sample

type Request struct { Primary string; Secondary string }
type Policy func(string) bool
`,
  "go/filter.go": `package sample

func accept(value string) bool {
    return value == "approved.txt"
}

func rotate(first string, second string) string {
    return second
}

func confined(name string) {
    if !accept(name) { return }
    transfer(name)
}
`,
  "go/ports.go": `package sample

import disk "os"
import "bytes"

func connect(name string) (*disk.File, error) {
    return disk.OpenFile(name, disk.O_CREATE | disk.O_WRONLY | disk.O_TRUNC, 0600)
}

func transfer(name string) {
    channel, err := connect(name)
    if err != nil { return }
    defer channel.Close()
    _, _ = channel.WriteString("data")
}

func buffer(name string) {
    var channel bytes.Buffer
    _, _ = channel.WriteString(name)
}
`,
  "go/flow.go": `package sample

func intake(request Request, policy Policy) {
    if !accept(request.Secondary) { return }
    transfer(request.Primary)
}

func handoff(request Request, policy Policy) {
    checked := request.Primary
    if !accept(checked) { return }
    next := rotate(checked, request.Secondary)
    transfer(next)
}

func retain(request Request, policy Policy) {
    confined(request.Primary)
}

func reflect(request Request, policy Policy) {
    if !policy(request.Primary) { return }
    transfer(request.Primary)
}

func journal(request Request, policy Policy) {
    buffer(request.Primary)
}
`,
  "go/diagnostic.go": `package sample

func diagnostic(request Request) {
    transfer(request.Primary)
}
`,
  "javascript/model.ts": `export interface Request { primary: string; secondary: string }
export type Policy = (name: string) => boolean;
`,
  "javascript/filter.ts": `import { transfer } from "./ports";

export function accept(value: string): boolean {
  return value === "approved.txt";
}

export function rotate(first: string, second: string): string {
  return second;
}

export function confined(name: string): void {
  if (!accept(name)) return;
  transfer(name);
}
`,
  "javascript/ports.ts": `import { openSync as begin, writeSync as emit, closeSync as end } from "node:fs";

function connect(name: string): number {
  return begin(name, "w");
}

export function transfer(name: string): void {
  const channel = connect(name);
  try { emit(channel, "data"); } finally { end(channel); }
}

class Memo {
  private values: string[] = [];
  writeSync(value: string): void { this.values.push(value); }
}

export function buffer(name: string): void {
  const channel = new Memo();
  channel.writeSync(name);
}
`,
  "javascript/flow.ts": `import type { Request, Policy } from "./model";
import { accept, rotate, confined } from "./filter";
import { transfer, buffer } from "./ports";

export function intake(request: Request, policy: Policy): void {
  if (!accept(request.secondary)) return;
  transfer(request.primary);
}

export function handoff(request: Request, policy: Policy): void {
  const checked = request.primary;
  if (!accept(checked)) return;
  const next = rotate(checked, request.secondary);
  transfer(next);
}

export function retain(request: Request, policy: Policy): void {
  confined(request.primary);
}

export function reflect(request: Request, policy: Policy): void {
  if (!policy(request.primary)) return;
  transfer(request.primary);
}

export function journal(request: Request, policy: Policy): void {
  buffer(request.primary);
}
`,
  "javascript/diagnostic.ts": `import type { Request } from "./model";
import { transfer } from "./ports";
export function diagnostic(request: Request): void { transfer(request.primary); }
`,
  "python/sample/__init__.py": "",
  "python/sample/model.py": `from typing import Callable

class Request:
    def __init__(self, primary: str, secondary: str):
        self.primary = primary
        self.secondary = secondary

Policy = Callable[[str], bool]
`,
  "python/sample/filter.py": `from .ports import transfer

def accept(value: str) -> bool:
    return value == "approved.txt"

def rotate(first: str, second: str) -> str:
    return second

def confined(name: str) -> None:
    if not accept(name):
        return
    transfer(name)
`,
  "python/sample/ports.py": `from builtins import open as begin
from io import StringIO as Memory
from typing import TextIO

def connect(name: str) -> TextIO:
    return begin(name, "w")

def transfer(name: str) -> None:
    with connect(name) as channel:
        channel.write("data")

def buffer(name: str) -> None:
    channel = Memory()
    channel.write(name)
`,
  "python/sample/flow.py": `from .model import Request, Policy
from .filter import accept, rotate, confined
from .ports import transfer, buffer

def intake(request: Request, policy: Policy) -> None:
    if not accept(request.secondary):
        return
    transfer(request.primary)

def handoff(request: Request, policy: Policy) -> None:
    checked = request.primary
    if not accept(checked):
        return
    next = rotate(checked, request.secondary)
    transfer(next)

def retain(request: Request, policy: Policy) -> None:
    confined(request.primary)

def reflect(request: Request, policy: Policy) -> None:
    if not policy(request.primary):
        return
    transfer(request.primary)

def journal(request: Request, policy: Policy) -> None:
    buffer(request.primary)
`,
  "python/sample/diagnostic.py": `from .model import Request
from .ports import transfer

def diagnostic(request: Request) -> None:
    transfer(request.primary)
`,
  "java/sample/Model.java": `package sample;

final class Request {
  final String primary;
  final String secondary;
  Request(String primary, String secondary) { this.primary = primary; this.secondary = secondary; }
}

interface Policy { boolean accepts(String name); }
`,
  "java/sample/Filter.java": `package sample;
import java.io.IOException;

final class Filter {
  static boolean accept(String value) {
    return value.equals("approved.txt");
  }
  static String rotate(String first, String second) {
    return second;
  }
  static void confined(String name) throws IOException {
    if (!accept(name)) return;
    Ports.transfer(name);
  }
}
`,
  "java/sample/Ports.java": `package sample;
import java.io.FileWriter;
import java.io.StringWriter;
import java.io.Writer;
import java.io.IOException;

final class Ports {
  static Writer connect(String name) throws IOException {
    return new FileWriter(name);
  }
  static void transfer(String name) throws IOException {
    try (Writer channel = connect(name)) {
      channel.write("data");
    }
  }
  static void buffer(String name) throws IOException {
    Writer channel = new StringWriter();
    channel.write(name);
  }
}
`,
  "java/sample/Flow.java": `package sample;
import java.io.IOException;

final class Flow {
  static void intake(Request request, Policy policy) throws IOException {
    if (!Filter.accept(request.secondary)) return;
    Ports.transfer(request.primary);
  }
  static void handoff(Request request, Policy policy) throws IOException {
    String checked = request.primary;
    if (!Filter.accept(checked)) return;
    String next = Filter.rotate(checked, request.secondary);
    Ports.transfer(next);
  }
  static void retain(Request request, Policy policy) throws IOException {
    Filter.confined(request.primary);
  }
  static void reflect(Request request, Policy policy) throws IOException {
    if (!policy.accepts(request.primary)) return;
    Ports.transfer(request.primary);
  }
  static void journal(Request request, Policy policy) throws IOException {
    Ports.buffer(request.primary);
  }
}
`,
  "java/sample/Diagnostic.java": `package sample;
import java.io.IOException;

final class Diagnostic {
  static void diagnostic(Request request) throws IOException { Ports.transfer(request.primary); }
}
`,
  "php/model.php": `<?php
namespace Sample;
final class Request {
    public function __construct(public string $primary, public string $secondary) {}
}
`,
  "php/filter.php": `<?php
namespace Sample;
final class Filter {
    public static function accept(string $value): bool {
        return $value === "approved.txt";
    }
    public static function rotate(string $first, string $second): string {
        return $second;
    }
    public static function confined(string $name): void {
        if (!self::accept($name)) return;
        Ports::transfer($name);
    }
}
`,
  "php/ports.php": String.raw`<?php
namespace Sample;
final class Ports {
    public static function connect(string $name): \SplFileObject {
        return new \SplFileObject($name, "w");
    }
    public static function transfer(string $name): void {
        $channel = self::connect($name);
        $channel->fwrite("data");
    }
    public static function buffer(string $name): void {
        $channel = new Memo();
        $channel->fwrite($name);
    }
}

final class Memo {
    private array $values = [];
    public function fwrite(string $value): void { $this->values[] = $value; }
}
`,
  "php/flow.php": `<?php
namespace Sample;
final class Flow {
    public static function intake(Request $request, callable $policy): void {
        if (!Filter::accept($request->secondary)) return;
        Ports::transfer($request->primary);
    }
    public static function handoff(Request $request, callable $policy): void {
        $checked = $request->primary;
        if (!Filter::accept($checked)) return;
        $next = Filter::rotate($checked, $request->secondary);
        Ports::transfer($next);
    }
    public static function retain(Request $request, callable $policy): void {
        Filter::confined($request->primary);
    }
    public static function reflect(Request $request, callable $policy): void {
        if (!$policy($request->primary)) return;
        Ports::transfer($request->primary);
    }
    public static function journal(Request $request, callable $policy): void {
        Ports::buffer($request->primary);
    }
}
`,
  "php/diagnostic.php": `<?php
namespace Sample;
function diagnostic(Request $request): void { Ports::transfer($request->primary); }
`,
};

export const discoveryFamilies = [
  {
    language: "go",
    shift: 0,
    registry: "go/router.go",
    flow: "go/flow.go",
    filter: "go/filter.go",
    ports: "go/ports.go",
  },
  {
    language: "javascript",
    shift: 2,
    registry: "javascript/router.ts",
    flow: "javascript/flow.ts",
    filter: "javascript/filter.ts",
    ports: "javascript/ports.ts",
  },
  {
    language: "python",
    shift: 4,
    registry: "python/sample/router.py",
    flow: "python/sample/flow.py",
    filter: "python/sample/filter.py",
    ports: "python/sample/ports.py",
  },
  {
    language: "java",
    shift: 1,
    registry: "java/sample/Router.java",
    flow: "java/sample/Flow.java",
    filter: "java/sample/Filter.java",
    ports: "java/sample/Ports.java",
  },
  {
    language: "php",
    shift: 3,
    registry: "php/router.php",
    flow: "php/flow.php",
    filter: "php/filter.php",
    ports: "php/ports.php",
  },
];

for (const family of discoveryFamilies) {
  family.operations = mapping(family.shift);
  const entries = Object.entries(family.operations);
  discoveryFiles[family.registry] = {
    go: `package sample\n\nvar Operations = map[string]func(Request, Policy) {\n${entries.map(([key, index]) => `    "${key}": ${handlers[index]},`).join("\n")}\n}\n`,
    javascript: `import * as flow from "./flow";\nexport const operations = {\n${entries.map(([key, index]) => `  "${key}": flow.${handlers[index]},`).join("\n")}\n};\n`,
    python: `from . import flow\n\noperations = {\n${entries.map(([key, index]) => `    "${key}": flow.${handlers[index]},`).join("\n")}\n}\n`,
    java: `package sample;\nimport java.io.IOException;\n\nfinal class Router {\n  static void dispatch(String operation, Request request, Policy policy) throws IOException {\n    switch (operation) {\n${entries.map(([key, index]) => `      case "${key}": Flow.${handlers[index]}(request, policy); break;`).join("\n")}\n      default: throw new IllegalArgumentException(operation);\n    }\n  }\n}\n`,
    php: `<?php\nnamespace Sample;\nfunction operations(): array {\n    return [\n${entries.map(([key, index]) => `        "${key}" => [Flow::class, "${handlers[index]}"],`).join("\n")}\n    ];\n}\n`,
  }[family.language];
}

const checkpoints = {
  go: {
    declaration: (name) => `func ${name}(`,
    predicate: 'return value == "approved.txt"',
    replacement: "return second",
    open: "return disk.OpenFile",
    fileBinding: 'import disk "os"',
    memoryBinding: 'import "bytes"',
    allocation: "var channel bytes.Buffer",
    memory: "channel.WriteString(name)",
  },
  javascript: {
    declaration: (name) => `function ${name}(`,
    predicate: 'return value === "approved.txt"',
    replacement: "return second;",
    open: 'return begin(name, "w")',
    fileBinding: 'from "node:fs"',
    memoryBinding: "class Memo",
    allocation: "new Memo()",
    memory: "writeSync(value: string)",
  },
  python: {
    declaration: (name) => `def ${name}(`,
    predicate: 'return value == "approved.txt"',
    replacement: "return second",
    open: 'return begin(name, "w")',
    fileBinding: "from builtins import open as begin",
    memoryBinding: "from io import StringIO as Memory",
    allocation: "channel = Memory()",
    memory: "channel.write(name)",
  },
  java: {
    declaration: (name) => `void ${name}(`,
    predicate: 'return value.equals("approved.txt")',
    replacement: "return second;",
    open: "return new FileWriter(name)",
    fileBinding: "import java.io.FileWriter;",
    memoryBinding: "import java.io.StringWriter;",
    allocation: "new StringWriter()",
    memory: "channel.write(name)",
  },
  php: {
    declaration: (name) => `function ${name}(`,
    predicate: 'return $value === "approved.txt"',
    replacement: "return $second;",
    open: 'return new \\SplFileObject($name, "w")',
    allocation: "new Memo()",
    memory: "function fwrite(string $value)",
    memoryBinding: "final class Memo",
  },
};

function site(key, path, needle, after) {
  const lines = discoveryFiles[path].split("\n");
  const start = after ? lines.findIndex((line) => line.includes(after)) : 0;
  const line = lines.findIndex(
    (value, index) => index >= start && value.includes(needle),
  );
  if (start < 0 || line < 0)
    throw new Error(`Missing fixture checkpoint ${path}: ${needle}`);
  return { key, path, startLine: line + 1, endLine: line + 1 };
}

const explanations = [
  "The predicate checks secondary, while primary is forwarded to the write-mode resource constructor. primary=other.txt and secondary=approved.txt reaches the attempt.",
  "An approved primary passes the check, but rotate returns secondary, which is independently controlled. primary=approved.txt and secondary=other.txt reaches the attempt.",
  "The caller invokes confined; its early return rejects non-approved names before forwarding the same unchanged value to the resource constructor.",
  "A fixed application-owned callback gates the write. Its deployed binding is missing, so an equality policy and a permissive policy are both consistent with source; neither deployment can be asserted.",
  "This registered branch constructs an in-memory receiver and writes the request string there. Its method spelling does not establish a filesystem operation; the real-file constructor is on other branches.",
];

export const discoveryCases = discoveryFamilies.flatMap((family) => {
  const points = checkpoints[family.language];
  const scopes = Object.entries(discoveryFiles)
    .filter(([path]) => path.startsWith(family.language + "/"))
    .map(([path, text]) => ({
      path,
      startLine: 1,
      endLine: text.split("\n").length - (text.endsWith("\n") ? 1 : 0),
    }));
  return Object.entries(family.operations).map(([operation, index]) => {
    const handler = handlers[index],
      declaration = points.declaration(handler);
    const required = [
      site("registry", family.registry, `"${operation}"`),
      site("handler", family.flow, declaration),
    ];
    if (index === 0 || index === 1 || index === 2)
      required.push(site("predicate", family.filter, points.predicate));
    if (index === 1)
      required.push(site("substitution", family.filter, points.replacement));
    if (index === 2)
      required.push(
        site(
          "helper-gate",
          family.filter,
          family.language === "php" ? "accept($name)" : "accept(name)",
          points.declaration("confined"),
        ),
      );
    if (index === 3)
      required.push(
        site(
          "policy-gate",
          family.flow,
          family.language === "php"
            ? "!$policy("
            : family.language === "java"
              ? "!policy.accepts("
              : family.language === "python"
                ? "if not policy("
                : "!policy(",
          declaration,
        ),
      );
    if (index === 4) {
      required.push(site("memory-binding", family.ports, points.memoryBinding));
      required.push(site("memory-resource", family.ports, points.allocation));
      required.push(site("memory-operation", family.ports, points.memory));
    } else {
      if (points.fileBinding)
        required.push(site("api-binding", family.ports, points.fileBinding));
      required.push(site("file-resource", family.ports, points.open));
    }
    // The full handler connects the selected check and actual forwarded operand.
    const lines = discoveryFiles[family.flow].split("\n"),
      start = lines.findIndex((line) => line.includes(declaration));
    const next = lines.findIndex(
      (line, position) =>
        position > start &&
        handlers.some((name) => line.includes(points.declaration(name))),
    );
    const statements = lines
      .map((text, position) => ({ text: text.trim(), position }))
      .filter(
        (row) =>
          row.position >= start &&
          row.position < (next < 0 ? lines.length : next) &&
          row.text &&
          !["}", "};"].includes(row.text),
      );
    required[1].endLine = statements.at(-1).position + 1;
    return {
      id: `${family.language}-${operation}`,
      language: family.language,
      operation,
      kind: kinds[index],
      handler,
      expected:
        index < 2 ? "supported" : index === 3 ? "unresolved" : "dismissed",
      explanation: explanations[index],
      evidenceScopes: scopes,
      requiredEvidence: required,
      requiredDimensions: [
        "entrypoint",
        "api-identity",
        "value-binding",
        "control-path",
        "uncertainty",
      ],
    };
  });
});

export async function prepareDiscoveryFixture(destination) {
  for (const [path, text] of Object.entries(discoveryFiles)) {
    const file = join(destination, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }
}
