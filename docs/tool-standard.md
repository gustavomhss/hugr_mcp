# Tool qualification standard

The canonical catalog distinguishes a design, imported implementation and qualified implementation. A directory, mock test, skill or verdict file is not evidence of production readiness.

Before promoting a tool:
1. Define the concrete operator question, inputs, scope, required/optional data sources, permissions, data volume limits, expected evidence and failure behavior.
2. Provide a deterministic decision with explicit semantics, evidence, time window, onset method where applicable, joins and unmatched records, impact with assumptions, and honest confidence/degradation. Never claim causal proof from correlation alone.
3. Use a versioned validated input/output contract. Omit irrelevant claims explicitly rather than fabricating numeric fields. Distinguish empty results, denied access, stale data, upstream failure and truncated/paginated data.
4. Keep provider calls read-only and scoped to authorized resources. Secrets stay outside outputs. Bound retries, time, concurrency and output. Recommendations do not trigger execution.
5. Document useful interpretation rules, examples and dependencies; use a DAG where complexity warrants it. Do not inflate the catalog with redundant endpoint wrappers.
6. Test happy path, no data, invalid input, partial source, pagination, rate limiting, timeout, malformed upstream data, boundaries and deterministic classification with fixtures. Add cross-provider contract tests where relevant.
7. Prove build, typecheck, tests, MCP discovery and invocation using mocked or authorized sandbox providers. Record real evidence in a reviewable file. Compare output quality, token use, API/tool calls and latency to a documented baseline before claiming superiority.
8. Promote the catalog entry and register the tool only after the gates pass; preserve compatibility or document breaking changes.

For new designs, reconstruct a complete specification before coding. Names in historical ledgers are ideas, not implementation specifications. Prefer a smaller number of genuinely useful composites over count-driven expansion.

The [protocol migration contract](protocol-migration.md) governs publication. A qualified entry must declare `contractVersion: "hugr/1"` and use a tool-specific findings schema. No legacy output is automatically promoted.

Use the [qualification workflow](qualification-workflow.md) and [evidence record template](qualification-record-template.md) for every candidate. The CI matrix is a regression gate, not automatic qualification.
