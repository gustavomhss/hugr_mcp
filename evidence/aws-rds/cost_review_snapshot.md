# RDS cost review — offline-only qualification record

- Catalog ID: `aws-rds/db_cost_optimizer`; MCP name: `aws_rds_cost_review_snapshot`.
- Scope: **offline_snapshot** only. The original live name `aws_rds_db_cost_optimizer`, live handler, staged collector and SDK session remain unqualified and unregistered. See [separate staged live record](db_cost_optimizer.md).
- Reviewed analytical and isolated transport head: `f75e7e9764eb61e8378918d2c2bf147fcfa9411d`.
- The operator supplies normalized, non-sensitive selected configuration aliases and optional reservation observations. No AWS calls, credentials, resource lookup, file reads or mutation. No independent provider provenance.
- The offline publication proposal groups flags by zero-based index into the sorted instance records, retaining every rule and source observation. It changes no live analytical rules. The RDS SDK is retained only for development and original regression tests.

## Observed implementation evidence

[CI 48408438077](https://github.com/gustavomhss/hugr_mcp/actions/runs/48408438077): all 18 jobs passed. RDS job 148677185381 passed 62 tests (52 prior regressions and 10 offline analytical tests); runtime job 148677185460 passed 53 tests including three new isolated offline stdio tests. Production-only installation passed for the previous ten registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation and typechecks | PASS | Reviewed full CI |
| Original live regressions | PASS | Original handlers and analytical rules retained |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests on reviewed candidate head |
| Provider integration and credentials | N/A | Offline scope only |
| Tested candidate sample bound | PASS | 24 instances and 24 reservations; 7,357 input bytes, 15,589 envelope bytes |
| Isolated SDK invocation | PASS | Actual child processes, both text policies |
| Normalized output and distinct-class boundary | Proposed | Registration CI must pass evidence reconstruction and maximum-cardinality fixtures |
| Production registration and install invocation | Proposed | Full registration CI, including every qualified tool in both modes |

The reviewed candidate fixture produced 7,904 bytes of full MCP JSON and 4,108 bytes in Summary, with 3,745 structured bytes and zero provider calls. Both modes preserved identical structured evidence. These measurements precede the proposed grouped-reference normalization; the registration head must measure it independently. They are serialized bytes, not token counts, actual billing savings or live-provider performance.

## Review disposition

Only selected configurations can contribute observations. Score is the flagged share among fully assessable selected instances, and coverage is assessable / selected. Partial metadata can contribute a review flag but not enter the denominator. A missing denominator produces an explicit insufficient-evidence result. Optional reservations remain separate, and incomplete context produces unknown exact-class unit counts. Unit counts do not establish actual reservation coverage. No savings, utilization, migration feasibility or operational impact is inferred.

Accept the bounded offline semantics subject to complete green registration CI, including the grouped-reference contract, maximum supported distinct-class fixture, production CLI and clean installation. No other tool or live integration is promoted.
