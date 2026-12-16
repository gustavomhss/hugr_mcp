# Sentry operator questions

Use the [seven synthetic examples](./sentry.examples.mjs) for exact host options, expected results and mocks. Each MCP call takes `{}`. The host chooses the scope before collection. Use non-sensitive aliases of up to 24 letters, digits, underscores or hyphens starting with a letter or digit. Times are Unix seconds unless marked `Us` for microseconds.

## Authorized API reads

For issue and activity reads, set the host's `SENTRY_AUTH_TOKEN` with `event:read` and the matching Sentry region. Other reads list their required permissions below. Provide your organization slug and positive decimal project and issue IDs as strings. The collectors use [organization issues](https://docs.sentry.io/api/events/list-an-organizations-issues/) and require a valid next [pagination link](https://docs.sentry.io/api/pagination/) on every issue and event list, even the last. They keep the original filters and use only the cursor. Permission errors, malformed lists, duplicate IDs, invalid times and foreign projects abort the read. Retention and changes during collection can affect observations. Observations from separate reads are not atomic.

Provider issue and event references in results use `g` or `e` followed by the first 22 lowercase hex digits of SHA-256 over the exact UTF-8 ID. Compare with locally hashed IDs to identify a row. These references can be guessable. No titles, assignee identities, comments or event bodies are published.

- **sentry/error_backlog_overview** selects up to 12 unresolved [error issues](https://docs.sentry.io/concepts/search/searchable-properties/issues/) ordered by last seen across one project. It checks each [event list](https://docs.sentry.io/api/events/list-an-issues-events/) over the previous `days` (1–90, start inclusive, end exclusive) and [activity feed](https://docs.sentry.io/api/events/list-an-issues-activity/), at most 100 of each and 25 requests total. `moreIssues` limits the review to the returned cohort. `moreEvents` makes the event count a minimum. Active unassigned issues go to triage. Within triage, larger `eventsSinceRemoval` counts rank first, keeping the original order on ties. This counts observed events strictly after the latest recorded unassignment consistent with current ownership and last-seen evidence. A complete nonempty event list must include an event matching lastSeen to the microsecond. A discrepancy requires confirmation and leaves the count unknown. An extra page, a removal before the lookback or an event tied with removal makes `removalCountBasis` a lower bound. A missing removal or conflicting evidence leaves the count null. Exact counts concern the recorded removal and observed feed only. An older last-seen date and empty recent list suggest cleanup review. Null last-seen dates, inconsistent observations and conflicts between current ownership and latest [assignment changes](https://github.com/getsentry/sentry/blob/master/src/sentry/types/activity.py) require confirmation. A capped feed or missing first-seen marker flags partial history separately. No marker certifies that all changes were recorded. No assignment or cleanup occurs.
- **sentry/issue_triage_and_forensics** checks the [issue identity](https://docs.sentry.io/api/events/retrieve-an-issue/), lists up to 20 events in `[start,end)` over at most 14 days, then checks each [event detail](https://docs.sentry.io/api/events/retrieve-an-issue-event/), up to 22 reads. Results rank by descending listed creation time, then ascending event pseudonym. `listPosition` keeps the original one-based position. `offsetUs` is detail minus list time. Both identities and timestamps must agree within the inclusive `toleranceSeconds` (0–3600). A difference of six seconds fails a five-second limit. `latestEligible` lists all eligible event references tied at the latest listed microsecond. Pseudonym order is for display only. Selection stays null when none qualify or more than one shares that instant. `moreEvents` means additional events remain unchecked.
- **sentry/pre_deploy_baseline_snapshot** combines the independently supplied release manifest (inline or through the `manifest` evidence field) with provider reads before rollout, with up to 16 unique project aliases and IDs. Use a null project ID for a missing mapping. It counts unresolved issues in the selected environment across versions, reading up to two pages of 100 per mapped project. The release labels the baseline. The collection timestamp applies to the batch. Counts above `limit` are flagged even if only lower bounds. Any further page or missing mapping suppresses the exact total. For example, 10, at least 11 and one unmapped project give a minimum of 21. Retain the answer or enable [encrypted history](../history.md) for later comparison.

## Local input modes

These four checks take authorized normalized evidence without a provider token. The named evidence arrays or objects can be imported from a host evidence file. Preserve scope labels from the original records. These checks cover only the supplied batch and cannot establish provenance or completeness independently.

- **sentry/incident_triage** joins up to 32 `incidents` and 32 `rules` in one report. Use a null returned incident or rule reference for unknown data. Only a matching incident identity can trigger a rule recheck. A lookup for R7 that returned R8 leaves every incident referencing R7 pending. Rechecks rank by affected count then requested alias. Only explicit `absent` outcomes count toward confirmed absence, per incident.
- **sentry/postmortem_builder** selects an incident from up to 32 `transitions`. Use distinct record IDs and comparable detection, acknowledgement, mitigation and resolution definitions. Other incident records are excluded by ID. Identical times corroborate a milestone. `ranges` gives minimum and maximum seconds per phase across `validTimelines`, the distinct nondecreasing combinations of recorded times no later than collection. At most 4,096 combinations are possible. Conflicts remain visible. A phase is `dominant` only when strictly longest in every valid timeline. Without a complete valid timeline, ranges and dominance are unknown. For one unambiguous timeline, `longest` retains all ties. For conflicting records, only a dominant phase ranks. Ordered detection and resolution alone suffice for total elapsed seconds.
- **sentry/prevent_security_context** compares the repository alias against source metadata on up to eight `batches` of 16 existing finding labels each. A null source is unknown. External and unknown batches remain separate. No matching batch gives a null summary. For matching batches, `inScope.critical` lists pending critical finding IDs by batch and `inScope.needsSeverity` lists pending IDs whose severity is unknown. Repeated finding IDs within the selected repository are rejected to avoid double counting. This check neither scans repositories nor infers exposure.
- **sentry/replay_evidence_harvest** is a local integration check. It requires `synthetic: true` and fictitious data only. Provide separate `errors`, `links` and `index` fixtures of at most 32 rows each. An unknown or different example on any fixture blocks all confirmations. Matching issue keys across disputed sources are shown as collisions. Missing links or index rows only describe fixture gaps. No real sessions are accessed.

## Optional preparation from existing records

These examples show complete `options`. Choose one input form per question. The release and workflow examples require the host's Sentry connection, for example `{"region":"global"}`, and token. The summaries, flat labels and paired CI exports run locally. The [automation tests](./sentry.automation.test.mjs) use simulated HTTP and synthetic exports.

### Direct pre-deploy baseline with registered release projects

```json
{"organization":"acme","release":"v2","environment":"prod","limit":10,
 "releaseProjects":{"version":"api@2.0.0","slugs":["api","web"]}}
```

With `project:read` and `event:read`, the collector reads [one organization release](https://docs.sentry.io/api/releases/retrieve-an-organizations-release/) and resolves IDs for the listed slugs. The host supplies the exact version, the independent rollout list and the threshold. Use non-sensitive slugs since they serve as project aliases in the answer. `release` stays a display alias. The version must already exist in Sentry. The host list allows 1–15 slugs, leaving room for up to 31 reads. The release response can contain up to 16 projects. A wrong version or duplicate mapping aborts. Missing slugs remain unmapped and issue counts still span versions. `minimumTotal` and `exactTotal` apply to the selection. `excludedProjects` counts additional release projects without naming or querying them. `releaseExactTotal` requires zero exclusions and an exact selection. The manifest-only mode leaves both release membership fields null.

### Incident triage with explicit workflow references

```json
{"report":"run1","workflowScope":{"organizationId":"111","allowedIds":["101"]},
 "workflowIncidents":[
   {"incident":"I1","returnedIncident":"I1","organizationId":"111","workflowId":"101"},
   {"incident":"I2","returnedIncident":"I2","organizationId":"111","workflowId":"101"}]}
```

This hybrid mode needs `alerts:read`. Supply independent incident observations with explicit Sentry workflow IDs. Legacy metric rule IDs, detector IDs and generic rule aliases belong to different namespaces. Keep the original local mode for those reports. Only the host can set `workflowScope`. The collector [fetches the alert](https://docs.sentry.io/api/monitors/fetch-an-alert/) once per allowed workflow referenced by an identity-matched incident, up to 32 reads. It checks organization and alert type, then compares returned IDs. Workflow references use the hash convention above with prefix `w`. A 404 leaves the lookup unknown. Other request errors abort. Matching incident identities with out-of-list references move to `scopeReview` with reason `outside_scope`. Both `scopeReview` and `recheck` group and rank affected incidents by rule. Only authorized uncertain lookups enter the hybrid recheck queue. This checks current identity only and cannot establish which rule fired.

### Incident phases from structured milestone logs

```json
{"incident":"I1","incidentLogs":{"organization":"acme","projectId":"123","projectSlug":"shop",
 "environment":"prod","start":1699999700,"end":1700000000}}
```

This direct mode uses `org:read` to query [Explore](https://docs.sentry.io/api/explore/query-explore-events-in-table-format/) for [structured logs](https://docs.sentry.io/concepts/search/searchable-properties/logs/) marked with `incident.alias` equal to the selected alias. Use it when your incident workflow already records these string attributes. A detection record could contain the following values.

```json
{"incident.alias":"I1","incident.record":"record-1","incident.source":"timeline",
 "incident.milestone":"detected","incident.seconds":"1699999715"}
```

Use one unique record per observation. The milestone must be `detected`, `acknowledged`, `mitigated` or `resolved`. The explicit milestone time is a whole Unix second, no later than the log timestamp. Both must be in the selected interval. Record and source references use the hash convention above with prefixes `t` and `s`. The collector reads at most eight pages and 32 records in total. It rejects explicit partial scans, reported ingestion gaps, duplicate records and scope discrepancies. Empty results leave the milestones missing. Retention and instrumentation gaps may omit records. Sentry does not supply these custom attributes automatically.

### Incident phases from designated issue notes

```json
{"incident":"I1","issueNotes":{"organization":"acme","projectId":"123","issueId":"77",
 "start":1699999700,"end":1700000000,
 "markers":[{"activityId":"4","milestone":"acknowledged"}]},
 "transitions":[{"record":"ref1","source":"review","incident":"I1","milestone":"detected","at":1699999715}]}
```

Use this hybrid mode when your responders record a milestone by creating a specific issue note at that moment. The host identifies each activity ID and the milestone it marks. With `event:read`, the collector [checks the issue and project](https://docs.sentry.io/api/events/retrieve-an-issue/) and reads [up to 100 recent activities](https://docs.sentry.io/api/events/list-an-issues-activity/). Each selected ID must occur once as a note inside the interval. Missing or ambiguous markers abort the read. Use the local mode for older records beyond this cap. Each note contributes its creation time rounded down to the Unix second, a hashed activity reference prefixed with `a` and source `sentry-note`. Subsecond ordering is lost. Optional independent `transitions` share the 32-record cap with the selected notes. The collector ignores note text, assignments and issue status.

For both incident modes and the synthetic issue index below, `[start,end)` spans at most 14 days and must end by the start of collection. Set scope and IDs in host options. See the [simulated API checks](./sentry-api.test.mjs) for successful and rejected reads.

### Postmortem from incident summaries

```json
{"incident":"I1","summaries":[
  {"record":"r1","source":"timeline","incident":"I1","detectedAt":"2023-11-14T21:13:20Z",
   "acknowledgedAt":1699996700,"mitigatedAt":1699997600,"resolvedAt":1700000000},
  {"record":"r2","source":"review","incident":"I1","mitigatedAt":1699998800}]}
```

Each row supplies at least one explicit milestone in Unix seconds or ISO 8601 at whole-second precision with a zone. Null and omitted times add no transition. The collector expands at most 32 transitions and appends `-d`, `-a`, `-m` or `-r` to each unique record alias (up to 22 characters). Preserve the incident and source of each record and verify milestone definitions are comparable. The two mitigation times above remain a conflict.

### Match existing batches to an active repository

```json
{"repositoryScope":{"organizationId":"111","name":"acme/shop"},
 "sourceBatches":[{"batch":"one","organizationId":"111","repositoryId":"123","capturedAt":1700000000,
   "findings":[{"finding":"F1","state":"pending","severity":"low"}]}]}
```

With `org:read`, this hybrid mode queries [active organization repositories](https://docs.sentry.io/api/organizations/list-an-organizations-repositories/) by the host-selected full name. It requires exactly one case-sensitive match across at most four pages of 100 repositories. A missing match, duplicate ID, nonterminal fourth page or repository created after a batch was captured aborts the comparison. The API supplies the current name-to-ID mapping only. A rename may affect historical comparisons.

Supply 1–8 authorized `sourceBatches`, inline or as independent evidence. Each must identify the same Sentry organization, a capture time no later than collection and a Sentry organization repository ID or null. Keep null IDs unknown. IDs from other namespaces, including code hosts and Prevent-specific identifiers, require independent mapping before use. Repository references use the hash convention above with prefix `r`. The collector reads no repository contents or findings. States and severities come entirely from the existing batch labels.

### Prevent from flat finding labels

```json
{"repository":"A","labels":[
  {"batch":"one","repository":"A","finding":"F1","state":"resolved","severity":"low"},
  {"batch":"two","repository":"B","finding":"F3","state":"pending","severity":"critical"}]}
```

Existing export rows group by batch with the original size and duplicate checks. Each batch requires one consistent source repository, which may be null. Use the original nested form for empty batches. Keep aliases unique across owners and supply the reported severity and state. This mode performs no scans.

### Check a synthetic CI example against its test issue index

```json
{"synthetic":true,"example":"toy","scopeAlias":"demo",
 "toyReferences":{"scopeAlias":"demo","replayAlias":"toy","capturedAt":1700000000,
   "references":{"state":"complete","errorAliases":["submit"]},
   "associations":{"state":"complete","records":[{"errorAlias":"submit","outcome":"linked","issueAlias":"gateway"}]}},
 "syntheticIndex":{"organization":"acme","projectId":"123","example":"toy",
   "start":1699999700,"end":1700000000,"issues":[{"issueAlias":"gateway","issueId":"77"}]}}
```

Use only a dedicated synthetic project with fictitious test data and a token restricted to that project with `event:read`. Supply the CI reference export below and the host's independent mapping of up to 32 test issue aliases to IDs. Set `end` to the export capture time. The collector reads [issue metadata](https://docs.sentry.io/api/events/retrieve-an-issue/) once per listed issue referenced by a selected error. At least one must be referenced. The project, ID and error category must match, and the issue's first and last occurrences must both lie inside that run. Use fresh issues for each example. The API cannot establish that an issue is synthetic or belongs to a particular example. The host is responsible for these assignments.

Status is current at collection. An HTTP 404 leaves presence unknown, and an unlisted alias remains missing. Different example aliases block confirmation even when the issue is present. This hybrid mode checks fixture consistency. The synthetic CI export supplies all error links. No replay, event detail or session endpoint is used.

### Replay from two synthetic CI exports

```json
{"synthetic":true,"example":"toy","scopeAlias":"demo",
 "toyReferences":{"scopeAlias":"demo","replayAlias":"toy","capturedAt":2000,
   "references":{"state":"complete","errorAliases":["submit"]},
   "associations":{"state":"complete","records":[{"errorAlias":"submit","outcome":"linked","issueAlias":"gateway"}]}},
 "toyIndex":{"scopeAlias":"demo","replayAlias":"other","capturedAt":2000,
   "issues":{"state":"complete","records":[{"issueAlias":"gateway","presence":"present","status":"resolved"}]}}}
```

Supply the two result objects in the [synthetic exercise format](../../test/utility/eight/replay.ts). Preserve both replay aliases and the shared scope and capture time. All three collections must declare complete coverage. A different replay alias still exposes collisions without confirming links. Each error retains the recorded association `outcome`, issue `presence` and `status`, with null for missing observations. Results distinguish `confirmed_unlinked`, `unknown_link`, `unknown_presence`, `confirmed_absent` and missing records. Only linked errors with positive presence and matching origins can be confirmed, regardless of issue status. Use fictitious records exclusively.

Older saved reports that lack required fields must be collected again before replay.

### Reading the review scenarios

These options are host settings. They leave the request scope, number of reads, client arguments and original rankings unchanged.

- **Assignment.** `postRemoval.latestOffsetUs` is last seen minus the latest consistent recorded removal, in microseconds. A strictly newer last-seen timestamp than the newest listed event can prove one additional post-removal event on a capped page. `minimumEvents` counts that witness once. A tie with removal has unknown order. Set `reviewAfterSeconds` to 1–7,776,000 whole seconds to ask if last activity reached that age since removal, inclusive. Omit it for null `reachedReviewAge`. Missing or inconsistent removal evidence also leaves this check null. Partial activity history can hide other ownership changes.
- **Release selection.** `minimumExcess` sums each project's excess over its own limit. Spare capacity in one project cannot offset another's excess. `exactExcess` requires all exact counts. Optional `resolutionBudget` (0–1,000,000,000 whole issues) adds `budgetReview`. Assuming one hypothetical resolution removes one unresolved issue and no new arrivals, each list maximizes the number of selected projects within limit by taking smallest excesses first, then alias order. `guaranteed` uses exact counts only. `optimistic` assumes lower bounds are exact and unmapped projects need no reductions. These are separate scenarios. Even the optimistic list missing a project proves insufficient budget. Without the option the scenario is omitted. Excluded release projects are outside both lists.
- **Incident.** `possibleLongest` preserves each distinct set of tied longest phases across feasible recorded times. Each inner list in `verifyMilestones` is one smallest set of timestamps whose confirmation would settle that result, assuming the confirmed values belong to a feasible timeline. An empty outer list means the result is already invariant, even for a tie. Null means no complete timeline fits. Values outside the recorded alternatives require a fresh review.

### Reconcile disputed records

The fields below are optional on earlier recordings. Each calculation uses the original sample. It makes no extra requests.

#### Which rule mismatches should I review together?

In `sentry_rule_rechecks`, `identityReview` groups mismatched requests connected by a requested or returned alias. For example, if A returns B, B returns A and C returns B, the three requests form one group with a cycle. B appears in `sharedReturns` because two distinct requests returned it. Ten incidents referring to A still represent only one request.

Groups rank by the number of affected identity-matched incidents and then the first request alias. The `requests` list contains only mismatches from those incidents. A chain's `end` is the final returned alias. Its own lookup supplies `terminal` when available. An unused mismatched lookup at that endpoint is marked `unused_mismatch`. A cycle has no endpoint. A match or explicit absence at the endpoint settles only its own lookup. The separate `recheck` and `scopeReview` lists retain their original meaning. No additional alias is queried.

#### Would the latest event change at a different clock tolerance?

In `sentry_latest_verified_event`, `clockReview.current` gives the inclusive range of whole-second tolerances that preserve the entire latest eligible set by list time. `tighter` and `wider` show the adjacent ranges where that set changes. Null means there is no such range within 0–3600 seconds. A newly eligible older event can leave the set unchanged. An offset of 5.000001 seconds requires at least six seconds. Missing times, identity conflicts and details outside the window never enter these scenarios.

At the configured tolerance, `detailLatest` ranks the same eligible events by detail time. `agreement` distinguishes identical sets, partial overlap, disjoint sets and no eligible events. Ties remain visible. The original `selected` still uses list time. Additional pages may change both rankings.

#### Can the largest pending and critical counts occur together?

In `sentry_prevent_batch_scope`, `scopeBounds` considers every assignment of whole unattributed batches to the selected repository that preserves unique finding aliases. A batch sharing even a resolved alias with a matched batch appears in `conflictsWithMatched` and cannot join under this assumption. External batches are always excluded. Two unattributed batches with a shared alias can each qualify alone.

For `pending` and `pendingCritical`, the minimum counts only known matches. The maximum allows unknown states to be pending and unknown severities to be critical. `smallestWitness` gives one smallest set of additional batches attaining that maximum, breaking ties by alias. `requiredForMaximum` lists the batches in every maximizing assignment. If one batch has three pending low labels and an incompatible batch has two pending critical labels, `jointlyAttainable` can be false. These bounds concern only the supplied labels. A zero minimum with `inScope: null` still means no batch was positively attributed. The calculation makes no claim about repository contents.

#### How many synthetic records need checking?

In `sentry_synthetic_replay_check`, `fixtureReview` is null when fixture origins disagree or are missing. Otherwise `indexChecks` ranks missing or uncertain issue records by the number of linked errors they could settle, with alias order breaking ties. `linkChecks` lists errors whose association still needs confirmation. Explicitly unlinked errors and confirmed absences are already decided. Issue status is independent of presence.

Assume each check supplies one conclusive record. Three errors sharing one missing issue and two more errors with unknown links need at least three checks. They need at most five if each unknown link introduces a different unseen issue. These are `minimumChecks` and `maximumChecks` for the synthetic example, independent of how many records fit in one export. The estimate triggers no further reads and uses no session data.
