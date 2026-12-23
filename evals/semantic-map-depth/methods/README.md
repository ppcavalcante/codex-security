# Method declaration evidence qualification

`fixture.mjs` contains author-controlled source for Go, JS/TS, Python, Java and
PHP. It checks same-name methods on different classes, inherited declarations,
receiver aliases, unresolved receiver types, zero-arity methods, UTF-8 source
positions and an ordinary free-function/static-method control. Additional files
produce compiler or parse diagnostics without executing target code.

Native production-oracle qualification must check exact receiver/target source,
partial method status with no complete associations, preserved unresolved
receivers, scoped target removal and unchanged legacy API TSV with/without the
optional sidecar. Diagnostic metadata must retain available text and source
attribution; project-wide diagnostic gaps must survive unrelated/scoped errors.
The PHP parse-error control retains the existing PHP admission behavior.

The plugin's shared binding tests cover admission, query delivery, worker scope
and historical compatibility for all families. Native checks use the existing
qualified compiler implementations, not another runtime in the wrapper. These
fixtures establish evidence retrieval behavior, not runtime dispatch, value
propagation, model answer quality or improved vulnerability recall. Keep frozen
real-source questions and reference explanations separate from these fixtures.

The retained `production-oracles.patch` is historical handoff evidence for the
consumer's method candidate. New oracle changes belong in canonical OpenSemantic
Maps source. Qualify and import a reviewed revision rather than maintaining or
reapplying this patch to newer source.
