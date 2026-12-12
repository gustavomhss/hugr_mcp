# Qualification workflow

Use this workflow for existing candidates and new designs. A passing package build is a prerequisite, not a release decision.

1. **Specify** the operator question, non-goals, observable evidence, permissions, scoped configuration, limits and decision semantics. Confirm the design is useful beyond a thin API wrapper.
2. **Separate responsibilities** into provider observation collection, deterministic analysis and a typed canonical report where appropriate. Share reusable primitives in kernel/shared; do not duplicate a runtime per provider. Preserve existing regressions until behavior changes are documented.
3. **Validate** complete, partial, unavailable and malformed observations; cancellation and limits; explicit configuration; and data retention. Never fabricate certainty or estimates for missing inputs.
4. **Prove MCP compatibility** through an isolated candidate registry with the official client. Production registration remains explicit.
5. **Measure** baseline and candidate on comparable cases. Record unfavorable results as well as improvements. Keep bytes, tokens, API calls, latency and correctness separate.
6. **Review and promote** only after the required gates pass. Use the [qualification record template](qualification-record-template.md) and catalog version/name/evidence fields. Verify the production registry matches qualified entries exactly.

See the [agent utility pilot contracts](agent-utility.md) for task-level comparisons and the frozen imported-handler baseline.

## Batch work

Use provider-sized batches with isolated changes and reproducible fixture suites. Keep the existing 108 tool IDs and 128 pending designs distinct. No blanket promotion based on counts or bulk edits. The RDS cost review is the first staged pilot; its scope is deliberately narrower than the unsupported claims in the legacy report.

## Continuous integration

The Foundation workflow derives the provider matrix from the canonical inventory and includes the standalone runtime. Inventory checks, shared/kernel checks and all provider/runtime typechecks and tests run in independent Linux jobs. The aggregate Foundation gates job succeeds only if all required lanes succeed; failed jobs do not cancel the other provider lanes. The local full-suite command remains `pnpm check`.

### Offline snapshot test harness

For new bounded offline candidates, reuse `packages/runtime/test/offline-snapshot-harness.ts` with a checked-in synthetic fixture server and explicit expected findings. Verify discovery, typed results, JSON/Summary evidence equality, and serialized byte measurements through the actual subprocess transport. The helper is test-only; it does not discover or register runtime implementations. Each promotion must also exercise the production CLI, retain negative checks for unqualified legacy names, and add exactly one fixture per newly registered tool to the standalone install smoke test. Provider SDKs used only by unqualified handlers stay in development dependencies. A green isolated test does not substitute for the full registration CI gate.

### Operational utility evidence

[Utility48](../benchmarks/utility48/RESULTS.md) records a completed comparison of seven paired consumer tasks. It freezes sources and independent expected answers before execution, gives both arms the same calculation and raw-data access, and accounts for source acquisition and snapshot-input preparation. Its negative results remain evidence; the workflow must not replace unfavorable valid sessions or keep changing tasks until a tool wins.

The required utility lane replays that study's exact historical artifact and verifies retained receipts. It does not rerun model consumers, qualify later product changes or replace the individual usefulness requirement for a new design. Tokens and latency need their own observations before corresponding claims; serialized JSON bytes alone do not supply them.
