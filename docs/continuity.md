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
