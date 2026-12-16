# PagerDuty decision collection

Use a read-only REST API token for the authorized account in `PAGERDUTY_API_TOKEN` and a connection such as `{"region":"us"}` or `{"region":"eu"}`. The host selects resources, confirms the token's account and supplies non-sensitive aliases. `account` is a label. API access determines visibility. Use the [PagerDuty REST v2 schema](https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json) for each GET below. The permission names describe equivalent read access. This transport uses API token authentication.

[Worked options, mock responses and queries](./pagerduty.examples.mjs) use synthetic data. Windows are half-open Unix seconds except for the on-call audit. All completeness flags are host attestations and should be false when uncertain. Keep independent evidence from the same account, incident and service. Use opaque aliases for all host labels. Generated aliases are per snapshot, starting at 1 for members and business services sorted by ID, and in observation order for alerts, groups, teams and policies. Account names, summaries and responder IDs stay outside the decision. Individual reads can race with updates. Restart for a new snapshot.

## Start without historical exports

[Four executable tasks](./pagerduty.tasks.mjs) pair these host options with synthetic reads and expected answers. Use the same credentials, region and permissions as below. The first three modes exclude historical fields and history switches. Omit `mode` to use the full comparisons instead.

| Decision | Example host options | What the read establishes |
| --- | --- | --- |
| `incident_health_snapshot` | `{"mode":"current_impacts","incidentId":"case1","incident":"PINC1","serviceId":{"fromIncident":true}}` | `currentImpacts` lists visible impacted business services and their count. Even zero leaves recovery unknown for any threshold. The historical `services` array is empty. |
| `incident_context` | `{"mode":"current_context","incidentId":"case1","incident":"PINC1","serviceId":{"fromIncident":true}}` | `current` compares the policy and team references on the incident and service at collection. Missing incident references stay unknown. No opening record or change timeline is inferred. |
| `alert_grouping_diagnosis` | `{"mode":"observed_groups","service":"api","serviceId":"PSERVICE","start":1699996400,"end":1700000000}` | `observed.groups` ranks parent incidents by visible alert count with first and last alert times. Incident discovery starts at `start` unless the host explicitly supplies an earlier `since`. Earlier incidents or suppressed alerts can be missed. Mixing stays unknown. |
| `oncall_program_health_audit` | `{"team":"ops","teamId":"PTEAM","scheduleIds":"for_team","trailingMinutes":240}` | The host fixes a window ending at the last whole minute boundary before or at collection. Choose 1–44,640 minutes in place of both `start` and `end`. Use explicit schedule IDs for a subset. |

With `bindScope: true` send `{}` for the first three modes and `{"multiplier":2}` for on-call load. The first three answers remain partial. Restart for a new observation or rolling window.

## pagerduty/incident_health_snapshot

Hybrid. `GET /incidents/{id}` and `GET /incidents/{id}/business_services/impacts` require incident read access (`incidents.read`). Set the real `incident` ID, expected technical `serviceId`, and public `incidentId` alias. The API supplies the opening time and currently impacted business services. Add previously impacted business service IDs in `historicalServiceIds` and supply independent status `intervals` by business service ID through `cutoff`. Maximum eight services and 32 intervals. A non-null impact cursor fails collection.

`servicesComplete` covers the entire historical membership and `historyComplete` covers the interval export. Only `impacted` rows on a complete cursor page identify current impacts. A `not_impacted` row supplies no historical duration. Missing history leaves gaps. Neither incident resolution nor a point observation proves sustained recovery.

Historical reports retain each service's decision through the exclusive `cutoff`. The `impactIntervals` list merges adjacent periods of consistent impact and excludes gaps, unknown states and conflicts. When collected, `currentImpact` shows the separate observation at `observedAt`. A missing service row means `unobserved`. The `diverges` flag compares the two impact states and is null when either is uncertain. A stable service observed impacted later keeps its historical duration. The sample leaves `relapseAt` null and adds nothing to `relapseTimes`.

## pagerduty/incident_context

Hybrid. Supply the same incident and service selectors plus `account`. Read the opening timestamp and check service identity via `GET /incidents/{id}` (`incidents.read`). `GET /services/{id}` (`services.read`) supplies current policy and team IDs. Supply independently recorded `opening` policy and teams (null when unknown), up to 31 `previous` service intervals, `historyComplete`, and a `current` version with independently known start and matching policy/team IDs. A null current record limits the current observation to capture time and makes coverage partial. Use up to eight teams per record. The incident's present policy cannot establish its opening policy.

The `summary` compares policy and teams independently against the incident. `differentSeconds` and `unknownSeconds` cover opening through capture, using exclusive interval ends. Gaps, overlaps, conflicts and missing values contribute unknown time. `atCapture` uses only the state at capture. Current-only reads leave the entire elapsed interval unknown.

How long did the service differ from the opening record in **either** field? In historical mode, `jointDrift.confirmed` counts that time once even if both fields differ. A mismatch in one field suffices when the other is unknown. Adjacent mismatches form one episode even if the reason changes. `longest` gives the earliest longest positive interval, or null when none was observed. `atCapture` describes only the final instant.

Compare `includingUnknown` to see how gaps could connect episodes if every unresolved interval differed. Two ten-minute mismatches separated by a five-minute gap give a confirmed longest interval of ten minutes and a possible continuous span of 25 minutes. Both calculations depend on the supplied intervals. Omitted versions could change them. Current-only observations have no `jointDrift`. The field is also omitted when the extra detail would crowd out the original timeline.

## pagerduty/alert_grouping_diagnosis

Hybrid. Set `account`, `service` alias, real `serviceId`, and `since <= start < end`. `GET /incidents` filters by service and incident creation from since through end (maximum 90 days, 26 incidents). `GET /incidents/{id}/alerts` supplies alert times and parent incident groups (100 alerts per incident, 48 in the comparison window). Both use `incidents.read`. Supply historical `versions` (up to 12), independent `reviews` (up to 64 by alert ID), `versionsComplete` and `reviewsComplete`.

The decision compares two adjacent versions. Each period retains its alert count and review gaps. Its group count and classifications include only parents observed exclusively in that period. Parents present on both sides appear once in `crossPeriod`. Two different unambiguous labels across the group prove mixing. With incomplete coverage or ambiguous labels, agreement remains unresolved. Groups reflect current parentage and may include manual merges. Earlier incidents and suppressed alerts without incidents can escape discovery. Leave `cohortComplete` false unless independent records establish coverage of the whole alert cohort. Partial results can identify observed mixing.

## pagerduty/oncall_program_health_audit

Direct for the current team roster and explicitly selected schedules. Set `team` alias, real `teamId`, one to 12 unique `scheduleIds`, `start` and `end` in **Unix minutes** (up to 31 days). `GET /teams/{id}/members` (`teams.read`) returns up to 32 members. `GET /schedules/{id}` (`schedules.read`) supplies the final rendered entries with overrides already applied. Each schedule must belong to that team. Up to 96 whole-minute shifts across schedules are accepted. Off-roster assignments fail collection. The comparison describes scheduled time for the selected program, without reconstructing earlier membership or measuring response work.

Each member's `sharePercent` uses their distinct scheduled minutes divided by the sum of all members' distinct minutes, rounded to two decimal places. It requires a complete roster, complete shifts and substitutions and a positive total. Otherwise all shares are null. A zero median leaves `above` unknown even when shares are available.

When all selected shifts, substitutions and roster entries are known, `staffing` partitions the window into `uncoveredMinutes`, `soloMinutes` and `sharedMinutes`. An assignee covering two rotations at the same instant counts once. `soleAssignees` ranks people by the additional minutes that would go uncovered without them, holding other assignments fixed. `longestGap` gives the earliest longest uncovered interval in Unix minutes, or null for full coverage.

For example, with five people in the first hour, one person covering two overlapping rotations in the second hour and nobody in the third, the team has 60 shared, 60 solo and 60 uncovered minutes. Small teams can have exact staffing counts even when the roster is too small for a median comparison. A missing staffing field leaves coverage unresolved. This describes the selected program as a whole. Concurrent assignments may cover different services.

## Optional host discovery

Use these alternatives only when the credential and operator authorize the entire selected scope. Keep the original explicit IDs to pin a service or select a subset of schedules. All other inputs, aliases and client query fields stay the same.

* For incident context and health, set `"serviceId":{"fromIncident":true}` to use the technical service returned by the existing [incident read](https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json#L44360). Verify the incident belongs to the intended service before attaching independent records. History uses a separate slot and checks the service against the prior capture before reuse. After expiry a new capture starts without that check.
* For grouping, set `"serviceId":{"fromIncident":"PINC1"}` to look up the service of that authorized example incident with one additional incident read. This authorizes the service-wide window. The example does not constrain the cohort or supply any review. Every listed incident and alert must match the discovered service.
* For on-call, set `"scheduleIds":"for_team"` to read [schedules](https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json#L55563) with `team_ids[]` fixed to the host team. The collector requires one to 12 distinct visible schedules across complete pages, reads them in sorted ID order and verifies team membership on each detail. Empty, oversized, inconsistent or foreign selections fail. Check credential visibility before interpreting this as the whole team's program.

## Optional history and independent records

Both history switches default to disabled and require the host history store when enabled. [Two successive captures](./pagerduty.history.examples.mjs) demonstrate each option. A cold or expired history can give a partial answer. Host evidence files can supply any subset of the fields listed below. Keep API selectors, aliases, switches and grouping windows in the static host configuration. No imported field changes a GET request.

| Decision | Allowed evidence fields | Independent source |
| --- | --- | --- |
| `incident_health_snapshot` | `cutoff`, `historicalServiceIds`, `intervals`, `servicesComplete`, `historyComplete` | Service-impact ledger and status intervals through the specified exclusive cutoff |
| `incident_context` | `opening`, `previous`, `current`, `historyComplete` | Opening record and effective-dated service changes, with an attested start for the active policy and team set |
| `alert_grouping_diagnosis` | `versions`, `reviews`, `versionsComplete`, `reviewsComplete`, `cohortComplete` | Effective grouping revisions, independently reviewed problem labels and cohort completeness checks |

Set `rememberImpacts: true` to retain affected business service IDs for the incident. Subsequent sessions union these with new impacts and host history, even after the API returns no impacts. Supply `historicalServiceIds: []` if no additional IDs are known. Supply the full interval export for every cutoff. The store keeps membership only. Polling can miss impacts between reads, so an exhaustive list still requires independent confirmation.

Set `rememberPolicies: true` to retain closed service versions and the last observed policy and teams. Send only newly closed versions in `previous` while the store is available. Exact repeats are safe. A previously corroborated `current` record can establish a span from its independently supplied start to the prior capture. The next capture leaves any intervening time uncovered unless an independent record explicitly covers it. A later matching closure can fill that gap. Without a known start, the last sample can detect inconsistent backdated records but supplies no duration. Conflicting or overlapping records, changed incident opening times and exceeded bounds fail collection. Keep the source ledger for reinitialization.

Grouping uses evidence import only. Observing parent incidents repeatedly cannot establish effective configuration changes or independently reviewed problem labels.
