# Cloudflare records and service continuity

These optional fields under `findings.answer` use the records already selected by the host.
All periods use Unix seconds and exclude the end. See the [actor history source](../packages/runtime/providers/cloudflare.md)
and [local example inputs](../packages/runtime/providers/tasks/cloudflare.md). Older snapshots may omit the fields.

## Which events belong in the same documentation review?

In `cloudflare_actor_history`, two references at 09:05 and 09:35 can share one gap in an
actor's records. A documented interval from 09:10 to 09:20 splits them into two reviews,
even if the audit export has no event during those ten minutes.

Each `gapReview.episodes` entry points to a zero-based `group` in `gapGroups` for one
actor and kind. Its `start` and `end` bound the uninterrupted gap in the supplied history,
clipped to history coverage. The interval can extend beyond the query. Only unique events
in the query classified as `gap` contribute to `eventCount`. Incomplete history at an
event cannot establish a gap. Empty episodes do not establish complete records.

Compare the episode count with `episodesWithoutDisputedLinks`. This second count keeps the
same events and removes every link ID with conflicting versions before grouping. A decrease
means the split depends on disputed records. Identical copies change neither count. This
comparison concerns documentation only and establishes no authorship or authorization.

## Which service notices add unique time?

In `cf_service_notice_timeline`, if two notices coincide with assigned service periods for
10 and 8 minutes with 5 in common, `durationCoverage.confirmedSeconds` is 780.
`sharedSeconds` is 300 and `exclusive` lists the 300 and 180 seconds lost by removing
each ID individually. Multiple overlapping assignments for one notice count once.
A point or unknown timestamp contributes no duration. Check `timeline` for those records.

`maximumSeconds` allows missing inventory to match all recorded notice durations. Missing
notices could fill any assigned period. When both collections are partial the ceiling is
the whole window. `longestExcluded` is the longest span outside that possible overlap,
or null if none. Coincidence alone cannot explain an interruption.

## Could observed interruptions belong to a single episode?

For `cf_observed_interruption_time`, consider two five-minute interruptions separated by
three unmonitored minutes. With complete interruption records and no other gaps,
`continuity.minimumEpisodes` is one and `bridgeSeconds` is 180. A minute of covered time
with no interruption between the two forces at least two episodes.

`longestObserved` includes covered interruptions only. `longestPossible` also admits gaps,
including gaps without any observed interruption. With incomplete interruption records the
whole window remains possible, following `windowBounds`. The minimum episode count uses
only components containing observed interruptions. The bridge total counts uncertain time
required to connect those observations, excluding leading and trailing uncertainty.
Longest spans use the earliest tie and return null when no span qualifies.

## Did enough new work finish to meet the target?

In `cf_queue_balance`, suppose four jobs were already queued, six arrived, seven finished,
one was discarded and two remained. At least three and at most six arrivals finished.
For a target of five, `reconciliation.target` is `met` and `targetFromArrivals` is
`uncertain`. Read `arrivalsCompleted` for the range. It allows any processing order.
Each unit must finish, be discarded or remain queued exactly once.

The calculation balances opening plus arrivals against completions, discards and closing.
Each missing field can range from zero to the input limit of one trillion. When `feasible`
is true, `missing` gives each field's individually attainable range across balanced ledgers.
The endpoints need not all be attainable together. A status of `met` requires every feasible
allocation to reach the target. A status of `missed` requires all to fall short.
Inferred totals leave the original ledger, assessment and signals unchanged.

When `feasible` is false, `minimumCorrection` counts the fewest units of absolute change
to known totals after allowing for every missing value. `singleFieldCorrections` lists
each individual total that could absorb the discrepancy and its nearest balancing value.
An empty list requires checking multiple totals. Arithmetic cannot identify the erroneous
record or determine when work finished.

## Collect Cloudflare records

The four selections below are examples of `sources` entries. Keep the API selector in
the host configuration, use an empty connection object and supply `CLOUDFLARE_API_TOKEN`
through the host environment. Use the narrowest read permission and account scope for
each selection. Replace the illustrative identifiers and historical timestamps with your
authorized values and periods. The MCP call still takes `{}`. The original local inputs
remain available without a token. These API paths have synthetic tests only.

### Routing notice dispatches

```json
{
  "id": "cloudflare/bgp_anomaly_investigation",
  "options": {
    "account": "shop", "service": "checkout",
    "window": { "start": 1735689600, "end": 1735693200 },
    "api": {
      "source": "notification_history", "accountId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "singlePrefixPolicies": [
        { "policyId": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "prefix": "region" }
      ]
    },
    "inventory": {
      "account": "shop", "accountId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "service": "checkout", "complete": true,
      "assignments": [
        { "prefix": "region", "active": { "start": 1735689600, "end": 1735689900 } }
      ]
    }
  }
}
```

Grant Notifications Read for the selected account. The collector reads account-wide
[notification history](https://developers.cloudflare.com/api/alerting/history/methods/list/)
for the requested period with one second of padding at the start. It retains only
in-window dispatches for selected [BGP notification policies](https://developers.cloudflare.com/api/alerting/policies/methods/get/).
Use only policies independently known to cover one prefix for the entire window.
Provide the prefix alias and dated assignments. The adapter discards message text and
destinations and hashes the normalized dispatch ID. Multiple deliveries can represent
one event. Each `sent` timestamp is a point on the notice timeline. Event onset, duration
and delivery to the recipient remain unknown, so `noticesComplete` stays false. Use
the local mode for multi-prefix policies or retained duration evidence.

The window must start within the past 30 days. The collector accepts up to 48 policies,
48 selected dispatches and eight pages of up to 50 account records. Inconsistent pages,
duplicate identities and a different alert type for a selected policy fail the read.

### HTTP monitor availability

```json
{
  "id": "cloudflare/incident_triage",
  "options": {
    "monitor": "checkout", "window": { "lastSeconds": 3600 },
    "api": {
      "source": "dex_http", "accountId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "testId": "f174e90a-fafe-4643-bbbc-4a0ed4fc8415", "interval": "minute"
    }
  }
}
```

Grant Cloudflare DEX Read. The collector reads the existing test's
[aggregate HTTP results](https://developers.cloudflare.com/api/zero-trust/dex/test-results/http/methods/get/)
for all reporting locations. It never runs a test. Use `minute` or `hour` for one hour
through 64 buckets. Relative windows end at the last whole boundary. Absolute windows
must align to the interval. Each reported availability slot needs a matching HTTP
status slot with at least one response. Only 0% and 100% count as down and up buckets.
Mixed, empty and missing observations stay gaps. A down minute means the monitor
reported zero availability for that bucket. The measurement cannot establish a continuous
outage or say which users experienced it. Completeness applies to classified buckets.

### Change in estimated queue depth

```json
{
  "id": "cloudflare/platform_incident_triage",
  "options": {
    "queue": "orders", "window": "checkpoint", "target": 90,
    "api": {
      "source": "queue_metrics", "accountId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "queueId": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    }
  }
}
```

Grant Queues Metadata Read and configure [private history](../packages/runtime/providers/history.md).
The first collection stores a baseline. Each later collection compares the latest two
[queue metrics](https://developers.cloudflare.com/api/queues/metrics/methods/get/)
readings for the same account, queue, alias and credential scope. The window uses the
collection start times. A stale baseline starts a new pair. `backlog_count` estimates
unacknowledged messages. Use `growth` as an approximate net change. Arrivals, completions,
discards and target attainment remain unknown. This mode omits exact reconciliation.
Use the local ledger when independent flow and balance measurements are available.

### Share of global HTTP requests

```json
{
  "id": "cloudflare/weekly_threat_landscape",
  "options": {
    "api": "radar_http_device_type", "series": "globalHttp", "category": "mobile",
    "previous": { "window": { "start": 1735689600, "end": 1735693201 } },
    "current": { "window": { "start": 1735696800, "end": 1735700401 } }
  }
}
```

Grant User Details Read for [Radar HTTP summaries](https://developers.cloudflare.com/api/radar/http/methods/summary/).
The fixed series measures global HTTP requests grouped by
[device type](https://developers.cloudflare.com/radar/investigate/http-requests/).
Choose `mobile`, `desktop` or `other`. Cloudflare uses an inclusive end and rounds
both query bounds down to 15 minutes. Set the exclusive host end one second after a
quarter-hour boundary, for example 01:00:01 UTC to include 01:00:00 UTC. The periods
must be equal, disjoint and already ended. The adapter checks both returned ranges,
dataset update times, percentage totals, request units, absence of annotations and
[confidence level 5](https://developers.cloudflare.com/radar/concepts/confidence-levels/).

By default only the percentage point change is available. For volume attribution,
include independent `counts` in both period objects only if they represent exactly
the same global dataset, dimension and periods. For example,
`"counts": {"category": 25, "total": 100}` agrees with 25%. A single zone's counts
cannot supply the global denominator. Absent or inconsistent counts leave
`changeOccurrences` and `volumeBridge` null.
