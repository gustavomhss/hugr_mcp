# Cloudflare experimental read adapters

Use an account-restricted `CLOUDFLARE_API_TOKEN`, an empty connection object, and one authorized `accountId` per selection.
[Examples](./cloudflare.examples.mjs) show the exact host options, MCP queries and simulated responses.
Use non-sensitive aliases. Keep identifiers, DNS values, destinations and independent records on the trusted host.
Times are Unix seconds. Generated aliases are local to the snapshot. Completeness concerns the selected records returned
by the API, subject to retention, ingestion lag and concurrent changes. Unsupported shapes, inconsistent pagination,
read failures and overflows reject collection. No live account has been qualified.

## cloudflare/account_security_investigation — partial

With Audit Logs Read, fetch [account audit logs v2](https://developers.cloudflare.com/api/accounts/logs/audit/methods/list/)
for the half-open interval `[start,end)`. Up to eight cursor pages and 48 selected events. Supply independent
`history` with its own range, coverage and up to 72 membership or token intervals. For member links use Cloudflare
user IDs. For token links use token IDs. Dashboard and API-key user references and API-token/OAuth token references
are mapped separately. Unsupported actor contexts stay unknown. Current membership cannot establish historical access.

For unattended runs, `source.evidence.fields` can import `["history"]` from a trusted lifecycle ledger.
Keep the account and audit window in host options. Use `end: null` only where the ledger explicitly establishes
the link through its coverage cutoff. A gap between membership polls does not establish continuity.

## cloudflare/connectivity_investigation — direct

With Cloudflare DEX Read, map 1–24 device IDs to up to eight stable site aliases. Choose closed UTC minute buckets
`start` and `end` at most 24 hours apart. Compare exact [device status buckets](https://developers.cloudflare.com/api/zero-trust/dex/devices/over-time/methods/get/)
and associate [WARP change events](https://developers.cloudflare.com/api/zero-trust/dex/warp-change-events/methods/list/)
by device and time. Only connected/disconnected values count. Missing or unsupported values yield partial samples.
Event aliases identify rows within this snapshot. Up to eight pages of 50 account events and 32 selected events.
Results describe the configured cohort and aggregate buckets. They do not prove continuous connectivity.

## cloudflare/device_posture_triage — partial

Use account-scoped Zero Trust read access to the [posture rule](https://developers.cloudflare.com/api/zero-trust/devices/posture/rules/methods/get/)
and [physical device](https://developers.cloudflare.com/api/zero-trust/devices/methods/get/) resources. Supply a group of
1–31 physical device IDs and aliases, roster coverage, a cutoff and up to 256 historical evaluations for the same rule.
The API verifies identities only. The host must independently establish outcomes, timestamps and version aliases,
for example by joining [posture results](https://developers.cloudflare.com/logs/logpush/logpush-job/datasets/account/device_posture_results/)
to a versioned rule inventory. Never infer historical versions from current configuration. Mark incomplete history partial.

For unattended runs, `source.evidence.fields` can import `["through","rosterCoverage","evaluations"]`.
Keep the group, account, physical devices and rule in host options. Supply only evaluations for that exact scope.
The default consumes a full snapshot and does not read the local history store.

For [incremental batches](./cloudflare.history.examples.mjs), enable the top-level history store and set
`evaluationHistory` to `"incremental"` in host options. Set `evaluations.after` to the exclusive start of the
batch and `through` to its inclusive cutoff. To advance, set the next `after` equal to the previous `through`.
Only mark the batch complete when the independent feed covers that interval for all selected devices.
The collector retains the newest two distinct evaluation times per device, with at most two conflicting witnesses
per time. Replayed rows deduplicate. A complete overlapping batch that omits a retained evaluation time or
a cutoff moving backwards rejects the collection. A gap or partial batch breaks continuity. The analyzer reports
partial history until every selected device has two distinct times within contiguous complete evidence.
The history contains aliases, timestamps and outcomes. Each collection still verifies the device and rule IDs.

## cloudflare/dns_incident_triage — direct

DNS Read covers [zone verification](https://developers.cloudflare.com/api/zones/methods/get/) and
[record lookup](https://developers.cloudflare.com/api/dns/records/methods/list/). Supply a zone ID, aliases and
1–24 desired A, AAAA or CNAME rows with ASCII owner names and values. Map each unique owner and typed target
to a distinct alias within its category. One page per owner/type, 48 total observed records. Unexpected targets
get generated aliases beginning with `_extra`. This compares configured records, independent of public resolution.

## cloudflare/sre_alert_investigation — partial

With Notifications Read, collect [notification history](https://developers.cloudflare.com/api/alerting/history/methods/list/)
from the trigger window start through the inclusive cutoff. Supply authoritative policy triggers, destination aliases
mapped to exact mechanism types and values, independent history ID → trigger/attempt links and receipt evidence.
Up to eight triggers, four destinations each, 32 links, 48 receipts and eight pages of 50 account sends.
Unlinked sends for the policy, unresolved links or windows older than 30 days make attempt coverage partial.
A send alone never confirms receipt. Use partial receipt coverage if destination records are unavailable.

For unattended runs, `source.evidence.fields` can import `["triggers","links","receipts"]`. Keep the
policy, destination map, window and cutoff in host options. Import triggers from the event ledger and receipts
from the destination. Correlate each send by its exact Cloudflare history ID in `links`. Matching timestamps
or repeated polling alone cannot supply that link or confirm delivery.

## cloudflare/worker_dependency_diagnosis — direct

Supply a script name, version ID, environment aliases and up to 16 approved bindings. Read the
[Worker version](https://developers.cloudflare.com/api/workers/legacy/scripts/versions/methods/get/) with Workers Scripts Read.
Resolve up to 16 declared D1 and KV bindings using [D1 Metadata Read](https://developers.cloudflare.com/api/d1/methods/get/)
and [Workers KV Storage Metadata Read](https://developers.cloudflare.com/api/kv/namespaces/methods/get/).
Other binding types are excluded. Generated binding and target aliases follow first occurrence in approval order,
then declaration order. Failed lookups reject the snapshot. Deployment state and service health are outside scope.
