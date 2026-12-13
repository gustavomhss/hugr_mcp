# PagerDuty decision collection

Use a read-only REST API token for the authorized account in `PAGERDUTY_API_TOKEN` and a connection such as `{"region":"us"}` or `{"region":"eu"}`. The host selects resources, confirms the token's account and supplies non-sensitive aliases. `account` is a label. API access determines visibility. Use the [PagerDuty REST v2 schema](https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json) for each GET below. The permission names describe equivalent read access. This transport uses API token authentication.

[Worked options, mock responses and queries](./pagerduty.examples.mjs) use synthetic data. Windows are half-open Unix seconds except for the on-call audit. All completeness flags are host attestations and should be false when uncertain. Keep independent evidence from the same account, incident and service. Use opaque aliases for all host labels. Generated aliases are per snapshot, starting at 1 for members and business services sorted by ID, and in observation order for alerts, groups, teams and policies. Account names, summaries and responder IDs stay outside the decision. Individual reads can race with updates. Restart for a new snapshot.

## pagerduty/incident_health_snapshot

Hybrid. `GET /incidents/{id}` and `GET /incidents/{id}/business_services/impacts` require incident read access (`incidents.read`). Set the real `incident` ID, expected technical `serviceId`, and public `incidentId` alias. The API supplies the opening time and currently impacted business services. Add previously impacted business service IDs in `historicalServiceIds` and supply independent status `intervals` by business service ID through `cutoff`. Maximum eight services and 32 intervals. A non-null impact cursor fails collection.

`servicesComplete` covers the entire historical membership and `historyComplete` covers the interval export. Current impacts identify services only. Missing history leaves gaps. Neither incident resolution nor a point observation proves sustained recovery.

## pagerduty/incident_context

Hybrid. Supply the same incident and service selectors plus `account`. Read the opening timestamp and check service identity via `GET /incidents/{id}` (`incidents.read`). `GET /services/{id}` (`services.read`) supplies current policy and team IDs. Supply independently recorded `opening` policy and teams (null when unknown), up to 31 `previous` service intervals, `historyComplete`, and a `current` version with independently known start and matching policy/team IDs. A null current record limits the current observation to capture time and makes coverage partial. Use up to eight teams per record. The incident's present policy cannot establish its opening policy.

## pagerduty/alert_grouping_diagnosis

Hybrid. Set `account`, `service` alias, real `serviceId`, and `since <= start < end`. `GET /incidents` filters by service and incident creation from since through end (maximum 90 days, 26 incidents). `GET /incidents/{id}/alerts` supplies alert times and parent incident groups (100 alerts per incident, 48 in the comparison window). Both use `incidents.read`. Supply historical `versions` (up to 12), independent `reviews` (up to 64 by alert ID), `versionsComplete` and `reviewsComplete`.

The decision compares two adjacent versions. Groups reflect current parentage and may include manual merges. Earlier incidents and suppressed alerts without incidents can escape discovery. Leave `cohortComplete` false unless independent records establish coverage of the whole alert cohort. Partial results can identify observed mixing.

## pagerduty/oncall_program_health_audit

Direct for the current team roster and explicitly selected schedules. Set `team` alias, real `teamId`, one to 12 unique `scheduleIds`, `start` and `end` in **Unix minutes** (up to 31 days). `GET /teams/{id}/members` (`teams.read`) returns up to 32 members. `GET /schedules/{id}` (`schedules.read`) supplies the final rendered entries with overrides already applied. Each schedule must belong to that team. Up to 96 whole-minute shifts across schedules are accepted. Off-roster assignments fail collection. The comparison describes scheduled time for the selected program, without reconstructing earlier membership or measuring response work.
