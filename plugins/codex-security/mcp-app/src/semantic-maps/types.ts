import type { StaticBinding, BindingDiagnostic } from "./bindings.js";

export const roles = [
  "source",
  "sink",
  "sanitizer",
  "propagator",
  "entrypoint",
  "guard",
  "crypto",
  "config",
] as const;
export type Role = (typeof roles)[number];
export interface Label {
  role: Role;
  facet: string;
  api: string;
}
export interface MapDefinition {
  id: string;
  language: string;
  coverage: {
    symbols: number;
    mapped: number;
    excluded: number;
    unreviewed: number;
  };
  rules: { name: string; sha256: string; yaml: string }[];
  labels: Record<string, Label>;
}
export interface MapBundle {
  schemaVersion: 1;
  source: { repository: string; commit: string };
  engine: { version: string; commit: string };
  vocabulary: Record<string, { facets: Record<string, string> }>;
  maps: MapDefinition[];
}
export interface Point {
  id: string;
  rule: string;
  map: string;
  where: {
    file: string;
    line: number;
    column: number;
    endLine: number;
    endColumn: number;
    function: string | null;
    functionLine: number | null;
    functionColumn: number | null;
    scope: string;
    test: boolean;
  };
  labels: Label & { origin: "map" | "compiler-overlay" };
  code: string;
}
export interface PointCounts {
  total: number;
  filesWithPoints: number;
  byOrigin: { map: number; compilerOverlay: number };
  byRole: Partial<Record<Role, number>>;
  sourceFacets: Record<string, number>;
  sinkFacets: Record<string, number>;
}
export interface Selection {
  paths?: string[];
  excludePaths?: string[];
  maps?: string[];
}
export interface CapturedSource {
  file: string;
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  fileSha256: string;
  code: string;
}
export interface FunctionSource extends CapturedSource {
  function: string;
}
export interface FunctionReference {
  file: string;
  function: string;
  functionLine: number;
  functionColumn: number;
  test: boolean;
}
export type SourceSpan = Omit<CapturedSource, "file" | "fileSha256">;
export interface CallSite {
  id: string;
  language: string;
  form: "invocation" | "construction";
  source: CapturedSource;
  callee: SourceSpan | null;
  argumentCapture:
    | { state: "captured"; span: SourceSpan }
    | { state: "empty" | "unavailable" };
  functionCandidates: FunctionReference[];
}
export interface ValueSite {
  id: string;
  language: string;
  kind: "assignment" | "return";
  source: CapturedSource;
  value: SourceSpan | null;
  destination: SourceSpan | null;
  callSiteIds: string[];
  bindingIds: string[];
  gaps: string[];
  functionCandidates: FunctionReference[];
}
export interface RouteCallback {
  argumentIndex: number;
  arrayPath: number[];
  expression: string;
  reference?: FunctionReference;
  unresolved?: string;
}
export interface ExpressRoute {
  pointIds: string[];
  apis: string[];
  method: string;
  path: { expression: string | null; literal: string | null };
  source: CapturedSource;
  callbacks: RouteCallback[];
  test: boolean;
}
export interface GoCall {
  caller: { file: string; line: number; reference?: FunctionReference };
  callee: { file: string; line: number; reference?: FunctionReference };
  unresolved?: string;
}
export interface GoCoverage {
  analyzedModules: number;
  checkedFiles: string[];
  staticReferences: number;
  apiUses: number;
  diagnostics: string;
  limitations: string[];
}
export interface ApiResolution {
  api: string;
  form:
    | "call"
    | "write"
    | "ref"
    | "value"
    | "new"
    | "read"
    | "event"
    | "lit"
    | "key"
    | "decl";
  file: string;
  line: number;
  test: boolean;
  catalogLabels: Label[];
  source: CapturedSource;
  functionCandidates: FunctionReference[];
}
export type PythonResolution = ApiResolution;
export interface GoResolution extends ApiResolution {
  language: "go";
}
export interface JavascriptResolution extends ApiResolution {
  language: "javascript";
  oracleShape?: string;
  literalArgumentIndexes: number[];
  dependencyReceiver: boolean;
}
export interface JavascriptCoverage {
  checkedFiles: string[];
  resolvedApiUses: number;
}

export interface JavaSuppression {
  file: string;
  startLine: number;
  endLine: number;
  level: "type" | "member";
  keys: string[];
  otherValues: number;
  fileSha256: string;
}
export interface JavaResolution extends ApiResolution {
  language: "java";
  shapes: string[];
  suppressionContexts: JavaSuppression[];
}
export interface JavaCoverage {
  jdkFingerprint?: string;
  checkedFiles: string[];
  resolvedApiUses: number;
  counts: Record<string, number>;
  resolutionDiagnostics: string[];
  shapeKinds: string[];
  suppressionDeclarations: number;
  diagnostics: string;
  limitations: string[];
}
export interface PhpResolution extends ApiResolution {
  language: "php";
  literalIncludeOperand: boolean;
}
export interface PhpCoverage {
  phpstanBinding?: { pharSha256: string; stubsCommit: string };
  checkedFiles: string[];
  resolvedApiUses: number;
  receiverFacts: number;
  classFacts: number;
  literalIncludeOperands: number;
  counts: Record<string, number>;
  resolutionDiagnostics: string[];
  diagnostics: string;
  limitations: string[];
}
export interface PythonCoverage {
  platform: string;
  checkedFiles: string[];
  resolvedApiUses: number;
  counts: Record<string, number>;
  resolutionDiagnostics: string[];
  diagnostics: string;
  limitations: string[];
}
export interface Inventory {
  schemaVersion: 1;
  id: string;
  targetPath: string;
  createdAt: string;
  selection: Selection;
  snapshot: string;
  files: { path: string; sha256: string }[];
  compilerInputLanguages?: string[];
  compilerInputs?: { path: string; sha256: string }[];
  artifact: {
    source: MapBundle["source"];
    engine: MapBundle["engine"];
    maps: { id: string; coverage: MapDefinition["coverage"] }[];
  };
  coverage: {
    mode: "pattern-only" | "compiler-enriched";
    compiler?: {
      sourceCommit: string;
      toolchainDigest: string;
      expressMajor?: number;
      languages?: string[];
      bindingLanguages?: string[];
      go?: GoCoverage;
      javascript?: JavascriptCoverage;
      python?: PythonCoverage;
      java?: JavaCoverage;
      php?: PhpCoverage;
      overlayRules: number;
      diagnostics: string;
      resolutionDiagnostics: string[];
      limitations: string[];
    };
    supportedFiles: number;
    languages?: {
      language: string;
      maps: string[];
      supportedFiles: number;
      capturedFunctions: number;
      callSyntaxSites?: number;
      valueSyntaxSites?: number;
      compilerOverlays: boolean;
      nonTestFiles?: number;
      pointCounts?: { all: PointCounts; nonTest: PointCounts };
      resolvedApiUses?: number;
      relationshipKinds: string[];
    }[];
    unsupportedFiles: string[];
    skippedLinks: string[];
    unanchoredPoints: number;
    engineErrors: unknown[];
    skippedFiles: unknown[];
    diagnostics: string;
    limitations: string[];
  };
  points: Point[];
  functionSources?: FunctionSource[];
  callSites?: CallSite[];
  valueSites?: ValueSite[];
  callBindings?: StaticBinding[];
  bindingDiagnosticContexts?: {
    language: string;
    projectDiagnosticCount: number;
    records: BindingDiagnostic[];
  }[];
  expressRoutes?: ExpressRoute[];
  goCalls?: GoCall[];
  goResolutions?: GoResolution[];
  javascriptResolutions?: JavascriptResolution[];
  pythonResolutions?: PythonResolution[];
  javaResolutions?: JavaResolution[];
  phpResolutions?: PhpResolution[];
  javaSuppressions?: JavaSuppression[];
}
export interface Query {
  view?: "full" | "navigation";
  kind?:
    | "points"
    | "source-sink"
    | "sink-sanitizer"
    | "entrypoint-guard"
    | "routes"
    | "calls"
    | "resolutions";
  role?: Role;
  facet?: string;
  api?: string;
  path?: string;
  function?: string;
  includeTests?: boolean;
  allSources?: boolean;
  includeControls?: boolean;
  offset?: number;
  limit?: number;
}
