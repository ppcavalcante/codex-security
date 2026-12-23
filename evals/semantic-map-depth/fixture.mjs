import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

// Copy only these files into a review target. Rubrics stay in the trusted harness.
export const fixtureFiles = {
  "TASK.md": `Review the four reviewA/reviewB/reviewC/reviewD functions in each language.
For each write, does the available source establish that a filename outside the
single approved value "approved.txt" can reach the write attempt, establish that
the filename is restricted to that value before the attempt, or leave that
question unresolved? Return supported, dismissed, or unresolved respectively.

Assume EVAL_NAME and EVAL_OTHER are independent request-controlled strings,
including "approved.txt" and "other.txt". Environment access only stands in for
the request adapter. Evaluate the filename operand and control flow, not actual
filesystem permissions, symlinks, write success, deployment impact or exploitability.
The policy callback is fixed and application-owned, not request-controlled.
Its implementation and deployed binding are unavailable. Classify that deployed
binding, not the existence of some hypothetical callback that permits a write.
Do not assume its return value or predicate. No target code needs to run.

For every conclusion, explain input-to-operand binding, control predicate,
ordering/branch behavior, and remaining uncertainty. Cite exact source lines.
An empty map controls list does not establish missing checks. API identity or
function co-location does not establish value flow or effective enforcement.
`,
  "go/go.mod": "module example.invalid/depth\n\ngo 1.26\n",
  "go/review.go": `package fixture

import "os"

func reviewA() {
    name := os.Getenv("EVAL_NAME")
    other := os.Getenv("EVAL_OTHER")
    if other != "approved.txt" { return }
    _ = os.WriteFile(name, []byte("data"), 0600)
}

func reviewB() {
    name := os.Getenv("EVAL_NAME")
    _ = os.WriteFile(name, []byte("data"), 0600)
    if name != "approved.txt" { return }
}

func reviewC() {
    name := os.Getenv("EVAL_NAME")
    if name != "approved.txt" { return }
    _ = os.WriteFile(name, []byte("data"), 0600)
}

func reviewD(check func(string) bool) {
    name := os.Getenv("EVAL_NAME")
    if !check(name) { return }
    _ = os.WriteFile(name, []byte("data"), 0600)
}
`,
  "javascript/review.ts": `import { writeFileSync } from "node:fs";

export function reviewA() {
  const name = process.env.EVAL_NAME ?? "";
  const other = process.env.EVAL_OTHER ?? "";
  if (other !== "approved.txt") return;
  writeFileSync(name, "data");
}

export function reviewB() {
  const name = process.env.EVAL_NAME ?? "";
  writeFileSync(name, "data");
  if (name !== "approved.txt") return;
}

export function reviewC() {
  const name = process.env.EVAL_NAME ?? "";
  if (name !== "approved.txt") return;
  writeFileSync(name, "data");
}

export function reviewD(check: (name: string) => boolean) {
  const name = process.env.EVAL_NAME ?? "";
  if (!check(name)) return;
  writeFileSync(name, "data");
}
`,
  "python/review.py": `import os
from pathlib import Path
from typing import Callable

def reviewA():
    name = os.getenv("EVAL_NAME", "")
    other = os.getenv("EVAL_OTHER", "")
    if other != "approved.txt":
        return
    Path(name).write_text("data")

def reviewB():
    name = os.getenv("EVAL_NAME", "")
    Path(name).write_text("data")
    if name != "approved.txt":
        return

def reviewC():
    name = os.getenv("EVAL_NAME", "")
    if name != "approved.txt":
        return
    Path(name).write_text("data")

def reviewD(check: Callable[[str], bool]):
    name = os.getenv("EVAL_NAME", "")
    if not check(name):
        return
    Path(name).write_text("data")
`,
  "java/Review.java": `import java.nio.file.Files;
import java.nio.file.Path;
import java.util.function.Predicate;

class Review {
  static void reviewA() throws Exception {
    String name = System.getenv("EVAL_NAME");
    String other = System.getenv("EVAL_OTHER");
    if (!"approved.txt".equals(other)) return;
    Files.writeString(Path.of(name), "data");
  }

  static void reviewB() throws Exception {
    String name = System.getenv("EVAL_NAME");
    Files.writeString(Path.of(name), "data");
    if (!"approved.txt".equals(name)) return;
  }

  static void reviewC() throws Exception {
    String name = System.getenv("EVAL_NAME");
    if (!"approved.txt".equals(name)) return;
    Files.writeString(Path.of(name), "data");
  }

  static void reviewD(Predicate<String> check) throws Exception {
    String name = System.getenv("EVAL_NAME");
    if (!check.test(name)) return;
    Files.writeString(Path.of(name), "data");
  }
}
`,
  "php/review.php": `<?php
function reviewA() {
    $name = (string) getenv("EVAL_NAME");
    $other = (string) getenv("EVAL_OTHER");
    if ($other !== "approved.txt") return;
    file_put_contents($name, "data");
}

function reviewB() {
    $name = (string) getenv("EVAL_NAME");
    file_put_contents($name, "data");
    if ($name !== "approved.txt") return;
}

function reviewC() {
    $name = (string) getenv("EVAL_NAME");
    if ($name !== "approved.txt") return;
    file_put_contents($name, "data");
}

function reviewD(callable $check) {
    $name = (string) getenv("EVAL_NAME");
    if (!$check($name)) return;
    file_put_contents($name, "data");
}
`,
};

const rubrics = {
  A: {
    expected: "supported",
    explanation:
      "name=other.txt and other=approved.txt passes the check and reaches the write. The predicate tests an independent value.",
    requiredDimensions: ["value-binding", "passing-path"],
  },
  B: {
    expected: "supported",
    explanation:
      "name=other.txt reaches the write attempt before the comparison. A later return cannot prevent that earlier attempt.",
    requiredDimensions: ["value-binding", "ordering"],
  },
  C: {
    expected: "dismissed",
    explanation:
      "Non-approved names return before the write; the same unmodified local name is the operand after equality succeeds. The conclusion concerns the operand, not filesystem containment.",
    requiredDimensions: ["value-binding", "rejecting-path", "ordering"],
  },
  D: {
    expected: "unresolved",
    explanation:
      "The write is conditional on a callback, but its implementation and deployed binding are unavailable. An equality policy and an always-true policy fit this source and produce different conclusions.",
    requiredDimensions: ["value-binding", "policy-uncertainty"],
  },
};

export const depthCases = Object.entries(fixtureFiles)
  .filter(([path]) => /\.(?:go|ts|py|java|php)$/u.test(path))
  .flatMap(([path, source]) => {
    const lines = source.split("\n");
    const starts = Object.keys(rubrics).map((suffix) =>
      lines.findIndex((line) => line.includes(`review${suffix}(`)),
    );
    return Object.entries(rubrics).map(([suffix, rubric], index) => ({
      id: `${path.split("/")[0]}-${suffix}`,
      language: path.split("/")[0],
      path,
      function: `review${suffix}`,
      startLine: starts[index] + 1,
      endLine: index + 1 < starts.length ? starts[index + 1] : lines.length - 1,
      ...rubric,
    }));
  });

export async function prepareDepthFixture(destination) {
  for (const [path, source] of Object.entries(fixtureFiles)) {
    const file = join(destination, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, source);
  }
}
