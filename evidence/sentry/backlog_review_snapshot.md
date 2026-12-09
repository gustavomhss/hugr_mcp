# Backlog review snapshot — offline-only qualification record

- Catalog ID: `sentry/error_backlog_overview`; MCP name: `sentry_backlog_review_snapshot`.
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
| Canonical output and tested maximum sample | PASS | 40 observations; 13,132 envelope bytes |
| Isolated SDK invocation | PASS | Real subprocess stdio, both text policies |
| Production registry and install invocation | Proposed | Requires full CI on registration head, including every registered tool in both modes |
| Synthetic benchmark | PASS | Observed bytes below |

## Measured fixture

| Representation | Serialized bytes |
| --- | ---: |
| Full MCP JSON result | 5,898 |
| Summary MCP result | 3,110 |
| Structured evidence | 2,775 |

Identical structured evidence between modes. Zero provider calls. These are serialized byte counts, not model token savings or live-provider comparisons.

## Review disposition

Staleness uses exact elapsed seconds at an explicit cutoff. Unknown ownership is not unassigned; missing last-seen time is not fresh. A row must have both metadata observations to enter the score denominator. Partial sample status remains explicit regardless of metadata coverage. Empty or unassessable samples return a fixed insufficient-evidence MCP error; no fake healthy score. No issue content, individual identity or incident risk claim.

Accept the bounded offline semantics subject to green full CI on the registration change. The source-checkout standalone remains local-only; no live Sentry integration or distributed package release is certified. No other tool is promoted.
