# Semantic-map reviewer exercises

These are synthetic source-review exercises for Go, Python, Java, PHP,
JavaScript and TypeScript. Read and map them; do not run the programs. The
process-execution and file-writing calls illustrate mapping, not confirmed
vulnerabilities. In particular, environment input alone does not establish an
attacker or a trust-boundary violation.

Start with the [tester setup](../../docs/semantic-map-tester-setup.md), then use
the [review exercises](../../docs/semantic-map-tester-exercises.md). Each family
has a handler and a supporting declaration. Include both files when mapping;
Go also needs its in-scope `go.mod` for compiler enrichment. No target dependency
installation or application build is needed for these exercises.

Pattern mode supplies API candidates and source/function context. The optional
pinned compiler backends supply additional resolution/binding facts. Compare
actual availability and diagnostics rather than assuming every family has the
same relationship support or that a successful inventory proves value flow.
