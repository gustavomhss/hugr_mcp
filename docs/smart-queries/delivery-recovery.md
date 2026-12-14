# Did webhook delivery recover?

A receiver reports that delayed responses fell from 10% to 8% among completed deliveries. In the recent period only 50 of 100 deliveries completed within 100 seconds. Four were late. **54 of 100 missed the ten-second deadline.** Whether that is a recovery depends on what happened to the earlier cohort.

| History | Earlier delayed / completed | Earlier unresolved | Recent delayed / completed | Recent unresolved | Deadline misses among all starts | Change |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 10 / 100 | 0 | 4 / 50 | 50 | 10% → 54% | +44 percentage points |
| B | 4 / 40 | 60 | 4 / 50 | 50 | 64% → 54% | −10 percentage points |

The [regression test](../../packages/runtime/providers/delivery-recovery.test.mjs) runs both histories. The `delivery_recovery` analysis also traces each delivery through its consumer queue. HTTP success and a consumer acknowledgment are separate observations. A consumer can finish work even when the sender sees a failure.

## Run the small example

From the source checkout with the runtime dependencies installed, use the [synthetic case](../../packages/runtime/examples/delivery-recovery.json).

```sh
cd packages/runtime
node bin/local-decisions.mjs --query-demo delivery_recovery
node bin/local-decisions.mjs --query-schema delivery_recovery
node bin/local-decisions.mjs --query-execute "$PWD/examples/delivery-recovery.json"
```

The demo uses three starts in each period. One earlier delivery recovered on retry after the deadline. Two recent deliveries missed it. One reached the queue with no acknowledgment by follow-up. The other had only a failed HTTP attempt. See `result.metrics.recent.deadlineMissesAtFollowUp` and `examples`. For an MCP session, use `--query-serve` with the absolute case path and call `sq_delivery_recovery` with `{}`.

## Prepare the two host sources

Use version 1, analysis `delivery_recovery` and distinct source aliases in `bindings`. Supply only authorized local records. The analysis reads no provider API, accepts no credentials and performs no remediation. Keep the input file private. Use Unix seconds throughout and synchronize the clocks.

* **Delivery** (`delivery` bound to `receiver` in the demo) requires `account` and `queue` aliases plus `options` in the [Stripe webhook delivery format](../../packages/runtime/providers/tasks/stripe.md). Set the destination, live mode, duration, follow-up, delay threshold, completeness and watermark. Supply at most 1,000 attempts including failures. Explicit `attempts` use `baselineStart`, stable delivery aliases, a shared `started` per delivery, response time `at` and boolean `success`. Alternatively, `httpLog` uses event IDs, `created`, `at`, HTTP status and `livemode`. The collector infers the baseline start as `completeThrough - followUp - 2 * duration`. Any 2xx response counts as success.
* **Optional delivery fields** include `starts`, the complete list of up to 1,000 unique `{delivery, started}` records in both periods for the selected destination. Include deliveries with no attempts. Every in-window attempt must agree with this ledger. Without it, only deliveries represented by an attempt are visible. Supply `attemptIds` in input row order to distinguish simultaneous attempts. Repeated IDs must agree within the selected destination. Without IDs the analysis collapses identical observations and flags that limitation.
* **Consumer** (`consumer` bound to `worker`) requires matching `account`, `queue`, `live` and `destination`. Declare the inclusive coverage interval `from` through `completeThrough`, a boolean `complete` and up to 4,000 `events`. Each row has `destination`, `delivery`, `job`, `at` and a `stage` of `queued` or `ack`. Use the exact delivery alias or native event ID from the receiver. Assign a distinct queue job alias to each processing attempt. An acknowledgment refers to its own enqueue. Each job has at most one timestamp per stage. Repeated identical events collapse.

Aliases start with an ASCII letter and contain up to 24 letters, digits or hyphens. Avoid placeholders such as `unknown` or `missing`. The HTTP-log variant also accepts Stripe event IDs as delivery keys. Findings expose zero-based row references in place of identity values.

## Read the result

The baseline and recent cohorts are adjacent, equal-duration intervals including their start and excluding their end. Each delivery stays in its start cohort through all retries. The HTTP watermark must cover both windows plus follow-up. Follow-up must exceed the delay threshold. Observations exactly at either limit count. A delivery seen only after follow-up still contributes a start. Events after follow-up cannot repair the measured result.

* `missedShare` is (delayed first successes + unresolved deliveries) divided by all starts. `result.outcome` is `observed` when this share rises, `not_observed` for a tie or reduction, and `inconclusive` for incomplete delivery history, an empty cohort or mismatched scope. `httpMisses` gives the direction and percentage point change. `conditionalDelay` separately compares delayed shares among completions. Zero denominators give null rates.
* `atDeadline` and `atFollowUp` count the furthest observed stage for each delivery. `deadlineMissesAtFollowUp` restricts the latter to HTTP deadline misses. `ackMisses` measures the share of all starts without a consumer acknowledgment by the deadline. Any valid acknowledged job counts once for its delivery. `multipleJobs` flags deliveries with more than one job. A tied failure and success cannot alone establish retry recovery.
* `examples` samples one delivery per final stage, prioritizing deadline misses. `startRow` and `attemptRow` point to the starts list and a source attempt. Attempt points reference `attempts` or `httpLog`. Queue points reference `events`. `firstQueued` records the first enqueue. `queued` identifies the job for the earliest acknowledgment, or the first enqueue if none was acknowledged. Elapsed times start at the delivery start. `omitted` counts unsampled deliveries. All deliveries contribute to the aggregate counts.

## Coverage and interpretation

Set `complete` to false on a source if records could be missing, including upstream failures absent from receiver logs or truncated exports. Coverage and clock accuracy are host assertions. Incomplete delivery history retains observed counts and withholds the deadline comparison. Incomplete consumer coverage preserves positive observations and the independent HTTP comparison. Uncovered deliveries or conflicting job histories suppress the acknowledgment trend. Invalid job chronology includes acknowledgments before enqueue, missing enqueues and job identity collisions across joined deliveries.

Inspect `coverage` and `gaps` before drawing conclusions. Mismatched scope disables correlation. Other destinations, unmatched events and post-horizon observations are counted separately. Unknown stages indicate insufficient evidence. The last observed stage can guide investigation but cannot establish a cause, prove loss or guarantee that a business operation completed.
