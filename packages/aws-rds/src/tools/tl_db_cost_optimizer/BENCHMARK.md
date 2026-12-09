# RDS cost-review pilot benchmark

This is a deterministic synthetic regression comparison of the original handler against the staged scoped report, not a production performance claim.

Run from the checkout: `pnpm --filter @hugr/aws-rds exec vitest run src/tools/tl_db_cost_optimizer/benchmark.test.ts`.

Two fixed scenarios: complete fixture observations and unavailable optional reservation context. Both use the same two synthetic instances and a single simulated reservation. No credentials, external network requests or real customer data.

The test prints `HUGR_RDS_PILOT_BENCHMARK` JSON with actual serialized UTF-8 byte counts, logical provider calls, and evidence outcomes. The legacy output is the serialized ToolResult; candidate output is the serialized envelope, with the full MCP result byte count separately reported. These representations have different semantics. The new design intentionally uses exact selected-instance reads rather than one unscoped list, so the two-instance fixture requires three logical calls when reservation context is requested versus two for the old implementation. Do not present this as a call reduction. The new report must preserve null savings and unknown reservation coverage on missing evidence.

These are not token counts, LLM accuracy, real AWS latency, or proof of state-of-the-art performance. Such claims need a separate representative workload and an explicit evaluation method.
