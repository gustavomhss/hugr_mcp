# AWS operational comparisons

Use the [experimental launcher](../README.md) and select one authorized AWS account and region. The host binds options before MCP discovery. Each client invocation takes `{}`. See [example selections and expected answers](aws-metrics.examples.mjs). Run a synthetic scenario from the repository root with

```sh
node packages/runtime/test/provider-tasks.mjs aws_cloudwatch_rollout_share
```

AWS mode uses the host's AWS CLI credentials, verifies the account with STS GetCallerIdentity, and requires the read permissions below. Local export and packet modes retain the account and region for comparison without contacting AWS. Use non-sensitive identifiers. Never place secrets or personal data in options or evidence. AWS resource IDs and approved IAM action names can appear in findings. Provider errors, ambiguous pagination, more than eight pages per call sequence and oversized answers fail collection. An empty set of observations cannot establish normal service.

## CloudWatch

Use Unix seconds and half-open windows. Metric windows start on a period boundary within 14 days of collection and span up to 48 closed periods of 60 to 3,600 seconds, in whole minutes. Supply `metric` with `Namespace`, `MetricName` and the exact `Dimensions` array of name/value pairs using AWS casing.

- **aws_cloudwatch_select_recurring_errors** uses [logs:FilterLogEvents](https://docs.aws.amazon.com/cli/latest/reference/logs/filter-log-events.html) for one group and filter across up to 24 hours. Up to 64 unique stream/event ID pairs are assigned local ordinals with one-based page references. Duplicate identities with conflicting contents fail. Selected events group by trimmed JSON `code` and `operation`. Severity comes from `severity` or `level` in ascending order debug, info, warn, error, fatal. Missing severity or a missing required signature stays pending. Only the filtered window informs recurrence. Messages and stream names stay out of findings.
- **aws_cloudwatch_rollout_share** uses [cloudwatch:GetMetricData](https://docs.aws.amazon.com/cli/latest/reference/cloudwatch/get-metric-data.html) for two Count sums differing only by version dimension. Confirm that A and B partition the same traffic. Supply an increasing `schedule` of period starts and B targets, with targets and tolerance in percentage points to two decimals. The latest applicable target holds until changed. A 20% share against a 10% target is +10 points. Only an absolute difference strictly over tolerance counts. Missing pairs, zero traffic and no applicable target remain distinct.

  Set `reconcileTotal: true` only when an independent Count sum for the same traffic is published under the same metric and base dimensions without the version dimension. This requests the third series in the same call, on the same grid. `shareB`, `status` and `deviations` always describe the pair. Each period adds `reconciliation`, with `total`, signed `unaccounted` (total minus A and B) and `globalStatus`. A missing value or any difference makes the global result inconclusive. For A = 90 and B = 10, both 100 and 125 give a 10% pair share. Only 100 supports a global comparison. Equal volumes alone cannot verify the source population.
  The optional `exposure` models whole requests at fixed volume per period.
  `moveToB` and `moveFromB` are the fewest reassignments to reach the tolerance
  band, summed separately so opposite deviations never cancel. For 20 of 100
  requests at a 10% target with ±5 percentage points allowed, five would need
  to move away from B. `largestAt` lists all timestamps tied for the largest
  positive move. `basis: "reconciled"` excludes periods without an exact total
  match. Otherwise only the observed pair is modeled. Gaps, missing targets and
  zero traffic also increment `excludedPeriods`. `infeasibleAt` separately lists
  periods where no whole-request allocation fits, such as 20% of three requests
  with zero tolerance. Neither group contributes to `comparableTraffic` or moves.
  These estimates describe past exposure and never reroute traffic.

- **aws_cloudwatch_window_latency** with `source: "aws"` uses [cloudwatch:GetMetricStatistics](https://docs.aws.amazon.com/cli/latest/reference/cloudwatch/get-metric-statistics.html) for Average and SampleCount in milliseconds. With `source: "export"` supply up to 96 `rows` containing `accountId`, `region`, `metric`, `period`, `at`, `unit`, `average`, and `samples`. Only matching Milliseconds rows with positive integer counts and nonnegative averages contribute. Rejections identify one-based row numbers. Duplicate eligible periods discard both readings. The weighted mean is null without usable samples. Missing seconds measure whole unobserved periods.
- **aws_cloudwatch_compare_reference_bands** uses the same GetMetricStatistics permission. Supply 2–24 recent periods and 2–6 ordered, disjoint earlier `equivalentStarts` chosen from the operational calendar. Each recent average is compared with the preceding window's minimum and maximum and separately with the range across corresponding historical offsets. An incomplete reference leaves that comparison unknown. Calendar equivalence is operator supplied. These bounds are descriptive.

## EC2

Both migration and placement plans carry `accountId`, `region`, `revision`, `effectiveAt` and exclusive `expiresAt`. The host rejects expired, future or out-of-scope plans. Observations represent collection time. They cannot establish when a mapping changed.

- **aws_ec2_migration_bindings** uses [ec2:DescribeAddresses](https://docs.aws.amazon.com/cli/latest/reference/ec2/describe-addresses.html) filtered to at most 24 approved allocation IDs. Missing rows, duplicates and unconfirmed interface targets remain separate from known differences.
- **aws_ec2_deployment_constraints** uses [ec2:DescribeNetworkInterfaces](https://docs.aws.amazon.com/cli/latest/reference/ec2/describe-network-interfaces.html) filtered by planned interfaces. Up to four named rules each generate all pairs from 2–6 interfaces. Compare same or distinct SubnetId, VpcId or AvailabilityZone. A comparison requires two uniquely observed identities.
- **aws_ec2_review_ingress_cases** with `source: "aws"` uses DescribeNetworkInterfaces and [ec2:DescribeSecurityGroups](https://docs.aws.amazon.com/cli/latest/reference/ec2/describe-security-groups.html) for groups on one interface. With `source: "packet"` supply `packet` containing accountId, region, interface, attached group IDs and groups. Each group carries `group`, `complete`, and `rules` with protocol (tcp, udp or all), inclusive from/to ports and IPv4 cidrs. Use 0–65535 for all. Only attached groups can witness up to eight approved IPv4 TCP/UDP cases. Rule numbers are one-based in each original permission list. Missing, duplicated or incomplete groups and unsupported sources prevent definitive negatives. No traffic is sent and rule matches cannot prove access.

## IAM

**aws_iam_compare_action_clauses** uses [iam:GetPolicyVersion](https://docs.aws.amazon.com/cli/latest/reference/iam/get-policy-version.html) twice on one account-owned managed policy. Supply up to 24 approved catalog actions. Results compare case-insensitive [Action patterns](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_action.html) by Allow and Deny independently, including wildcards. Statement numbers start at one. NotAction and unsupported patterns are skipped. Ignored context flags conditions, principals and NotResource. Resources are never evaluated. Changes refer only to supported clauses and cannot establish effective authorization.

## How much does a single record change the answer?

These optional sections appear under `findings.answer`. Older recordings can omit them. They use the same source rows and permissions as the comparisons above.

### Which errors recur even if one log stream is missing?

For **aws_cloudwatch_select_recurring_errors**, `recurrenceSpread` lists snapshot-local group numbers. Two selected events at the same millisecond go in `simultaneousOnly` if no other time appears. Groups with distinct timestamps go in `later`. Among these, `crossStream` requires multiple streams and `survivesAnyOneStreamLoss` requires two distinct timestamps to remain after dropping any single stream.

Suppose group A repeats only on the west stream and B repeats only on the east stream. Neither is individually robust. Yet `minimumLaterAfterOneStreamLoss` is one, since dropping one stream cannot erase both repeats. The calculation uses only retained, deduplicated selected events. A partial page budget or pending records can hide later events. The same-time classification can change with more evidence. No stream identifier is returned.

### Could a different period reading flip the latency decision?

For **aws_cloudwatch_window_latency**, `meanSensitivity.omitOne` shows the low and high weighted means after removing exactly one admitted period. The example's 19 ms becomes either 10 or 100 ms. With fewer than two admitted periods the result is null. `omittedRows` includes all tied one-based source rows in time order. The sample count describes the first tied omission.

`chooseOne` separately asks what would happen if exactly one eligible reading were correct for each duplicated period. It keeps every unique period. Each endpoint gives one set of source `rows` in time order. A 20 ms reading with 100 samples can pull a 100 ms baseline lower than a 10 ms reading with one sample. The bounds optimize the weighted mean across the whole window. With a configured limit, `aboveLimit` compares the decimal inputs before rounding. This scenario is null without duplicate periods. `absentPeriods` counts periods without any eligible reading. Neither scenario fills those gaps or changes `weightedMs`.

### Could mixed-up allocation labels alone explain the migration report?

For **aws_ec2_migration_bindings**, `targetCoverage.sameAllocation` counts planned targets with at least one matching candidate for their own allocation. The remaining comparisons allow records to be paired with different planned slots. Each source allocation and each slot can count once, even if several slots share an interface. Required private addresses must agree too.

`uniqueOnly` gives the maximum covered slots using allocations with one observed row. `choosingDuplicates` also permits one candidate from each duplicated allocation. `includingUnknowns` additionally allows absent records or unavailable fields to agree wherever known fields permit. `minimumUnaccounted` counts slots left over even then. Two crossed records can cover both slots despite two binding differences. Full coverage does not prove a labeling error or verify any binding.

### Could every deployment rule hold simultaneously?

For **aws_ec2_deployment_constraints**, `planConflicts.minimalConflicts` lists each smallest-by-inclusion contradiction among named rules. For example, A and B must share a subnet, B and C must share a subnet, and A and C must differ. Even a complete inventory cannot satisfy all three. `minimumRulesToReconcile` is the fewest rules that collectively touch all contradictions. `minimumSets` lists every equally small review set. Both lists are empty for a consistent plan. Each field is tested separately under equality and inequality alone. Physical placement feasibility and the observed pair results are separate questions.

### How many distinct records appear in the case files?

For **aws_ec2_review_ingress_cases**, `reviewWorkload` counts references to records by group and original ordinal. Subtract `repeatReferences` from `references` to get `distinctRecords`. A record cited once counts under `single`. For shared records, `agree` requires every case to have the same known comparison label. `mixed` requires two different known labels, even when other labels are missing. Otherwise missing labels count under `incomplete`. Different approvals can explain different labels. Counts cover only the reported references and imply nothing about access. Near the response size limit the summary is omitted to preserve the original records.

## Reusing approved inputs

These alternatives use the same provider reads, permissions and result contracts as the examples. Replace only the indicated options. The timestamps below refer to the simulated clock at 1700000000.

### CloudWatch

For either comparison, `"start":"latest_closed"` ends the window at the most recent period boundary at collection time. Late or absent observations retain their usual missing status.

For **aws_cloudwatch_rollout_share** replace the schedule array with an approved ramp, for example

```json
{"schedule":{"firstAt":1699999620,"expiresAt":1700003220,"initialB":10,"finalB":100,"stepPoints":10,"everySeconds":60}}
```

Starting at 10%, the target rises by 10 percentage points per minute until 100%. Decreasing ramps also work. The last step stops at the specified final target. All transitions and the exclusive expiry must align with the metric period. Outside this interval the target is unknown. The operator still selects the metric, version partition, window size, tolerance and approved targets. Use explicit schedule rows for irregular changes.

For **aws_cloudwatch_compare_reference_bands** replace the list of timestamps with a UTC calendar, for example

```json
{"start":"latest_closed","equivalentStarts":{"utcWeekdays":[1,2,3,4,5],"excludeDates":["2023-11-13"],"windows":2}}
```

The last two eligible windows start at the same UTC time on November 9 and 10. Weekdays run from Monday (1) to Sunday (7). Every date touched by a reference window must be eligible. The period must divide 86,400 seconds. The search excludes the preceding comparison window and fails before metric requests if the 14-day horizon cannot supply all 2–6 requested windows. Missing datapoints never trigger substitution of a different day. Select the metric, unit, window size, comparable days and exclusions explicitly. Use exact timestamps when local clock changes affect equivalence.

### One EC2 deployment for three questions

Supply this object as `plan` for either migration or placement and as `cases` for ingress. A trusted producer can reuse the same revision. Omit sections unrelated to the selected checks.

```json
{
  "accountId":"123456789012","region":"us-east-1","revision":"move7",
  "effectiveAt":1699999620,"expiresAt":1700003220,
  "nodes":[
    {"name":"a","interface":"eni-11111111","allocations":["eipalloc-aaaaaaaa"]},
    {"name":"b","interface":"eni-22222222","allocations":["eipalloc-bbbbbbbb"]},
    {"name":"c","interface":"eni-33333333"}
  ],
  "constraints":[{"rule":"placement","field":"SubnetId","relation":"distinct","nodes":["a","b","c"]}],
  "services":[{"node":"a","protocol":"tcp","port":443,"clients":[{"id":"example","ip":"192.0.2.5"}]}]
}
```

The manifest requires a currently effective revision in the connected account and region. Up to 24 unique node names each identify one distinct interface. Unknown references fail collection.

- **aws_ec2_migration_bindings** derives each allocation's expected interface from its node. Supply 1–24 distinct approved allocations across the nodes. Current bindings cannot establish intent.
- **aws_ec2_deployment_constraints** resolves the named nodes in each approved constraint, reads only participating interfaces and compares their pairs. Specify the field, relationship and members of each rule.
- **aws_ec2_review_ingress_cases** keeps the host's explicit `source` and `interface` (here `eni-11111111`). It selects only services declared for that interface and assigns each service's protocol and port to its approved clients. Supply 1–8 uniquely identified cases in total for that interface. Packet mode still needs the packet. No probes run.

### IAM action selection

For **aws_iam_compare_action_clauses** the host can authorize review of all literal actions in supported statements from the two requested versions by using these complete options

```json
{"policyArn":"arn:aws:iam::123456789012:policy/demo","before":"v1","after":"v2","reviewVersionLiterals":true}
```

Choose either this flag or an explicit `catalog`. The flag is a host option, outside imported evidence. Case-insensitive duplicates keep their first spelling in version and statement order. Wildcards participate in matching but never generate catalog entries. More than 24 distinct literals fails automatic collection. With only supported wildcards, `concreteActions` is zero and `catalogRequired` is true. Supply an explicit approved catalog to check concrete actions in this case or to constrain the review. Both modes report `patternChanges` separately for Allow and Deny. Added and removed counts cover distinct wildcard strings, with up to four examples per direction and effect. A change from `s3:Get*` to `s3:*` removes one pattern and adds one. These counts describe syntax and do not estimate how many actions a pattern matches. Neither mode determines effective permissions.

## Additional comparisons and collection limits

- **Recurring errors** accepts `"summary":{"maxPages":2,"maxUnique":100}` for aggregate output. Pick 1–8 pages of at most 64 records and 1–256 unique identities. This mode omits individual event rows and returns snapshot-local group numbers and occurrences. A continuation after the page limit or another unique event beyond budget yields partial coverage. Treat counts as lower bounds in that case. Conflicting retained identities still fail.
- **Window latency** accepts `"limitMs":50` with either source. The `peaks` section identifies the earliest highest observed average, its sample count and half-open runs strictly above that limit. Gaps break runs. Without a usable period the worst period is null.
- **Reference bands** includes `previousPosition` and `calendarPosition` for each observed point with a complete corresponding reference. Each gives the median and counts strictly below and above the current value. Ties count toward neither side. The original min/max comparisons remain independent. `jointRuns` groups adjacent periods outside both ranges by direction, with an exclusive end. For example, 15 can be above a previous high of 10 yet below a calendar low of 20. Both outside flags then agree, while `vsPrevious` and `vsCalendar` show opposite directions. Missing comparisons, in-range values and direction changes break runs.
- **Migration bindings** accepts `"expectedPrivateIp":"10.0.0.10"` on an individual target. For a shared manifest, replace that allocation string with `{"allocation":"eipalloc-aaaaaaaa","expectedPrivateIp":"10.0.0.10"}`. A unique observation gives separate `interfaceMatches` and `addressMatches` values. A known mismatch remains a difference. An unobserved required private address leaves an otherwise matching binding unconfirmed. Only request addresses safe to display.
- **Deployment constraints** lists each unresolved interface and field once in `pending`, with one-based affected pair numbers. Reasons distinguish an absent interface, duplicate observations, a missing field and a malformed value.
- **Ingress cases** accepts `"limits":{"complete":true,"cidr":"192.0.2.5/32","from":443,"to":443}` on an approved case or manifest client. Supply the entire approved IPv4 range and inclusive port interval for that case's protocol. They must contain the case. A matching permission appears in `excess` if any of its documented IPv4 blocks extends beyond the approved range, its ports exceed the interval or it covers all protocols. Use `complete:false` to withhold the comparison or omit limits. Match indexes remain unchanged. This describes the rule against that individual approval and cannot establish effective access.
