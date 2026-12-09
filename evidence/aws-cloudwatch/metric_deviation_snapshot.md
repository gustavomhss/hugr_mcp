# Metric deviation snapshot — offline-only qualification record

- Catalog ID: `aws-cloudwatch/metric_anomaly_check`; MCP name: `aws_cloudwatch_metric_deviation_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and historical live name remain unqualified and unregistered.
- Reviewed analytical and isolated transport implementation: `69e4786b074276af2a284ca5de80e67ebf531042`.
- No AWS API calls, provider discovery, credentials, log data, file reads, or mutation. The operator supplies normalized non-sensitive aliases and metric observations and attests the common measurement basis. No independent provider provenance is established.
- The production registration proposal moves the two AWS CloudWatch SDK clients to the private provider workspace's development dependencies; all original live-handler regression tests remain in the full development install.

## Verified implementation gates

[CI 48404314738](https://github.com/gustavomhss/hugr_mcp/actions/runs/48404314738): all 18 jobs passed on the reviewed head. CloudWatch job 148662342450 passed 43 tests (23 prior regressions and 20 new analytical tests); runtime job 148662342402 passed 50 tests including three isolated CloudWatch stdio tests. The production-only installation gate passed for the previous eight registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation and typechecks | PASS | Full reviewed CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests for this tool |
| Provider integration and credentials | N/A | Offline scope only |
| Canonical output and tested maximum sample | PASS | 90 slots; 2,516 input bytes, 5,455 envelope bytes |
| Isolated SDK invocation | PASS | Actual child process stdio in both text policies |
| Production registration and install invocation | Proposed | Full CI required on registration head, including every qualified tool in both modes |
| Synthetic benchmark | PASS | Observed serialized sizes below |

## Measured fixture

| Representation | Serialized bytes |
| --- | ---: |
| Full MCP JSON result | 6,654 |
| Summary MCP result | 3,508 |
| Structured evidence | 3,148 |

Identical structured evidence between modes. Zero provider calls. These are serialized byte counts, not model token savings, live-provider performance or comparisons against the legacy live handlers.

## Review disposition

Baseline and recent windows are adjacent, non-overlapping and use the same supplied statistic and period. Minimum sample counts and 80% coverage in both windows are required. Flat or numerically unresolved baselines remain unscorable. The historical mean/deviation band is descriptive, not a calibrated significance test, forecast or anomaly probability. The score is the observed recent outside-band fraction. No cause or health assertion.

Accept the bounded offline semantics subject to green full CI on the registration change. No live CloudWatch integration or distributed package release is certified. No other tool is promoted.
