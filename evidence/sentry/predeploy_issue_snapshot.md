# Predeploy issue snapshot — offline-only qualification record

- Catalog ID: `sentry/pre_deploy_baseline_snapshot`; MCP name: `sentry_predeploy_issue_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and historical live name remain unqualified and unregistered.
- Reviewed analytical and isolated transport implementation: `96ea7145f499c96881b1d551551c57007ea561ea`.
- No provider calls, credential acquisition, file reads, issue contents, logs, individual owner identities, or mutation. The operator supplies authorized normalized non-sensitive observations; no independent provider provenance is established.

## Verified implementation gates

[CI 48399439823](https://github.com/gustavomhss/hugr_mcp/actions/runs/48399439823): all 18 jobs passed on the reviewed head. Sentry job 148644859975 passed 751 tests (731 previous regressions and 20 new analytical tests); runtime job 148644859941 passed 44 tests including the three new isolated Sentry stdio tests. The clean standalone installation gate passed for the previous four qualified tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation and all typechecks | PASS | Reviewed full CI |
| Original regressions retained | PASS | Original Sentry handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests for this tool |
| Provider integration and credentials | N/A | Offline scope only |
| Canonical output and tested maximum sample | PASS | 40 observations; 10,031 envelope bytes |
| Isolated SDK invocation | PASS | Real subprocess stdio, both text policies |
| Production registry and install invocation | Proposed | Requires full CI on registration head, including every registered tool in both modes |
| Synthetic benchmark | PASS | Observed bytes below |

## Measured fixture

| Representation | Serialized bytes |
| --- | ---: |
| Full MCP JSON result | 5,890 |
| Summary MCP result | 3,111 |
| Structured evidence | 2,778 |

Identical structured evidence between modes. Zero provider calls. These are serialized byte counts, not model token savings or live-provider comparisons.

## Review disposition

The count basis is distinct unresolved issues within operator-attested disjoint project scopes. Partial counts are lower bounds, never exact totals. A complete-scope sum requires all rows complete; the score denominator is complete rows only. No release approval, security, or deployment causality claim.

Accept the bounded offline semantics subject to green full CI on the registration change. The source-checkout standalone remains local-only; no live Sentry integration or distributed package release is certified. No other tool is promoted.
