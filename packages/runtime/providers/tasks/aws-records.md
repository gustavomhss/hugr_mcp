# AWS operational reviews

These eight experimental decisions use the [checkout launcher](../README.md). Run a simulated case from the repository root to see the full host selection and answer.

```sh
node packages/runtime/test/provider-tasks.mjs aws_rds_category_change
node packages/runtime/test/provider-tasks.mjs aws_guardduty_review_changes
```

All [examples](aws-records.examples.mjs) use synthetic data. Replace identifiers, times and evidence before real use. The host configures scope and thresholds. MCP calls take `{}`. Times are Unix seconds except fields ending in `Ms`, which give whole milliseconds. For Lambda URL and GuardDuty rows, `subMillisecond: true` means the update occurred strictly after the reported millisecond and before the next one. Comparisons with whole-second cutoffs retain this distinction. RDS event matching uses whole milliseconds. Keep credentials outside JSON. Use non-sensitive aliases, stable across exports. The host is responsible for authorization, record accuracy, capture freshness, identity stability and coverage. The named evidence fields below can be supplied inline or via a [private producer file](../history.md). Imported evidence cannot redirect a read to another AWS target.

## Selected AWS records

Use the launcher's AWS CLI v2 environment and explicit account and region. The launcher verifies the account via STS. Grant only the listed read permissions for selected resources. Provider failures abort collection. No tools invoke functions, probe URLs, start scans or change tickets. Live compatibility is unverified.

| Experimental name | Permission and bounded read | Independent evidence |
| --- | --- | --- |
| `aws_lambda_allocation_followup` | [lambda:GetProvisionedConcurrencyConfig](https://docs.aws.amazon.com/cli/latest/reference/lambda/get-provisioned-concurrency-config.html) once for one numeric version | `deployment` with completion, request and one earlier allocation sample |
| `aws_lambda_url_declaration_review` | [lambda:GetFunctionUrlConfig](https://docs.aws.amazon.com/cli/latest/reference/lambda/get-function-url-config.html) once per unqualified function, up to eight | `policies` with up to 16 normalized statements per function |
| `aws_rds_category_change` | [rds:DescribeEvents](https://docs.aws.amazon.com/cli/latest/reference/rds/describe-events.html) for one DB instance, up to ten 100-row pages | Optional `records` with up to 500 keyed rows |
| `aws_macie_bucket_threshold_review` | [macie2:GetFindings](https://docs.aws.amazon.com/cli/latest/reference/macie2/get-findings.html) once for 1–24 existing alert IDs | Supply ID aliases, up to eight bucket names and aliases, thresholds, minimum severity and list coverage |
| `aws_guardduty_review_changes` | [guardduty:GetFindings](https://docs.aws.amazon.com/cli/latest/reference/guardduty/get-findings.html) once for 1–24 existing IDs on one detector | `previous` with up to 50 prior severity observations and coverage |

**Allocation.** A supplied prior sample must match the requested amount. The grace period starts at deployment completion. At or past the deadline, a deficit at both samples is persistent across those observations. An intervening recovery cannot be ruled out. With 20 requested and 15 allocated at minute two, a ready allocation of 20 at minute six closes the gap. A failed status takes precedence for comparable samples.

**Function declarations.** Supply only statements applicable to the selected resource. Mark a wildcard declaration broad if it is unconditional or uses only the corresponding [Lambda URL condition](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html). Use `url` for InvokeFunctionUrl, `function` for InvokeFunction and `both` for both actions. Use `restricted` for known narrower scope and `unknown` for unresolved semantics. The answer separates isolated broad allowances, paired declarations, broad denies, absence and incomplete evidence under NONE. AWS_IAM reports auth mode only. Statement aliases identify evidence.

Set `maxPolicyAgeSeconds` in the host options alongside `functions` and `policies` (0–86,400 seconds, default 300, inclusive). `policyState` describes declarations at export. For NONE, the current `state` is `inconclusive` if the policy is older than that limit or the URL configuration changed after export. `freshnessGaps` lists both reasons when applicable. A missing last modification time leaves `configurationModifiedAtMs` null and only the age check applies. Policy changes since export, full authorization and reachability remain unevaluated.

**RDS.** Use two equal adjacent half-open intervals ending at `end`, each at most six days, starting within the last 13 days. Without an export the result counts provider rows. DescribeEvents has no occurrence key. For distinct totals, supply stable per-database event keys and exact timestamps. Repeated identical keys collapse. Conflicting keys fail. The collector compares the deduplicated timestamp/category frequencies to AWS. A partial or mismatched export retains observed export counts with null deltas. Matching frequencies cannot independently verify identity. Events with zero or several categories count once as `uncategorized` or `multiple`. In the example maintenance rises six, backup falls two and the net increase is four.

**Alert reviews.** Macie uses inclusive thresholds. The maximum assumes every unresolved eligible alert could belong to that bucket. These maxima are independent. For a complete list, `simultaneousMaximum` also counts how many buckets can reach their threshold together, including buckets already there. Each alias in `candidates` can contribute to one bucket at most. A null bucket allows any selected bucket, while a known bucket restricts the alert to that bucket. The upper bound assumes eligible unknown severities meet the minimum. An incomplete list has no known maximum. Missing records, severity or attribution are listed when they could affect a decision. GuardDuty compares selected IDs using one inclusive cutoff. Each finding must match the selected account and region, and its ARN must match the detector and finding ID. Cross-region global-service findings are outside this scope. A new entry means absent from a declared complete previous review. An update alone leaves its band unchanged. If the severities differ and the returned update predates the review, `temporal_conflict` takes precedence even within the same band. When update and review times coincide, `updatedSinceReview` is null because the order is unknown. A changed severity then yields `temporal_tie` even within the same band. Check `before`, `after` and `updatedAtMs` against the review time (`previousAt` in seconds). Missing prior severity or partial history cannot establish a crossing. Neither tool inventories other alerts.

## Optional AWS collection for ledgers and review queues

For each example below, put the shown object in the source's `options` and set `connection` to your selected AWS scope, for example `{"accountId":"123456789012","region":"us-east-1"}`. The local alternatives below keep their empty connection. The [synthetic API tests](aws-records-api.test.mjs) exercise these collectors through the session and mocked CLI.

### Lambda work balances from CloudWatch

For `aws_lambda_work_boundary_review` grant [cloudwatch:GetMetricData](https://docs.aws.amazon.com/cli/latest/reference/cloudwatch/get-metric-data.html). This mode works when your application already publishes five separate Count metrics for the same partition and period. Lambda invocation counts cannot supply the ledger. Select one custom namespace and the exact dimensions of the five series.

```json
{"scope":"west","readLedger":{"id":"Q","partition":"east","unit":"jobs","period":300,"end":"now","complete":true,
 "namespace":"Shop/Worker","dimensions":[{"Name":"Partition","Value":"east"}],
 "metrics":{"opening":"OpenJobs","admitted":"NewJobs","completed":"DoneJobs","otherTerminal":"CancelledJobs","closing":"RemainingJobs"}}}
```

Publish each metric once per bucket, including explicit zeroes. The opening and closing metrics must independently measure each boundary. The other three must be disjoint transition totals. One call requests [Sum and SampleCount](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Statistics-definitions.html) for two adjacent periods. Missing or duplicate samples, warnings, continuation tokens and partial responses abort the read. Set `complete` according to application coverage. A single sample alone cannot prove that every transition was recorded. This mode returns `totals_only` identity checks.

Choose a period of 60–3,600 seconds in whole minutes. The two periods must start within the past 14 days. The exclusive end must align to a period boundary since the Unix epoch. Use `"now"` for the last closed boundary or choose an earlier aligned Unix timestamp if reporting lags.

### Administrative case links in OpsCenter

For `aws_detective_reference_changes`, use this mode when your team records investigation files as AWS Systems Manager OpsItems linked to known finding or group records. Grant [ssm:GetOpsItem](https://docs.aws.amazon.com/cli/latest/reference/ssm/get-ops-item.html) on the 2–5 selected case records. The collector compares the [RelatedOpsItems](https://docs.aws.amazon.com/systems-manager/latest/APIReference/API_OpsItem.html) links maintained by the team. It never reads linked records, discovers cases or queries Detective. Links need not match the entire investigation. Mark each case's coverage separately and use the outer `complete` for coverage of the case list.

```json
{"rememberReview":true,"readCaseLinks":{"scope":"west","map":"mapA","complete":false,
 "cases":[{"id":"A","opsItemId":"oi-000000000001","complete":true},{"id":"B","opsItemId":"oi-000000000002","complete":false}],
 "references":[{"id":"X","type":"finding","opsItemId":"oi-000000000003"},{"id":"X","type":"group","opsItemId":"oi-000000000004"}]}}
```

Configure [encrypted history](../history.md#start-with-a-baseline). The first read saves a baseline with aliases, typed references, coverage and OpsItem versions. Changes to the selected IDs or alias mappings start a separate baseline. A lower version, changed links at the same version, an unknown or duplicate link, a missing link array or more than six links per case abort collection. Alternatively replace `rememberReview` with the local `before` export described below, adding `accountId` and `region` to that export. Use the same scope and alias map for both observations.

### Administrative ticket assignments in OpsCenter

For `aws_inspector_ticket_handoff`, grant [ssm:GetOpsItem](https://docs.aws.amazon.com/cli/latest/reference/ssm/get-ops-item.html) on 1–24 specific tickets. Keep the authorized `alerts` snapshot and filters, add the account and region to `alerts` and replace the local roster with `readAssignments`. The collector reads the team's two named [OperationalData](https://docs.aws.amazon.com/systems-manager/latest/APIReference/API_GetOpsItem.html) keys. This mode requires a team convention for ownership and due dates. It makes no Inspector requests.

```json
{"filters":{"status":["ACTIVE"],"severity":["HIGH"],"fixAvailable":["YES"],"exploitAvailable":["NO"]},
 "alerts":{"accountId":"123456789012","region":"us-east-1","scope":"west","map":"mapA","at":1699999940,"complete":true,
 "rows":[{"id":"A","status":"ACTIVE","severity":"HIGH","fixAvailable":"YES","exploitAvailable":"NO"}]},
 "readAssignments":{"scope":"west","map":"mapA","maxAlertAgeSeconds":3600,
 "items":[{"id":"A","opsItemId":"oi-000000000001"}],"ownerKey":"team","dueKey":"deadline",
 "owners":[{"value":"orders-queue","id":"blue"}]}}
```

Refresh the synthetic timestamp. The alert snapshot must be within `maxAlertAgeSeconds` (1 second to 30 days). Each OpsItem must map to a different included alert. Unmapped alerts remain unresolved. Use String or SearchableString values, with a known team label for the owner and decimal Unix seconds for the deadline. Use a literal dash (`-`) to declare either value absent. Missing keys, unknown labels and malformed timestamps fail. A ticket last modified before the known opening fails. The modification time cannot establish the assignment time. The result is a single roster snapshot with no change history.

Both OpsCenter modes check the returned ID, [ARN](https://docs.aws.amazon.com/service-authorization/latest/reference/list_ssm.html), account, region and creation and modification times. Reads are sequential and use the collection start as the observation time. They cannot establish an atomic cross-ticket snapshot. The CLI receives the full item. Only select authorized records. Free text and raw ticket identifiers stay out of results.

## Local evidence alternatives

Use an empty connection and no AWS credentials. Keep messages, resource names and personal identifiers out of these exports.

- `aws_lambda_work_boundary_review` accepts `sources` for up to 20 paired work ledgers. Each residual is opening plus admitted minus completed, other terminal and closing. Compare prior closing minus next opening only for contiguous complete windows with matching partition and unit. The intervals are half-open. When `after.end <= before.start`, `gaps` includes `reversed` and the boundary difference stays null. Only intervals sharing time count as an overlap. A difference of three warrants reconciliation and cannot establish loss.
- `aws_detective_reference_changes` compares `before` and `after` exports with matching scope and alias map. Include up to five investigations and six typed references each. Finding X and group X are distinct. A first overlap needs both previous reference lists complete to be labeled new. For pairs present in both exports, `lost` records previously shared references missing today. One complete list excluding a reference confirms loss. Omissions only from partial lists remain uncertain. A shared reference alone cannot establish a common cause.
- `aws_inspector_ticket_handoff` joins up to 24 existing `alerts` and 48 `roster` entries by alias and common map. Each selected status, severity and availability criterion must match. A known exclusion takes precedence over missing fields. Matching alerts receive one queue state. Missing links in partial rosters stay unresolved. An assigned ticket is overdue strictly after its due time. Duplicate aliases fail. This reads only existing review records.

## Optional preparation modes

These are alternative host `options`. The original inputs still work. For `trackAllocation`, `trackReview` or `rememberReview`, configure [encrypted history](../history.md#start-with-a-baseline). The first collection for a scope or after expiration saves a baseline and issues no comparison. A later collection compares against the last saved point. Changing the connection or AWS credential identity can start a new baseline.

### Lambda job log

For `aws_lambda_work_boundary_review`, replace per-window transition totals with up to 500 job events per window. The host still supplies the independent opening and closing counts, unit, partition and coverage. Times must fall in the half-open window. Each job alias identifies a single execution across contiguous windows, even with partial coverage. An admission in the second window fails if that job appeared in the first. Within each window duplicate admissions, two terminal outcomes or a terminal before admission fail. Gaps and overlaps limit identity checks to each window separately. Within each contiguous pair the review checks whether a job has any terminal outcome in both windows. `duplicateTerminalCount` and the first four sorted aliases in `duplicateTerminalExamples` are independent of the balances. An `identityCheck` of `partial` means the duplicate count is a lower bound because coverage is incomplete. For `totals_only` or `non_contiguous`, the count is null. No missing count is inferred from the balance equation.

```json
{"scope":"west","sources":[{"id":"Q","partition":"first","unit":"jobs",
  "before":{"start":10,"end":20,"complete":true,"opening":0,"closing":1,"events":[{"job":"A","at":12,"kind":"admitted"}]},
  "after":{"start":20,"end":30,"complete":true,"opening":1,"closing":0,"events":[{"job":"A","at":25,"kind":"completed"}]}}]}
```

Use `otherTerminal` for a distinct non-completion terminal outcome.

### Lambda allocation

For `aws_lambda_allocation_followup`, supply the actual deployment completion and grace period. The same version read supplies both the request and the allocation. When the request changes, `state: "request_changed"` reports `previousRequested` and the new request, allocation, deficit and provider status. This observation starts the next series. For example, after a request of 20, observing 25 of 30 resets the baseline. A later in-progress 28 of 30 after the deployment grace period gives a persistent deficit of two. A different version or completion time starts a separate baseline. Use the original mode with a known earlier sample for an immediate comparison.

```json
{"id":"worker","functionName":"sample-worker","version":"5","graceSeconds":300,"trackAllocation":true,
 "deployment":{"accountId":"123456789012","region":"us-east-1","functionName":"sample-worker","version":"5","completedAt":1699999640}}
```

### Lambda declarations

For `aws_lambda_url_declaration_review`, additionally grant [lambda:GetPolicy](https://docs.aws.amazon.com/cli/latest/reference/lambda/get-policy.html). The host chooses up to four unqualified functions. Each gets one policy read and one URL configuration read, within the existing eight-read maximum.

```json
{"readPolicies":true,"functions":[{"id":"A","name":"sample-a"}]}
```

Statement aliases `s1`, `s2` follow policy order. Only exact resource ARNs and up to 16 statements are accepted. Broad declarations require a wildcard principal and exact invocation actions with no condition or the corresponding [Lambda URL condition](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html) for NONE or invocation via URL. Other conditions, principals or actions stay unknown. Unsupported document shapes, scope changes and failed reads including a missing policy abort collection. Use the original reviewed export for unsupported policies. Both observation times use the collection start. The reads are sequential and cannot establish effective access.

### RDS windows and records

For `aws_rds_category_change`, use `{"id":"orders","name":"orders-db","end":"now","seconds":3600}` for two rolling hours of provider row counts. For independent evidence, supply `records` and omit both window parameters to derive equal intervals from its start and end. Their difference must be an even number of seconds.

The `eventBridge` alternative to `events` accepts up to 500 [RDS DB instance notifications](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_Events.overview.html#USER_Events.overview.EventBridge). The following example includes a single envelope.

```json
{"id":"orders","name":"orders-db","records":{"accountId":"123456789012","region":"us-east-1","name":"orders-db",
 "start":1699992800,"end":1700000000,"complete":false,"eventBridge":[{
 "version":"0","time":"2023-11-14T22:00:00Z","id":"68f6e973-1a0c-d37b-f2f2-94a7f62ffd4e","source":"aws.rds","detail-type":"RDS DB Instance Event",
 "account":"123456789012","region":"us-east-1","resources":["arn:aws:rds:us-east-1:123456789012:db:orders-db"],
 "detail":{"SourceType":"DB_INSTANCE","SourceIdentifier":"orders-db","SourceArn":"arn:aws:rds:us-east-1:123456789012:db:orders-db",
 "Date":"2023-11-14T22:00:00.000Z","EventCategories":["backup"]}}]}}
```

The collector checks account, region, both resource ARNs and DB name before the API read. It derives timestamps and categories from the detail and deduplicates on the envelope ID. Distinct keys here identify notifications. The repeated event code cannot identify a unique occurrence. The host must establish coverage and identity stability. The same reconciliation and partial-export rules apply. With either export form, `differenceCount` counts mismatched millisecond and category pairs. The first 80 in time and category order appear in `differences`, with API row and distinct export key counts. Disagreement or incomplete coverage keeps the distinct delta null.

### Existing reviews

For `aws_guardduty_review_changes`, keep the detector, selected aliases and existing IDs fixed. The encrypted checkpoint stores only aliases and returned severities. Coverage is complete only for the requested set when all requested rows were returned. A missing prior row leaves history unknown. No detector-wide coverage is assumed.

```json
{"trackReview":true,"cutoff":7,"detectorId":"1234567890abcdef1234567890abcdef","selected":[{"id":"A","findingId":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]}
```

For `aws_detective_reference_changes`, supply only the current authorized export on each run. The saved review preserves both levels of coverage. A new scope or alias map starts a separate history. Repeated or older export timestamps fail.

```json
{"rememberReview":true,"after":{"scope":"west","map":"mapA","at":1700000000,"complete":true,
 "cases":[{"id":"A","complete":true,"refs":[{"id":"X","type":"finding"}]}]}}
```

In `alerts.rows`, each Inspector alert may include `openedAt` in Unix seconds no later than the alert export. A roster captured before that time leaves assignment unknown even with complete coverage. The latest change time appears as `assignmentAt` for a matched change log entry. If that change or the roster snapshot predates opening, `assignmentBeforeOpening` is true and the owner and deadline are withheld. A deadline earlier than opening appears in `dueBeforeOpening` as Unix seconds instead of `dueAt`. Either conflict yields `roster_unknown` for an otherwise eligible alert. Verify the link and dates before escalating. Without the opening time, an absent link requires complete roster coverage at or after the alert export.

For `aws_inspector_ticket_handoff`, retain the original `alerts` and `filters`. Replace just the `roster` value with an unordered change log like this one. Each change must be a full ownership and deadline snapshot at that time. The latest row wins per alias, including explicit nulls. The host still supplies the authorized queue, alias map, coverage and actual due dates. A partial roster must still give the latest state for each included alias. Ambiguous equal timestamps for one alias and changes after capture fail. Limits are 500 changes and 48 distinct aliases.

```json
{"scope":"west","map":"mapA","at":1700000000,"complete":false,
 "changes":[{"at":1699999980,"id":"A","owner":"teamB","dueAt":1700000300},
            {"at":1699999900,"id":"A","owner":"teamA","dueAt":1699999950}]}
```

### Lambda follow-up evidence

- For comparable ledgers, `combinedResidual` sums both signed interval residuals and closing minus next opening. `offsettingDifferences` flags opposite signs even when the net is zero. For complete contiguous logs without duplicate terminals, `carry.minimum` counts distinct jobs required at handoff. It combines live admissions from the first window and terminals without admission in the second, counting matches once. If A was admitted and B completed, each snapshot needs at least two slots even if both report one. `missingClosing` and `missingOpening` measure those shortfalls independently. Ineligible logs and totals-only inputs leave `carry` null. Sufficient slots alone cannot prove job identity or delivery.
- With unchanged allocation request, `followup` reports the prior deficit, signed allocation change and seconds between observations. `deficitAtDeadline` requires a sample at that exact second. `postGraceDeficits` counts short samples at or after the deadline. Before the deadline, `pace` asks if continuing the measured net change per second would cover an in-progress deficit by the deadline, including equality. Other cases leave pace null. Two points cannot predict future capacity or prove uninterrupted shortage. Changed requests leave the entire comparison null.

## Questions about the records

These optional answer fields use the same selected records. Older saved reports can omit them.

### Can one export cover every recorded Lambda configuration time?

`captureWindow.earliestKnownAt` gives the first whole second that satisfies the age limit and all available modification times. Even a change one microsecond after export pushes the boundary to the next second. `limitingConfigurations` lists aliases setting or tying that boundary. If a timestamp falls after collection started, the boundary is null and `afterObservation` identifies the affected aliases.

`refresh` lists each alias with a timing gap once, even if both age and modification checks fail. `ageRemainingSeconds` is the age allowance left at collection, floored at zero. Check `incomplete`, `unknownTime` and `tiedAtCapture` separately. Missing modification times do not constrain the calculation and equal timestamps cannot establish read order. Direct reads use the same logical collection time for both records. The calculation cannot establish a consistent point-in-time snapshot across sequential reads.

### Could repeated deliveries change the RDS trend?

In `movement.deliveries`, compare `repeatsBefore` and `repeatsAfter`. With an aligned complete export, `directionChanged` compares the sign of the raw delivery change with the distinct-key change, including transitions to or from zero. Otherwise that comparison is null. After identical keys collapse, `excessApiRows` and `excessExportKeys` count unmatched rows on each side across **all** timestamp and category pairs, including disagreements beyond the first 80. The delivery block is null without an export.

`movement.attribution` gives total category increases (`gains`), decreases as a positive magnitude (`losses`) and the amount they cancel (`offset`). In the example, six additional maintenance rows offset two fewer backup rows. Maintenance alone covers the net increase of four. `minimumCategories` is the fewest same-direction changes whose magnitudes sum to **at least** the absolute net. `firstContributors` shows up to five from one such selection, largest first with alphabetical ties. `requiredCount` and `firstRequired` identify categories without which even all other same-direction changes fall short, with up to five names. A flat net needs zero categories. A withheld delta leaves attribution null. Provider-only attribution describes rows, without deduplication.

### Which Detective files could start all pair reviews?

`pairReview.observed` finds the fewest files that include at least one endpoint of every current pair sharing a typed reference. For A–B and A–C, opening A starts both reviews. `minimumFiles` gives that size, `example` gives one selection, `choices` counts tied minimum selections and `required` lists aliases in all of them. Several shared references between A and B contribute one pair. With zero pairs the empty selection is the sole minimum.

`includingPossible` also covers each pair that could share a reference omitted from partial lists. Two partial files could overlap, as could a partial file and a complete nonempty file. A complete empty file cannot. This plan covers possibilities individually among supplied current cases, even if the export omits other cases. Confirming a relationship may require both files.

### Can GuardDuty review size stay flat while membership changes?

`reviewWorkload` compares list membership at the inclusive cutoff for the selected IDs. `entering`, `leaving` and `net` bound changes between recorded endpoints. `replacementsIfFlat` bounds how many entrants could replace departing members if the net were exactly zero. Null rules out equal size. One ID with both endpoints unknown could enter or leave, but cannot replace itself.

A missing current detail permits either membership. Absence from a complete prior review means outside the old list. A present prior record with unknown severity qualifies at a zero cutoff. `uncertainMembership` lists aliases with more than one possible assignment. Supplied endpoint values still count when updates are tied or out of order. `unorderedMoves` identifies apparent membership changes in those rows. Check each row's state before claiming a crossing since the review. Intermediate changes are unobserved.

### Did a scheduled Inspector ticket already have its deadline extended after it elapsed?

`assignmentHistory` is null for a single roster snapshot. With a change log, it covers tickets matching all filters. For each alias, `preOpening` counts discarded records before the known opening and `snapshots` counts the remaining observations. Without an opening date all records for the alias participate. `ownerChanges` counts adjacent switches between named owners. `reassignmentsAfterGap` counts returns to any named owner after an explicit unassigned interval following an assignment.

`extensions` compares adjacent valid deadlines, including changes of owner. A missing deadline or one preceding opening breaks that comparison. `extensionsPastDue` counts later deadlines recorded strictly after the old deadline, excluding equality. `lastPastDueExtension` gives the previous deadline, change time and revised deadline for the latest such pair. A ticket due at 10, extended at 11 to 20, can be scheduled at 15 despite that elapsed deadline. Counts describe supplied snapshots only. Missing changes can alter the sequence, and deadline history alone cannot establish completion or a service violation.
