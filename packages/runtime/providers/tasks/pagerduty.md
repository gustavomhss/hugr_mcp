# PagerDuty incident and service decisions

Try a simulated case from the repository root with `node packages/runtime/test/provider-tasks.mjs pd_dependency_paths`. The [eight examples](./pagerduty.examples.mjs) include the selection options and expected results. Use the [experimental launcher](../README.md) with host-bound inputs and call each tool with `{}`. No live account was used for these checks.

For direct and hybrid reads, set a read-only REST API token in `PAGERDUTY_API_TOKEN` for the authorized account and select `{"region":"us"}` or `{"region":"eu"}`. Local reports use an empty connection and no credentials. Confirm the token's account, visibility and permissions against the [PagerDuty REST v2 specification](https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json). Only GET requests are used. Each incident lookup uses `/incidents/{id}` with incident read access. Service detail, dependency and field reads require service read access. Failures abort the batch. Multiple reads can span updates.

Use opaque, non-personal identifiers for the same account. Answers can include resource IDs, aliases and timestamps. Keep personal details, credentials and free text out of imports. The host attests to coverage through each cutoff. Choose `partial` when uncertain. All times are Unix seconds and receipt cutoffs are inclusive. Named records below can come from [independent evidence files](../history.md). The runtime rejects oversized reports.

## Current technical dependencies

`pd_dependency_paths` (direct) takes up to 12 selected service IDs and 1–4 focus IDs within that set. For example, use `{"services":["A","B","C","D"],"focus":["D"]}`. It reads `/service_dependencies/technical_services/{id}` once per selection, using dependent → supporting direction. The answer retains cycle edges, choosing one shortest observed path per non-focus service, breaking ties lexicographically by ID. Lists omitting business services or out-of-selection dependencies are flagged on the path. A missing path only describes the visible selected graph.

## Incident reports combining provider and independent records

- `pd_incident_deployment_candidates` reads the incident and its service's current dependencies. Supply the incident environment, lookback (1–10,080 minutes) and `deployments` (up to 48 rows). The window includes its start and excludes incident creation. A production dependency deployment ten minutes earlier qualifies ahead of a test deployment one minute earlier. Exclusions retain the reason. Creation is a time reference, not proof of outage onset or cause. Historical or indirect dependencies can differ.
- `pd_incident_action_records` additionally requires permission to list Automation Actions invocations. It reads `/automation_actions/invocations?incident_id=…` and matches the incident, service, action and exact invocation IDs to the version bindings in `catalog` (up to 24 definitions). Supply associations from an authorized version ledger. The API returns at most 25 recent records. A full window, incomplete catalog or unresolved version can leave missing evidence inconclusive. `association_only` means no matching invocation was observed. `recorded` preserves states including queued and aborted. Creation time is null when unavailable. No execution or success follows from an association.
- `pd_incident_update_deadlines` anchors the supplied `schedule` (40 commitments) and `publications` (120 receipts) to the incident opening. The earliest eligible receipt for the same incident, commitment and channel determines timeliness. With incomplete coverage only a timely receipt can establish timeliness. The next deadline covers outstanding scheduled commitments at or after the cutoff, including uncovered channels. A receipt cannot prove delivery.

## Service catalog review

`pd_team_field_backlog` (hybrid) takes classified `services` and a versioned `policy` of required field IDs per class. Maximum 12 services, 12 rules and 24 applicable pairs. For each applicable service, `/services/{id}` supplies current team ownership and `/services/{id}/custom_fields/values` supplies presence. Null, blank or empty values are missing. Zero and false count as present. Omitted observations remain unknown. Team lists reference zero-based backlog positions. A null group covers unresolved ownership and empty team lists, distinguished in the backlog. Presence does not validate field correctness.

## Local records

- `pd_shift_ack_deadlines` pairs up to 48 events in a shift `log` by transfer ID. Requests must fall within the shift, excluding its end. Acknowledgments may arrive later. A request exactly at its deadline remains pending. Partial coverage leaves unacknowledged requests unknown.
- `pd_incident_pair_review_queue` requires a `queue` of up to 40 nominations and 60 decisions. Reversed pairs share the earliest nomination across groups. Earlier decisions cannot close a new review. Conflicting judgments or partial history keep the pair in the queue.
- `pd_rehearsal_regressions` aligns `before` and `after` by workflow and step ID (32 steps per report, five typed parameters each). Only a pass followed by failure under the same criterion, version and complete parameter set counts. Changed thresholds, unknown outcomes and unpaired steps remain separate.
