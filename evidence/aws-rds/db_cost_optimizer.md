# RDS cost-review pilot — staged acceptance record

**Decision: retain unqualified.** This record documents a reviewed, mocked implementation; it is not a production promotion.

- Catalog ID: `aws-rds/db_cost_optimizer`; MCP name: `aws_rds_db_cost_optimizer`.
- Reviewed optimization head: `c5043309b28188121772fd8b166885c958a235aa`; merged as `e8b7a2940471a2a971502397089cda0bcef503a4` in [PR #2](https://github.com/gustavomhss/hugr_mcp/pull/2).
- Operator question: which explicitly selected RDS configurations warrant further FinOps review, and what evidence is absent? The report does not establish savings, actual reservation billing coverage, migration eligibility or operational impact.
- Scope: explicit local selection of at most 10 instances in one configured commercial region; optional regional reservation context, four pages and 100 records maximum. Only read-only describe operations. Explicit credentials, one SDK attempt, cooperative cancellation. No implicit account discovery or provider mutation. See [migration specification](../../packages/aws-rds/src/tools/tl_db_cost_optimizer/MIGRATION.md).

## Verified gates

[CI 48362151210](https://github.com/gustavomhss/hugr_mcp/actions/runs/48362151210) — all 17 jobs passed at the reviewed head.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install and provider/runtime typechecks | PASS | All 17 jobs, exact reviewed head |
| Original regressions retained | PASS | RDS lane, 52 tests; original handlers retained |
| Deterministic analysis and failure cases | PASS | assessment, collection and report suites |
| Explicit local configuration and bounded mocked reads | PASS (mocked) | local and collection suites |
| Canonical output and size bound | PASS | report and benchmark suites |
| SDK discovery/invocation | PASS (in-memory mocked candidate) | runtime lane, 24 tests |
| Synthetic benchmark and evidence parity | PASS (fixture only) | RDS and runtime logs, table below |
| Production CLI candidate registration / real provider operation | NOT_RUN | candidate intentionally absent from production registry; no authorized live provider fixture |
| Real client/model token and latency measurement | NOT_RUN | no representative model path or live provider run |
| Final release review | OPEN | explicit production lifecycle and provider acceptance remain outstanding |

The additional real stdio candidate tests proposed in this follow-up must be evaluated on their own exact CI head. This record does not pre-certify them.

## Benchmark evidence

| Scenario | Legacy serialized result | Previous full MCP | Normalized envelope | Normalized full MCP | Summary MCP |
| --- | ---: | ---: | ---: | ---: | ---: |
| Complete | 911 B | 7,968 B | 3,043 B | 6,476 B | 3,368 B |
| Reservation unavailable | 952 B | 9,006 B | 3,438 B | 7,298 B | 3,763 B |

Compared with the previous full MCP response, Summary saves 57.73% and 58.22% in serialized bytes. The normalized envelope remains larger than legacy text. Logical provider calls remain three versus two, for the two-instance fixture with optional reservations enabled. Both new text modes preserve identical structured evidence, one flagged instance, null savings and explicit unavailable reservation context when appropriate. No token savings, real AWS latency or SOTA claim.

## Limitations and decision

The analytical score is flag share among assessable selected observations; confidence is the assessable fraction, not a probability. Missing evidence is not zero. Resource flags refer to their original observations by ID. The legacy unsupported recommendations remain isolated in an unregistered handler. Account identity is selected by local operator credentials, not independently attested. The runtime does not expose the candidate to production. A qualified entry requires the remaining acceptance steps; no blanket promotion.
