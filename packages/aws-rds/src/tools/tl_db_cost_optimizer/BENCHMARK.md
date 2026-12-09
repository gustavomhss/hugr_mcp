# RDS cost-review pilot benchmark

This is a deterministic synthetic regression comparison of the original handler against the staged scoped report, not a production performance claim.

Run from the checkout: `pnpm --filter @hugr/aws-rds exec vitest run src/tools/tl_db_cost_optimizer/benchmark.test.ts`.

Two fixed scenarios: complete fixture observations and unavailable optional reservation context. Both use the same two synthetic instances and a single simulated reservation. No credentials, external network requests or real customer data.

The test prints `HUGR_RDS_PILOT_BENCHMARK` JSON with actual serialized UTF-8 byte counts, logical provider calls, and evidence outcomes. The legacy output is the serialized ToolResult; candidate output is the serialized envelope, with the full MCP result byte count separately reported. These representations have different semantics. The new design intentionally uses exact selected-instance reads rather than one unscoped list, so the two-instance fixture requires three logical calls when reservation context is requested versus two for the old implementation. Do not present this as a call reduction. The new report must preserve null savings and unknown reservation coverage on missing evidence.

These are not token counts, LLM accuracy, real AWS latency, or proof of state-of-the-art performance. Such claims need a separate representative workload and an explicit evaluation method.

## Recorded baseline — 2026-12-09

[Green CI 48340949068](https://github.com/gustavomhss/hugr_mcp/actions/runs/48340949068), commit `0bf28bdf1c72b5e106c835ba177fa6047b4c3529`:

| Scenario | Legacy serialized bytes | Candidate envelope bytes | Candidate full MCP result bytes | Logical provider calls (legacy / candidate) |
| --- | ---: | ---: | ---: | ---: |
| Complete | 911 | 3,776 | 7,968 | 2 / 3 |
| Reservation unavailable | 952 | 4,278 | 9,006 | 2 / 3 |

Both scenarios observed two assessable selected instances and one flagged instance, with no supported savings estimate. Missing reservation context remained unavailable rather than zero. The larger output and higher logical call count are measured tradeoffs, not efficiency improvements. The runtime's optional summary text policy addresses duplicated transport representation, not the underlying envelope size or token/agent accuracy. The candidate remains unqualified pending review.

## Compact-envelope follow-up

The qualification PR normalizes flag references and repeated limitation text. The benchmark compares each new envelope to the recorded candidate baseline above and fails if it is not smaller. It also checks every flag resolves to its source observation and preserves the previous semantic assertions. Record the observed result from CI before promoting the candidate.

### Observed normalized results

See [CI 48362151210](https://github.com/gustavomhss/hugr_mcp/actions/runs/48362151210), reviewed head `c5043309b28188121772fd8b166885c958a235aa`, all 17 jobs passed.

| Scenario | Normalized envelope | Full MCP | Summary MCP |
| --- | ---: | ---: | ---: |
| Complete | 3,043 B | 6,476 B | 3,368 B |
| Reservation unavailable | 3,438 B | 7,298 B | 3,763 B |

Full structured evidence is identical across both text modes. Relative to the first full MCP candidate, Summary reduces bytes by 57.73% and 58.22%, respectively. These are not token counts. See the [staged acceptance record](../../../../../evidence/aws-rds/db_cost_optimizer.md).
