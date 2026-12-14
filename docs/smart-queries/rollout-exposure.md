# Did version B receive traffic outside its rollout target while latency data was missing?

In the [synthetic checkout example](../../packages/runtime/examples/rollout-exposure.json), B receives 20 of 100 requests during the second minute. The plan calls for 10% with five percentage points of tolerance. That minute has no usable latency reading. **20 B requests fall in the gap, 10 above plan.** Move the same 60-second gap to the third minute and exposure falls to zero. Total missing time and sample-weighted mean latency stay the same.

From the repository root, run the example or inspect the contracts without accessing AWS.

```sh
node packages/runtime/bin/local-decisions.mjs --query-demo rollout_exposure
node packages/runtime/bin/local-decisions.mjs --query-schema rollout_exposure
node packages/runtime/bin/local-decisions.mjs --query-execute "$PWD/packages/runtime/examples/rollout-exposure.json"
```

## Choose the evidence

For a private snapshot, use the example's version 1 structure. Bind `rollout` and `latency` to two distinct source aliases. Each source contains `diagnostic`, `scope` and the corresponding native `findings.answer` as `answer`.

| Role | Required diagnostic | Evidence used |
| --- | --- | --- |
| `rollout` | `aws_cloudwatch_rollout_share` | Paired request counts, approved targets, tolerance, optional independent total |
| `latency` | `aws_cloudwatch_window_latency` | Millisecond latency bins with positive samples, missing bins and rejected row counts |

Copy the host's `accountId`, `region`, `metric`, resolved UTC epoch `start`, `period` in seconds and `periods` into each scope. Add a reviewed `population` alias describing the same service, environment and request population. Add the rollout collector's `a`, `b` and `versionDimension` to its scope. The two versions must be distinct, mutually exclusive and together cover the intended population. Use a request Count sum and a distinct latency metric. Check these meanings and the approved schedule yourself. Imported answers alone cannot authenticate the supplied scope or prove those assumptions.

For direct read-only collection, use a separate private selection with `version: 1`, one `population` alias and a `sources` array. Supply the two [AWS diagnostic configurations](../../packages/runtime/providers/aws-metrics.md) with IDs `aws-cloudwatch/get_metric_data` and `aws-cloudwatch/get_metric_statistics`, each with its `connection` and `options`. Set the latter's `options.source` to `aws`. Keep credentials outside the file. Preview the read limit before running the second command with an authorized account.

```sh
node packages/runtime/bin/local-decisions.mjs --query-plan "$PWD/selection.json" rollout_exposure
node packages/runtime/bin/local-decisions.mjs --query-execute rollout_exposure "$PWD/selection.json"
```

Account, region, population, namespace and base dimension names and values must match. Dimension order may differ. The version dimension belongs only on the A/B split. An incompatible snapshot yields no join. Invalid row grids, contradictory deviation labels and inconsistent sample or missing-time totals fail validation. Direct collection requires compatible selections before reads.

## Interpret the result

Each input covers 1–48 consecutive half-open bins of 60–3,600 seconds in whole minutes. Each start must align to its own period. The two grids may differ. `result.evidence` records zero-based references into the original rollout `periods` array and latency `missing` and `used` arrays. The three durations per row partition its entire period. Rejected samples never establish coverage.

- A deviation is strictly beyond tolerance in either direction. Zero traffic is separate. A missing count, missing target on a nonempty pair or failed independent reconciliation leaves that comparison unresolved.
- `result.metrics.missingB`, `sampledB` and `outsideWindowB` bound B requests across confirmed deviations. Full coverage of a period assigns its entire B count once. Partial coverage assigns a range from zero to its B count. The upper bounds can overlap. No uniform arrival rate is assumed. A sampled interval establishes only that the population had at least one usable sample.
- `excessB` sums positive values of `B − (A + B) × targetB / 100` across deviations. `shortfallB` sums the negative magnitudes separately. `missingExcessB` bounds the portion of that period-level excess falling in gaps. These are request equivalents expressed as exact decimal strings with four places. They do not identify individual requests.
- `possibleMissingBUpper` also allows for unresolved comparisons and time outside latency coverage. A null upper bound means a missing B count leaves the possible exposure unknown. A positive confirmed lower bound yields `observed`. A zero possible upper bound yields `not_observed`. All other cases yield `inconclusive`.

These outcomes describe gaps in the supplied observations. A missing reading does not establish increased latency, an outage or a causal effect of the rollout.
