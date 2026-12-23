import {mkdir,writeFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
export const methodFiles={
  "go/go.mod": "module example.invalid/methods\n\ngo 1.26\n",
  "go/ports/ports.go": "package ports\ntype Port struct {}\nfunc (p *Port) Send(first string, second string) string { return second }\nfunc (p *Port) Zero() string { return \"\" }\ntype Child struct { Port }\nfunc (p *Port) Forward(first string,second string) string { return p.Send(second,first) }\nfunc Plain(value string) string { return value }\n",
  "go/ports/other.go": "package ports\ntype Other struct {}\nfunc (p *Other) Send(first string,second string) string { return first }\n",
  "go/entry/entry.go": "package entry\nimport \"example.invalid/methods/ports\"\ntype Unknown interface { Send(string,string) string }\nfunc Probe(channel *ports.Port, other *ports.Other, unknown Unknown,child *ports.Child,left string,right string) { /* é */ alias := channel; alias.Send(left,right); child.Send(right,left); channel.Send(right,left); other.Send(left,right); unknown.Send(right,left); channel.Zero(); ports.Plain(left) }\n",
  "javascript/ports.ts": "export class Port { send(first:string,second:string) { return second; } zero() { return \"\"; } forward(first:string,second:string) { return this.send(second,first); } }\nexport class Child extends Port {}\nexport function plain(value:string) { return value; }\n",
  "javascript/other.ts": "export class Other { send(first:string,second:string) { return first; } }\n",
  "javascript/entry.ts": "import {Port,Child,plain} from \"./ports\";\nimport {Other} from \"./other\";\ninterface Unknown { send(first:string,second:string):string; }\nexport function probe(channel:Port,other:Other,unknown:Unknown,child:Child,left:string,right:string) { /* é */ const alias=channel;alias.send(left,right);child.send(right,left);channel.send(right,left);other.send(left,right);unknown.send(right,left);channel.zero();plain(left); }\n",
  "python/ports.py": "class Port:\n    def send(self, first: str, second: str) -> str:\n        return second\n    def zero(self) -> str:\n        return \"\"\nclass Child(Port):\n    pass\ndef plain(value: str) -> str:\n    return value\n",
  "python/other.py": "class Other:\n    def send(self, first: str, second: str) -> str:\n        return first\n",
  "python/entry.py": "from typing import Any\nfrom ports import Port, Child, plain\nfrom other import Other\ndef probe(channel: Port,other: Other,unknown: Any,child: Child,left: str,right: str) -> None:\n    \"é\"; alias = channel; alias.send(left,right); child.send(right,left); channel.send(right,left); other.send(left,right); unknown.send(right,left); channel.zero(); plain(left)\n",
  "java/sample/Port.java": "package sample;\npublic class Port { public String send(String first,String second) { return second; } public String zero() { return \"\"; } public String forward(String first,String second) { return send(second,first); } public static String plain(String value) { return value; } } class Child extends Port {}\n",
  "java/sample/Other.java": "package sample;\npublic class Other { public String send(String first,String second) { return first; } }\n",
  "java/sample/Entry.java": "package sample;\ninterface Unknown { String send(String first,String second); }\npublic class Entry { public static void probe(Port channel,Other other,Unknown unknown,Child child,String left,String right) { /* é */ Port alias=channel;alias.send(left,right);child.send(right,left);channel.send(right,left);other.send(left,right);unknown.send(right,left);channel.zero();Port.plain(left); } }\n",
  "php/ports.php": "<?php\nnamespace Sample;\nclass Port { public function send(string $first,string $second): string { return $second; } public function zero(): string { return \"\"; } }\nclass Child extends Port {}\nfunction plain(string $value): string { return $value; }\n",
  "php/other.php": "<?php\nnamespace Sample;\nclass Other { public function send(string $first,string $second): string { return $first; } }\n",
  "php/entry.php": "<?php\nnamespace Sample;\ninterface Unknown { public function send(string $first,string $second): string; }\nfunction probe(Port $channel,Other $other,Unknown $unknown,Child $child,string $left,string $right): void { /* é */ $alias=$channel;$alias->send($left,$right);$child->send($right,$left);$channel->send($right,$left);$other->send($left,$right);$unknown->send($right,$left);$channel->zero();plain($left); }\n"
};
export const methodFamilies=["go","javascript","python","java","php"];
export const methodDiagnosticFiles={
  "go/bad/bad.go": "package bad\nvar Broken MissingType\n",
  "javascript/bad.ts": "const broken: MissingType = null;\n",
  "python/bad.py": "import absent_method_fixture_dependency\n",
  "java/sample/Bad.java": "package sample;\nclass Bad { MissingType value; }\n",
  "php/bad.php": "<?php function broken( {\n"
};
export async function prepareMethodFixture(root) {for(const [file,text]of Object.entries(methodFiles)){await mkdir(dirname(join(root,file)),{recursive:true});await writeFile(join(root,file),text);}}
