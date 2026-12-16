# PagerDuty incident and service decisions

Try a simulated case from the repository root with `node packages/runtime/test/provider-tasks.mjs pd_dependency_paths`. The [eight examples](./pagerduty.examples.mjs) include the selection options and expected results. Use the [experimental launcher](../README.md) with host-bound inputs and call each tool with `{}`. No live account was used for these checks.

For direct and hybrid reads, set a read-only REST API token in `PAGERDUTY_API_TOKEN` for the authorized account and select `{"region":"us"}` or `{"region":"eu"}`. Local reports use an empty connection and no credentials. Confirm the token's account, visibility and permissions against the [PagerDuty REST v2 specification](https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json). Only GET requests are used. Each incident lookup uses `/incidents/{id}` with incident read access. Service detail, dependency and field reads require service read access. Failures abort the batch. Multiple reads can span updates.

Use opaque, non-personal identifiers for the same account. Answers can include resource IDs, aliases and timestamps. Keep personal details, credentials and free text out of imports. The host attests to coverage through each cutoff. Choose `partial` when uncertain. All times are Unix seconds and receipt cutoffs are inclusive. Named records below can come from [independent evidence files](../history.md). The runtime rejects oversized reports.

## Current technical dependencies

`pd_dependency_paths` (direct) takes up to 12 selected service IDs and 1–4 focus IDs within that set. For example, use `{"services":["A","B","C","D"],"focus":["D"]}`. It reads `/service_dependencies/technical_services/{id}` once per selection, using dependent → supporting direction. The answer retains cycle edges, choosing one shortest observed path from each selected service to each other reachable focus, breaking ties lexicographically by ID. The path's `partialLists` flags services with omitted business or out-of-selection dependencies and those whose outgoing links differ between reads. A missing path only describes the visible selected graph. Paths may pass through another focus. Each row names its destination in `focus`. At most 44 paths are possible. Reduce the selection if long IDs exceed the 20,000-byte response limit.

For each pair of selected technical services the graph includes links seen at either endpoint. When the reads disagree, `oneSidedEdges` identifies each link and which endpoint reported it (`observedAt` is `dependent` or `supporting`). For example, if only D reports A → D, the path from A to D remains visible with A in `partialLists`. Reads can span changes. Whether all links in a path existed at the same instant remains unknown.

Read `sensitivity` to distinguish the displayed shortest path from a necessary dependency. Every index points to a zero-based row in `paths`. For each service in `requiredIntermediates`, removing that service from the observed graph breaks **all** paths for each listed pair, including longer paths through other nodes. For example, A → B → D and A → C → D give A a choice. Neither B nor C is required for A to reach D.

The separate `uncorroborated` list identifies pairs that lose every path when the tool omits all edges reported by only one endpoint. A one-sided shortcut may coexist with a longer corroborated path. Both checks reuse the original reads and stay within the selected graph. Missing services, stale edges and dependencies beyond the selected scope can change the answer. These graph scenarios cannot establish an outage.

## Incident reports combining provider and independent records

- `pd_incident_deployment_candidates` reads the incident and its service's current dependencies. Supply the incident environment, lookback (1–10,080 minutes) and `deployments` (up to 48 rows). The window includes its start and excludes incident creation. A production dependency deployment ten minutes earlier qualifies ahead of a test deployment one minute earlier. Exclusions retain the reason. Creation is a time reference, not proof of outage onset or cause. Historical or indirect dependencies can differ.
- `pd_incident_action_records` additionally requires permission to list Automation Actions invocations. It reads `/automation_actions/invocations?incident_id=…` and matches the incident, service, action and exact invocation IDs to the version bindings in `catalog` (up to 24 definitions). Supply associations from an authorized version ledger. The API returns at most 25 recent records. A full window, incomplete catalog or unresolved version can leave missing evidence inconclusive. `association_only` means no matching invocation was observed. `recorded` preserves states including queued and aborted. Creation time is null when unavailable. No execution or success follows from an association.
- `pd_incident_update_deadlines` anchors the supplied `schedule` (40 commitments) and `publications` (120 receipts) to the incident opening. The earliest eligible receipt for the same incident, commitment and channel determines timeliness. With incomplete coverage only a timely receipt can establish timeliness. At or after the cutoff, `nextDue` and `nextDueChannels` identify the earliest confirmed pending commitments. For missing receipts with partial or absent coverage, `nextVerificationDue` and `nextVerificationChannels` identify the earliest publication checks. Each list includes all tied channels once. Older saved reports without these lists include uncovered channels in `nextDue`. A receipt cannot prove delivery.

## Service catalog review

`pd_team_field_backlog` (hybrid) takes classified `services` and a versioned `policy` of required field IDs per class. Maximum 12 services, 12 rules and 24 applicable pairs. For each applicable service, `/services/{id}` supplies current team ownership and `/services/{id}/custom_fields/values` supplies presence. Null, blank or empty values are missing. Zero and false count as present. Omitted observations remain unknown. Team lists reference zero-based backlog positions. A null group covers unresolved ownership and empty team lists, distinguished in the backlog. Presence does not validate field correctness.

What is the smallest set of listed teams that covers the known backlog? `reviewCover.missing` covers confirmed missing fields. `includingUnknown` also covers presence checks. Each `teamIndexes` list gives one minimum solution using zero-based `byTeam` positions. `requiredInEveryMinimum` identifies the teams common to all minimum solutions. For example, if teams A and B share one service and only B covers a second, B alone covers both. Multiple fields on one service use the same team choices.

`unassignedItems` points into `backlog` for work without any listed team. Classify services in `needsClassification` separately. The calculation assumes any listed team can review a service and ignores workload and permissions. It assigns no work.

## Rehearsals, handoffs and incident reviews via PagerDuty

Use the regional connection and token above. Each example is a complete host `options` object. These reads follow the [PagerDuty REST v2 specification](https://github.com/PagerDuty/api-schema/blob/a46b03f8acd06df9db1cf873c6d1754b9bba175c/reference/REST/openapiv3.json). All three modes use whole-second timestamps and reject nonzero fractions, pagination, mismatched records and oversized reports. Their [tests](./pagerduty-api.test.mjs) use synthetic responses. Keep using the local options below when the provider records cannot establish the required facts.

### Reports from a dedicated rehearsal integration

For `pd_rehearsal_regressions`, select a service and integration already recording one complete report per rehearsal. This hybrid mode reads `GET /services/{id}/change_events` with `services.read`, filtered by `integration_ids[]` and the UTC window ending at collection. The host approves the integration's meaning and the only step and parameter names that may appear in the answer.

```json
{"rehearsalStream":{"service":"SERVICE","integration":"INTEGRATION","workflow":"weekly","lookbackMinutes":60,"stepNames":["run","verify"],"parameterKeys":["seconds"]}}
```

The integration must use the event timestamp as the rehearsal time and provide exactly this structure in `custom_details`. This is an agreement with the producer. PagerDuty supplies a general-purpose object and does not validate the rehearsal criteria.

```json
{"workflow":"weekly","steps":[{"step":"run","criterion":"elapsed","version":"v1","parameters":[{"key":"seconds","value":60}],"result":"pass"}]}
```

Select 1–10,080 minutes containing two to eight unique reports with distinct times. A ninth slot detects overflow. Each event must match the sole service, integration and workflow. Each report needs 1–32 distinct steps with all typed parameters, up to five per step, and explicit `pass`, `fail` or `unknown` outcomes. The two latest reports determine regressions. Earlier reports supply the series. The collector cannot discover an unrecorded rehearsal, derive success from free text or run a workflow.

### Incident assignment handoffs

For `pd_shift_ack_deadlines`, designate up to 24 distinct incidents where a single assignment to the selected user constitutes the handoff request under your process. The same user's explicit incident acknowledgment must constitute the receipt. Use a separate non-personal transfer alias for each. The host supplies the shift, deadline and log coverage.

```json
{"shift":"west","start":1699996400,"end":1699999400,"deadlineMinutes":15,"coverage":"partial","cutoff":1700000000,"assignmentHandoffs":[{"incident":"INC1","assignee":"USER1","transfer":"first"}]}
```

Omit `cutoff` to use the collection time. This hybrid mode reads `GET /incidents/{id}/log_entries` once per selected incident with `incidents.read`. It requests full logs from shift start through cutoff and requires a terminal page with matching total and at most 100 rows. The assignment must precede shift end. A receipt can arrive after shift end. Multiple assignments, multiple or unrelated acknowledgments, tied or reversed times, escalation, delegation or other ambiguous transitions fail the read.

Use `complete` only when all handoffs and receipts in scope are represented through the cutoff. Under `partial`, missing receipts remain unknown. This mode measures the documented handoff convention. A change of on-call schedule alone cannot establish a request or an acknowledgment.

### Related incidents as new review nominations

For `pd_incident_pair_review_queue`, authorize a focal incident and the related incident IDs visible to its account. The direct mode reads `GET /incidents/{id}/related_incidents` with `incidents.read`. PagerDuty limits this feature to eligible plans and returns up to 20 recent related incidents.

```json
{"relatedIncident":"A"}
```

Each explicit `machine_learning_inferred` or `service_dependency` relationship nominates the pair under that group at collection time. The API omits the relationship creation time. Without prior observations, the age starts at zero. Feedback totals do not establish individual judgments. Coverage stays partial, even on an empty response, so this read alone can never close a review.

To retain the first observed nomination, enable [encrypted history](../history.md) and add `"journal":{"account":"shop","stream":"support"}`. Missing pairs in later windows remain pending. An expired checkpoint starts a fresh observation history. Alternatively, supply a prior `queue` snapshot for hybrid review including independent judgments. Its nominations and decisions must involve the focal incident and fall within its cutoff. Choose either the journal or the prior queue. The combined limit remains 40 nominations and 60 decisions.

## Local records

- `pd_shift_ack_deadlines` pairs up to 48 events in a shift `log` by transfer ID. Requests must fall within the shift, excluding its end. Acknowledgments may arrive later. A request exactly at its deadline remains pending. `openRequests` lists pending and overdue transfers only. Valid acknowledgments include `responseSeconds` from request to acknowledgment and `lateSeconds` beyond the deadline. Both are null for unpaired or reversed events. Age still runs to the cutoff. Partial coverage leaves unacknowledged requests unknown.
- `pd_incident_pair_review_queue` requires a `queue` of up to 40 nominations and 60 decisions. Reversed pairs share the earliest nomination across groups. Earlier decisions cannot close a new review. Conflicting judgments or partial history keep the pair in the queue.
- `pd_rehearsal_regressions` aligns `before` and `after` by workflow and step ID (32 steps per report, five typed parameters each). Only a pass followed by failure under the same criterion, version and complete parameter set counts. Changed thresholds, unknown outcomes and unpaired steps remain separate.

### Did multiple handoffs run late together?

`overdueWindows.confirmed` counts elapsed `seconds` with at least one late handoff and `simultaneousSeconds` with at least two. Each interval starts at the request deadline and ends at a valid acknowledgment or the cutoff for a confirmed open request. Touching intervals contribute no overlap. `peak` gives the earliest interval with the greatest simultaneous count and zero-based indexes into `transfers`. A null peak means no positive delay in that scenario.

`includingUnknown` assumes every recorded request lacking a receipt in a partial log remained open through the cutoff. Neither scenario accounts for absent requests. `excluded` identifies reversed or unpaired acknowledgments. Durations measure the recorded handoff process only.

### Which disagreements still need evidence?

`conflictReview` orders open conflicts by the first observed disagreement among surviving votes. `pendingIndex` points to the zero-based pending pair. `since` can be much later than the nomination date if a past conflict was resolved and then reopened. Compare `lastVoteAt` with the proposed resolution time. A resolution must be strictly later and free of simultaneous votes. `activeIds` includes repeated named votes and surviving resolutions. Any `anonymous` votes or partial history leave `canReferenceAll` false. This reports reference availability only. The queue never decides which judgment is correct.

Older saved reports can lack these additional analyses. Very long team and vote identifiers can also leave too little space for `reviewCover` or `conflictReview`. In that case the original tables take precedence. An absent field leaves the analysis unavailable.

## Optional preparation from scoped observations

These alternatives use the same answers and limits as the corresponding examples above. Each JSON object below is a complete `options` example. The [PagerDuty REST specification](https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json) describes `listServiceChangeEvents` and `getServiceCustomFieldValues`, both requiring `services.read`. These examples have only been checked with simulated responses.

### Deployment integrations

For `pd_incident_deployment_candidates`, replace `deployments` with up to 12 trusted streams. Only use an integration that exclusively records deployments to its declared service and environment, with event time equal to deployment time.

```json
{"incident":"I1","environment":"production","lookbackMinutes":30,"deploymentStreams":[{"service":"B","integration":"DEP","environment":"production"}]}
```

After the incident and dependency reads, each stream adds one GET to `/services/{id}/change_events`, filtered by `integration_ids[]` and the UTC `since` and `until` window. The host must explicitly authorize each stream for the affected service or a direct technical dependency observed now or at opening. The collector rejects ambiguous service references, mismatched integrations, pagination and more than 48 total events. Results always have partial coverage because the selected integrations cannot prove completeness. For mixed change streams keep using verified deployment records.

Deployment streams retain up to nine fractional digits for ordering and ties. In candidate and excluded rows, `at` is the whole Unix second and `subsecondNanoseconds` is the fraction within it, omitted when zero. `beforeSeconds` counts whole elapsed seconds. Two events 100 ms and 900 ms before opening both have zero whole seconds elapsed. Only the event 100 ms before opening is later. Incident opening and host-supplied deployment times require whole seconds.

To review a historical graph, add `"openingDependencies":{"incident":"I1","service":"A","openedAt":1699996400,"coverage":"complete","targets":["B"]}` to either mode. Use an authorized snapshot of up to 48 direct technical dependencies effective exactly at incident creation. The incident, service and opening timestamp must match the incident read. Only opening targets and the affected service qualify. The answer compares opening-only, persistent and current-only links. Current-only IDs are capped at 48 with the omitted count reported. A current-only deployment gets `linked_later` with complete opening coverage and `opening_unknown` with partial coverage. Omit this option for `dependencyBasis: current_only`.

### Action release ledger

For `pd_incident_action_records`, a service ledger can replace per-invocation assignments if it explicitly guarantees which version every invocation created within each interval used.

```json
{"incident":"I1","catalog":{"service":"A","coverage":"partial","versionAtCreation":[{"action":"B","version":"v3","from":1699996500,"until":1700000000}]}}
```

Intervals include `from` and exclude `until`. Windows for the same action cannot overlap. Missing creation timestamps and gaps leave invocations unbound. This requires authoritative version-at-creation semantics. Use the exact invocation ID mode for pinned versions, exceptions or uncertain cutovers.

Both action modes report `queueSeconds` from queued to running and `executionSeconds` from running to completed, aborted or error. The collector checks transition order and computes elapsed time with up to nine fractional digits, then reports whole elapsed seconds. Finer precision is rejected. Missing or conflicting timings leave both values null with `timingStatus` explaining why. Recorded durations cannot establish incident impact.

Did a completed invocation start after an earlier error or abort? In `followUp`, use zero-based `actionIndex` and `recordIndex` to locate each bound error or abort in `actions` and its `records`. `later` indexes completed records of that same version created strictly after the unsuccessful invocation ended. A completion already underway at the time of the error does not qualify. The comparison retains fractional timestamps even though `createdAt` displays whole seconds.

`uncertainOrder` identifies ties, conflicting timings or missing comparison timestamps. Unrelated missing transitions such as queue entry do not prevent comparison. `verifyVersion` indexes completed `unbound` rows of the same action whose timing does not rule them out. Empty lists describe the returned sample only. The records cannot establish a retry relationship or an incident recovery.

### Service classification

For `pd_team_field_backlog`, authorize up to 12 service IDs and map observed class field values to policy classes.

```json
{"services":["A","B"],"classField":"TIER","classes":[{"value":"p0","class":"critical"},{"value":"p3","class":"experimental"}],"policy":{"version":"v2","rules":[{"rule":"r1","class":"critical","field":"ONCALL"}]}}
```

This mode reads service detail and custom fields for every selected ID, at most 24 reads. Only a single string with an exact mapping can select a class. Unmapped or absent labels put the service and its teams in `needsClassification` and set `classificationCoverage` to partial. Known classes without rules appear in `notApplicable`. More than 24 applicable pairs abort the collection. The host still supplies the authorized mapping and policy. Field values remain private.

### Update schedule

For `pd_incident_update_deadlines`, reuse a policy with offsets from the incident's recorded opening. Expand each commitment across explicit channels, up to 40 unique commitment/channel pairs.

```json
{"incident":"I1","schedule":{"offsets":[{"commitment":"first","minutesAfterOpening":15,"channels":["A","B"]}]},"publications":{"incident":"I1","cutoff":1700000000,"channels":[{"channel":"A","coverage":"complete"},{"channel":"B","coverage":"partial"}],"records":[{"incident":"I1","commitment":"first","channel":"A","at":1699997000}]}}
```

The host still supplies agreed deadlines, actual receipts, coverage and cutoff. A missing channel has unknown coverage.

## Incremental local evidence

Enable [encrypted history](../history.md) and use a distinct `journal` account and stream per authorized source. These three modes make no network requests. Keep the same stream across consecutive collections. Evidence files may supply `log`, `queue` or `after` while the selection stays fixed.

For shifts and reviews, start with a snapshot using `afterCutoff: null`. Then supply only new records strictly after the previous inclusive cutoff and through the next cutoff. Set `afterCutoff` to the previous cutoff. Gaps, expired or absent required baselines, repeated intervals, out-of-window rows and accumulated overflow fail closed. Partial coverage persists. For corrections or reset, choose a new stream and provide a new snapshot.

**Shift acknowledgments.** For `pd_shift_ack_deadlines`, the shift interval and deadline are part of the history key. The host still supplies the shift policy, coverage and transfer events. The total limit is 48 events.

```json
{"journal":{"account":"acme","stream":"west"},"shift":"morning","start":1699996400,"end":1700000000,"deadlineMinutes":15,"log":{"shift":"morning","afterCutoff":null,"cutoff":1699999900,"coverage":"complete","events":[{"transfer":"t1","type":"request","at":1699998800}]}}
```

The next `log` can be just `{"shift":"morning","afterCutoff":1699999900,"cutoff":1700000000,"coverage":"complete","events":[{"transfer":"t1","type":"ack","at":1700000000}]}`.

**Incident reviews.** For `pd_incident_pair_review_queue`, keep up to 40 nominations and 60 decisions across all batches. Supply actual nominations, judgments and coverage for the same review scope.

```json
{"journal":{"account":"acme","stream":"west"},"queue":{"afterCutoff":null,"cutoff":1699999900,"coverage":"complete","nominations":[{"a":"A","b":"B","group":"g1","at":1699996400}],"decisions":[]}}
```

A later `queue` can be `{"afterCutoff":1699999900,"cutoff":1700000000,"coverage":"complete","nominations":[],"decisions":[{"a":"B","b":"A","decision":"confirmed","at":1699999990}]}`.

To resolve a conflict, give each decision a unique `id` across the queue. Append a later decision such as `{"a":"A","b":"B","id":"r1","at":1700000010,"decision":"confirmed","supersedes":["v1","v2"]}` within the cutoff. This works for snapshots and journals. The resolution must reference exactly all active votes for the pair, including repeated votes, with complete history and no simultaneous vote. Missing, stale, anonymous or foreign references cannot resolve a conflict. The answer records the replaced votes and the journal keeps all original rows. A subsequent opposite vote reopens review. A new resolution then references the prior applied resolution and all other active votes.

**Rehearsals.** For `pd_rehearsal_regressions`, provide just the newest real report with complete step parameters. The first observation per workflow seeds history without a comparison. Each later report must be strictly newer. Expiry requires another baseline.

```json
{"journal":{"account":"acme","stream":"west"},"after":{"workflow":"failover","at":1699996400,"steps":[{"step":"A","criterion":"elapsed","version":"v1","parameters":[{"key":"seconds","value":60}],"result":"pass"}]}}
```

The rehearsal journal retains the latest full report plus up to six earlier sets of condition hashes and results. The next comparison covers up to eight reports. For a one-time comparison, add an optional `earlier` array of up to six reports in increasing time order before `before` for the same workflow. Each `series` row follows the current step, criterion, version and typed parameters across comparable reports. Read `failures` out of `known`. Unknown outcomes break alternations and stay outside the denominator. The immediate comparison still describes the two latest reports.
