# AWS metrics and logs for experimental decisions

See [host options, matching MCP queries and simulated AWS responses](./aws-metrics.examples.mjs).
The [four short tasks](./aws-metrics.tasks.mjs) use `bindScope: true` with the
options below. Send `{}` for the latest alarm, change-centered logs or latest
EC2 grid, and only `{"proposed":70,"floor":100}` for the Lambda proposal.
All four use the startup snapshot. Restart to refresh.
Use the host's verified AWS account and region, a non-sensitive `scopeAlias`, and Unix seconds.
Replace all fixture times with the intended observation window. Use only public-safe aliases and
classification labels. Pagination stops on a terminal page, rejects cycles and fails after 12
pages or the shared read budget. All coverage refers to the AWS observations available at
collection time. Delayed ingestion, retention and concurrent changes can affect results.

## aws-cloudwatch/alarm_triage — partial

Grant [cloudwatch:DescribeAlarms](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_DescribeAlarms.html),
[cloudwatch:DescribeAlarmHistory](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_DescribeAlarmHistory.html)
and [cloudwatch:GetMetricStatistics](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_GetMetricStatistics.html).
Set `alarmName`, `alarmAlias`, `transitionAt` (the [StateUpdate history](https://docs.aws.amazon.com/cli/latest/reference/cloudwatch/describe-alarm-history.html)
timestamp truncated to seconds) or `"latest"`. Use one alarm incarnation.

- Omit `evaluationEnd` or set it to `"from_history"` to use the selected transition's
  [single-metric state reason data](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-actions.html).
  This reads AWS history directly from the first session. It requires version 1.0
  `newState.stateReasonData` with all N timestamped, contiguous `evaluatedDatapoints`
  beginning at `startDate`, matching chronological `recentDatapoints`, statistic, threshold
  and period. The exclusive end is the final explicit slot start plus one period.
  The query must follow or coincide with that end and precede or coincide with the transition.
  A subset of triggering points or a transition timestamp alone leaves the window unknown.
  Conflicting metric aggregates abort collection. No local sampling history is needed.
- Alternatively, supply an independently confirmed exclusive minute boundary in Unix seconds.
  Only `evaluationEnd` can be imported via `source.evidence.fields` from a record for this
  exact alarm and transition. Use this when AWS omits detailed evaluation points. Keep
  `transitionAt`, `alarmName`, `alarmAlias` and `scopeAlias` in host configuration.

To select the latest transition observed at startup, use these host options.

```json
{"scopeAlias":"west","alarmAlias":"load","alarmName":"DemoCPU","transitionAt":"latest"}
```

When present, the alarm ARN must match the account, region and name.
The collector reads [StateTransitionedTimestamp](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_MetricAlarm.html)
and requires exactly one state change in that second with the same destination as
`StateValue`. Missing, stale, ambiguous or conflicting transitions abort collection.
The MCP query uses the resolved Unix second fixed in its schema. This mode cannot
use a manually confirmed evaluation end. Incomplete reason data still leaves the
evaluation window unknown.

The current
[metric alarm](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_MetricAlarm.html)
must predate the transition unless earlier rules are supplied below. Supports an explicit unit, basic statistic, single metric,
minute-multiple periods, up to 12 slots in the past 14 days. Unresolved revisions, unsupported
rules and incomplete grids leave the comparison unresolved. History covers only the selected
second, with a 12-item bound including boundary records. This compares observed aggregates
against the configured threshold and does not reproduce AWS evaluation internals.

Use the AWS unit spelling in both current and historical rules. For example,
a `Bytes/Second` alarm requests `Bytes/Second` and requires that unit on every
returned point. The local series uses `BytesPerSecond` without rescaling values.

### Would a nearby threshold have changed the alarm?

With complete, conflict-free observations, `sensitivity` evaluates the same
M-of-N rule twice. Read `missingAsWithin` and `missingAsBreach` as alternative
assumptions about absent periods. Compare the reported `pivot` to any candidate
threshold using the exact `comparison` operator. The result is whether the
rule would be met at that threshold. `pivotEnds` identifies all tied periods
in UTC seconds. When missing periods determine the result at every threshold,
`fixedByMissing` is true and the pivot is null.

For a 2-of-3 rule above 100 ms, observations of 120 and 90 ms plus one missing
period give pivots of 90 and 120 ms. At 100 ms the rule depends on how the gap
is treated. At 120 ms neither scenario breaches a strict greater-than rule.
The original agreement still requires evidence of the actual missing policy
when the scenarios differ. No rule is modified.

### An earlier version of the same alarm

When the rule changed after the transition, add this host option. Supply up to eight closed, whole-second revisions from a trusted history of that single alarm incarnation. The host certifies the creation time, alias and completeness. A reused name or ARN alone cannot certify continuity.

```json
{"revisionHistory":{
  "accountId":"123456789012","region":"us-east-1","alarmAlias":"load","alarmName":"DemoCPU",
  "createdAt":1699998600,"currentUpdatedAt":1699999700,"complete":true,
  "revisions":[{
    "revision":"previous","effectiveFrom":1699998600,"effectiveUntil":1699999700,
    "Namespace":"AWS/EC2","MetricName":"CPUUtilization","Statistic":"Average","Unit":"Percent",
    "Dimensions":[{"Name":"InstanceId","Value":"i-12345678"}],
    "Period":60,"EvaluationPeriods":2,"DatapointsToAlarm":2,"Threshold":75,
    "ComparisonOperator":"GreaterThanThreshold","TreatMissingData":"missing"
  }]
}}
```

The current ARN and configuration update second must match AWS. The old namespace, metric and dimension set must match the current alarm. The transition must fall inside exactly one revision, including its start and excluding its end. Missing, incomplete or conflicting histories leave agreement unknown. The same evaluation and independent metric checks apply to the selected version.

## aws-cloudwatch/log_error_investigation — direct, structured errors

For a repeated signature, `repeatTiming` gives the first, second and last event times after the change and the largest gap between consecutive events in seconds. A same-second repeat followed by a later return differs from one burst. Distinct event IDs count separately. A gap in after-window coverage suppresses timing. A gap only before the change leaves timing available while novelty stays unknown.

For local exports, `distinctAfterAliases` counts distinct order aliases per operation and error code after the change. One order can appear in several groups. The count is null for incomplete coverage of that window or a missing alias. The direct collector omits order identifiers, so any group with matching events after the change has a null count in that mode.

Grant [logs:FilterLogEvents](https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_FilterLogEvents.html)
on one service-specific `logGroupName`. To compare errors around a known change,
give its Unix second and the number of seconds on each side (1–43,200).

```json
{"scopeAlias":"west","service":"shop","logGroupName":"/demo/shop","changeAt":1699999560,"secondsPerWindow":60}
```

This fixes the change time, defaults both label lists to `"aliases"`, and
rejects an unfinished second window before reading logs. The change second
belongs to the second window. You must identify the change independently.

For a flexible comparison set `service`, inclusive `start`, exclusive `end` (up to
24 hours within retained history), `codes` and `operations` allowlists. The query's `changeAt`
should be inside this interval. Only original JSON events with top-level `level` equal to
`ERROR` qualify. At most 40 matches. Missing or unapproved `code` or `operation` values
remain unresolved. No unmasking, raw messages or AWS event IDs in the decision.
Coverage describes matching records in this log group, independent of emission or delivery gaps.

For an unfamiliar service, set either or both allowlists to `"aliases"` to group
all structurally valid observed labels in that field without publishing them.
For example, `{"codes":"aliases","operations":["save"]}` keeps the approved
operation readable. Within one snapshot, the first distinct code receives
`code1`, the next `code2`, and so on. Codes are case-sensitive. Operations
receive `op1`, `op2` and so on after folding ASCII case, as in the analyzer.
Invalid and missing values stay unresolved. These aliases show recurrence and
example event positions only. Use explicit lists for stable names across sessions.

### Rates by operation

For change-centered windows, add independent counts of operation attempts. Use the same service, population and exact window boundaries. Each failing attempt should emit one matching error. Supply up to 40 operations using the original labels before aliasing.

```json
{"traffic":{"accountId":"123456789012","region":"us-east-1","service":"shop",
  "start":1699999500,"changeAt":1699999560,"end":1699999620,
  "rows":[{"operation":"save","before":100,"after":1000,"complete":true}]}}
```

The report sums all codes per observed operation and compares percentages in percentage points. Zero or null volumes, incomplete coverage and errors exceeding attempts suppress rates while preserving recurrence counts. The comparison cannot establish a cause.

## aws-ec2/instance_health_triage — direct, selected instances

Grant [cloudwatch:GetMetricStatistics](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_GetMetricStatistics.html).
Set `group`, `instances` (1–6 unique name/alias pairs with instance IDs as names), aligned
`start`, `periods` (1–12 minutes within the last 14 days) and `checks`. The [EC2 metrics](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/viewing_metrics_with_cloudwatch.html)
use the maximum of StatusCheckFailed_System (system), StatusCheckFailed_Instance (guest)
and StatusCheckFailed_AttachedEBS (storage). A published [status check](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/monitoring-system-instance-status-check.html)
represents a running sample. Missing checks remain gaps, including unsupported storage checks.
To select instances by a current tag, replace `instances` with `instanceTag`
and grant [ec2:DescribeInstances](https://docs.aws.amazon.com/cli/latest/reference/ec2/describe-instances.html)
only where the host may inspect all matching metadata.

```json
{"scopeAlias":"west","group":"api","instanceTag":{"key":"Service","value":"orders"},"start":"latest","periods":2,"checks":["system"]}
```

With either selection, `"start":"latest"` fixes the full query to the last
`periods` closed minutes at startup. An unpublished final sample stays missing.
Use an explicit aligned Unix second to query subranges of a historical grid.

Use an exact, case-sensitive tag without wildcards. The collector verifies the
reservation owner, tag and unique instance IDs across pages before requesting
metrics. More than six instances or an identity mismatch aborts collection.
Zero matches yields an empty group. Current matching instances enter the
selection regardless of state, including recently terminated instances AWS may
still return. This selection cannot reconstruct lifecycle or past tag membership.
Aliases `node1` through `node6` follow ascending instance ID order within the
snapshot. Use explicit IDs and aliases for a stable membership across sessions.

Use `fleetPeak` to distinguish simultaneous failures from failures on different minutes. It names the instances at the first largest observed failure set, counting each instance once across checks. With no observed failures, `firstAt` is null. The upper bound `possiblePeak` includes unresolved samples in each slot and excludes stopped and out-of-group instances. It stays null for a partial or unavailable export. These are sampled checks only.

### Historical membership

For lists and current tags, `selectedAt` records the collection clock. To reconstruct an authorized group, replace the list or tag with an `inventory` covering the entire requested grid. This example uses three periods starting at 1699999440.

```json
{"inventory":{"accountId":"123456789012","region":"us-east-1","group":"api",
  "start":1699999440,"end":1699999620,"selectedAt":1699999621,"complete":true,
  "members":[
    {"name":"i-12345678","alias":"A","intervals":[{"start":1699999440,"end":1699999560}]},
    {"name":"i-abcdef12","alias":"B","intervals":[{"start":1699999560,"end":1699999620}]}
  ]}}
```

Use a complete inventory prepared between the end of the grid and collection. List up to six unique instances with 1–6 ordered, disjoint, minute-aligned half-open intervals each. Only member intervals are requested, with at most 30 interval and check combinations. An `outside_group` slot breaks a run and never implies recovery or a missing metric.

## aws-lambda/concurrency_capacity_planner — direct, bounded regional inventory

Grant [lambda:GetAccountSettings](https://docs.aws.amazon.com/lambda/latest/api/API_GetAccountSettings.html),
[lambda:ListFunctions](https://docs.aws.amazon.com/lambda/latest/api/API_ListFunctions.html)
and [lambda:GetFunctionConcurrency](https://docs.aws.amazon.com/lambda/latest/api/API_GetFunctionConcurrency.html).
Provide `functions` as unique name/alias pairs for all regional functions (1–26).
Regional listing reads function metadata, including potentially sensitive configuration.
Before reading any reservation, the collector checks every returned `FunctionArn`
against the configured account, region and listed name. An explicit list permits
omitted ARNs. A conflicting or malformed ARN aborts collection.
Only approved aliases and reservation counts enter the decision. The list must match
the aliases' names and account function count. Mismatch yields incomplete coverage,
more than 64 listed functions fails collection. An empty successful reservation read
means unconfigured, zero remains zero. The analyzer requires the totals to reconcile.
These sequential reads provide reserved-only arithmetic, without a transactional snapshot,
forecast, provisioned concurrency analysis or approval to change capacity.

### How close is the proposal to a feasible reservation?

After accounting reconciles, `alternatives.maxReplacement` is the largest total
reservation that preserves the floor with all peers unchanged. Zero is a
feasible numeric ceiling. Null means even zero would leave `gapAtZero` slots
missing. `quotaIncreaseForProposal` is the minimum extra regional capacity
needed to keep the proposal and all peers fixed.

Alternatively, `minimumPeersToCover` counts the fewest other functions whose
entire reservations could arithmetically cover the shortfall. Null means even
all peers combined would be insufficient. This is a lower bound assuming
freely transferable slots. It says nothing about spare demand or service
safety. In the demo, only 60 slots fit, while a proposal of 70 would need
10 extra slots. The tool never changes a reservation.

### Check a single Lambda proposal without maintaining a function list

For a region where the host may inspect **every** reservation, replace the entire `functions` array with `regionalTarget`. The existing account and region settings still apply.

```json
{"scopeAlias":"west","regionalTarget":{"name":"demo-orders"}}
```

The MCP query `{"functionAlias":"target","proposed":70,"floor":100}` asks whether replacing this function's reservation leaves 100 slots free. Only the target alias is queryable. It defaults to `target` unless you supply `regionalTarget.alias`. The host verifies the STS account and checks each listed function ARN against that account, region and name. If the target is absent, the decision stays unknown and no reservations are read. Otherwise the host reads all reservations to reconcile the total. Peer names stay outside the normalized observations. Inconsistent totals produce an unknown decision. In this direct mode, more than 26 functions, a malformed identity or exceeding the request budget aborts the collection. Use the explicit list when only specific functions may be inspected.

### Regional batches for up to 64 functions

With `regionalTarget`, add `reservationBatches` from a trusted regional export to keep reads bounded. Use up to eight batches of 1–26 distinct function records, totaling at most 64. Each batch carries the same export timestamp. This small example shows the shape.

```json
{"reservationBatches":{"accountId":"123456789012","region":"us-east-1","capturedAt":1700000000,
  "quota":500,"unreserved":120,"functionCount":2,
  "batches":[
    {"capturedAt":1700000000,"rows":[{"name":"demo-orders","reserved":40}]},
    {"capturedAt":1700000000,"rows":[{"name":"demo-ship","reserved":340}]}
  ]}}
```

Use `"unconfigured"` for an observed empty reservation. Omit unknown rows. Supply one regional capture at most 300 seconds old. The collector verifies names and ARNs, rereads the target reservation if present, then verifies inventory and account settings again. Missing or duplicate rows, mixed captures, observed changes and unreconciled balances leave the decision unknown. The host attests the peer amounts. Offset changes between peers may remain undetected. Use a fresh collection for a new proposal because replay preserves the original capture.
