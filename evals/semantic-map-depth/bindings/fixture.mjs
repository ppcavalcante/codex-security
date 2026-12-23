import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

// Generated targets contain neutral source only; expected outcomes stay in the host.
export const bindingFiles = {
  "go/go.mod": "module example.invalid/bindings\n\ngo 1.26\n",
  "go/ports/ports.go":
    'package ports\nfunc Transfer(first string, second string) string { return second }\nfunc Many(...string) string { return "" }\nfunc Zero() string { return "" }\n',
  "go/other/ports.go":
    "package ports\nfunc Transfer(first string, second string) string { return first }\n",
  "go/entry/entry.go":
    'package entry\nimport bridge "example.invalid/bindings/ports"\nfunc Probe(left string, right string) { /* é */ bridge.Transfer(right, left); bridge.Transfer(left, right); bridge.Zero() }\nfunc Shadow(Transfer func(string,string) string, left string, right string) { Transfer(right, left) }\nfunc Packed(values []string) { bridge.Many(values...) }\nfunc EmptyPacked() { bridge.Many() }\n',
  "javascript/ports.ts":
    'export function transfer(first: string, second: string): string { return second; }\nexport function many(...items: string[]): string { return ""; }\nexport function zero(): string { return ""; }\n',
  "javascript/other.ts":
    "export function transfer(first: string, second: string): string { return first; }\n",
  "javascript/entry.ts":
    'import {transfer as relay, many, zero} from "./ports";\nexport function probe(left: string, right: string) { /* é */ relay(right, left); relay(left, right); zero(); }\nexport function shadow(transfer: (a:string,b:string)=>string,left:string,right:string) { transfer(right,left); }\nexport function packed(values:string[]) { many(...values); }\nexport function emptyPacked() { many(); }\n',
  "python/ports.py":
    'def transfer(first: str, second: str) -> str:\n    return second\ndef many(*items: str) -> str:\n    return ""\ndef zero() -> str:\n    return ""\n',
  "python/other.py":
    "def transfer(first: str, second: str) -> str:\n    return first\n",
  "python/entry.py":
    'from typing import Callable\nfrom ports import transfer as relay, many, zero\ndef probe(left: str, right: str) -> None:\n    "é"; relay(right, left); relay(left, right); zero()\ndef shadow(transfer: Callable[[str,str],str], left: str, right: str) -> None:\n    transfer(right,left)\ndef packed(values: list[str]) -> None:\n    many(*values)\ndef empty_packed() -> None:\n    many()\n',
  "java/sample/Port.java":
    'package sample;\npublic class Port { public static String zero() { return ""; } public static String transfer(String first, String second) { return second; } public static String many(String... items) { return ""; } }\n',
  "java/sample/Other.java":
    "package sample;\npublic class Other { public static String transfer(String first, String second) { return first; } }\n",
  "java/sample/Entry.java":
    "package sample;\nimport static sample.Port.transfer;\nimport static sample.Port.many;\nimport static sample.Port.zero;\npublic class Entry {\n public static void probe(String left, String right) { /* é */ transfer(right,left); transfer(left,right); zero(); }\n public static void shadow(java.util.function.BinaryOperator<String> transfer,String left,String right) { transfer.apply(right,left); }\n public static void packed(String[] values) { many(values); }\n public static void emptyPacked() { many(); }\n}\n",
  "php/ports.php":
    '<?php\nnamespace Sample\\Ports;\nfunction transfer(string $first, string $second): string { return $second; }\nfunction many(string ...$items): string { return ""; }\nfunction zero(): string { return ""; }\n',
  "php/other.php":
    "<?php\nnamespace Sample\\Other;\nfunction transfer(string $first, string $second): string { return $first; }\n",
  "php/entry.php":
    "<?php\nnamespace Sample\\Entry;\nuse function Sample\\Ports\\transfer as relay;\nuse function Sample\\Ports\\many;\nuse function Sample\\Ports\\zero;\nfunction probe(string $left, string $right): void { /* é */ relay($right,$left); relay($left,$right); zero(); }\nfunction shadow(callable $transfer,string $left,string $right): void { $transfer($right,$left); }\nfunction packed(array $values): void { many(...$values); }\nfunction named(string $left,string $right): void { relay(second:$left,first:$right); }\nfunction empty_packed(): void { many(); }\n",
};
export const bindingFamilies = ["go", "javascript", "python", "java", "php"];
export async function prepareBindingFixture(root) {
  for (const [file, text] of Object.entries(bindingFiles)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), text);
  }
}
