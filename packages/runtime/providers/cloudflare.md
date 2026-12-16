# Cloudflare experimental read adapters

Use an account-restricted `CLOUDFLARE_API_TOKEN`, an empty connection object, and one authorized `accountId` per selection.
[Examples](./cloudflare.examples.mjs) show the exact host options, MCP queries and simulated responses.
Use non-sensitive aliases. Keep identifiers, DNS values, destinations and independent records on the trusted host.
Times are Unix seconds. Generated aliases are local to the snapshot. Completeness concerns the selected records returned
by the API, subject to retention, ingestion lag and concurrent changes. Unsupported shapes, inconsistent pagination,
read failures and overflows reject collection, with the Worker lookup exception below. No live account has been qualified.

## First checks with less preparation

[Six executable examples](./cloudflare.tasks.mjs) include the question, minimum host inputs, simulated reads
and expected findings. Relative windows use the collector's startup clock. Replay keeps the original bounds.

- **Audit** — With `history: "unavailable"`, replace `start` and `end` with `lastSeconds: 600`
  (1–86,400). Inspect unknown actors in the previous ten minutes. Recognized references still need history.
- **Fleet** — Replace both times with `minutesApart: 2` (1–1,440) to compare the last fully elapsed
  minute with the minute two minutes earlier. Keep device and site selection explicit.
- **Posture** — For a full snapshot independently known to cover one rule version, set
  `evaluations.sharedVersion` once and omit every row's `version`. Retain the rule ID, coverage and readings.
  Mixed versions or incremental history require per-row versions.
- **DNS** — Use `desired: { relative: [{ name: "www", type: "A", value: "192.0.2.1" }] }`
  for automatic aliases and owners relative to the verified zone. Use `@` for the apex.
  Omit trailing dots on relative owners. CNAME values remain absolute.
- **Notifications** — For attempt checks without receipts, use `receipts: "unavailable"` and put
  `historyIds` on each trigger row in place of a separate `links` array. Keep exact send IDs from the
  trigger ledger and an independent destination map. A trace can reach `attempted` while delivery
  remains `inconclusive` with `partial_receipts`.
- **Worker** — Use `approvals: "unavailable"` and omit `approvalsComplete` to check the identities of
  declared D1 and KV resources. A verified resource can have an unknown mapping. The overall approval
  decision remains inconclusive.

## cloudflare/account_security_investigation — partial

With Audit Logs Read, fetch [account audit logs v2](https://developers.cloudflare.com/api/accounts/logs/audit/methods/list/)
for the half-open interval `[start,end)`. Up to eight cursor pages and 48 selected events. Supply independent
`history` with its own range, coverage and up to 72 membership or token intervals. For member links use Cloudflare
user IDs. For token links use token IDs. Dashboard and API-key user references and API-token/OAuth token references
are mapped separately. Unsupported actor contexts stay unknown. Current membership cannot establish historical access.

For unattended runs, `source.evidence.fields` can import `["history"]` from a trusted lifecycle ledger.
Keep the account and audit window in host options. Use `end: null` only where the ledger explicitly establishes
the link through its coverage cutoff. A gap between membership polls does not establish continuity.
For events covered by complete history, `gapGroups` groups gaps by actor alias and kind.
Each gap identifies the most recently ended link and elapsed seconds when its end falls inside
history coverage and the link is unambiguous. A tie or conflicting link identity leaves both fields null.

## cloudflare/connectivity_investigation — direct

With Cloudflare DEX Read, map 1–24 device IDs to up to eight stable site aliases. Choose closed UTC minute buckets
`start` and `end` at most 24 hours apart. Compare exact [device status buckets](https://developers.cloudflare.com/api/zero-trust/dex/devices/over-time/methods/get/)
and associate [WARP change events](https://developers.cloudflare.com/api/zero-trust/dex/warp-change-events/methods/list/)
by device and time. A toggle must identify this account. Both `from.account_tag` and `to.account_tag`
must match for configuration changes. Ambiguous or cross-account events abort the collection.
Only connected/disconnected values count. Missing or unsupported values yield partial samples.
The decision includes both endpoint losses and drops seen between consecutive minutes.
For whole-minute intervals, each site's `minutes` counts drops and recoveries for matching device aliases.
`transientDrops` counts drops followed by recovery of the same device with uninterrupted samples.
`transientSites` counts sites with at least one such episode. Two sites with a connected, disconnected,
connected sequence yield two transient sites and zero endpoint `netDisconnected` at each site.
That net counts endpoint disconnections minus reconnections among matched devices only.
An absent or empty minute counts as missing. A nonempty partial minute can support observed transitions
for its known devices. Conflicts and missing device states break continuity. The device breakdown covers
observed aliases and is null for local exports exceeding 24 distinct site/device pairs.
Event aliases identify rows within this snapshot. Up to eight pages of 50 account events and 32 selected events.
Results describe the configured cohort and aggregate buckets. They do not prove continuous connectivity.

Use each site's `connectedChange` to explain a change in connected counts. Its `observed` delta equals
`matched` (reconnections minus disconnections) plus `enteredConnected` minus `leftConnected`. For example,
a drop from 100 to 80 with 20 connected devices leaving the sample and zero matched change shows a
sampling change. Missing or conflicting endpoints yield null. Partial counts cover observed aliases only.

For whole-minute windows, `dropOverlap.multiSiteMinutes` counts minutes with new drops at two or more
sites. The `peak` is the minute with the most affected sites, then the most device drops, then the
earliest time. It is null without observed drops. A drop needs adjacent samples of the same device at
the same site. Two sites affected within a window may have zero shared drop minutes. Gaps can hide
coincidence, and a shared minute cannot identify a common cause.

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
A regression or persistent failure includes `failureRun` with its first observed failure, distinct failure
count and preceding same-version pass if seen. Age limits apply to classification of the latest pair.
The run can extend earlier within continuous evidence. A compact summary per device carries that history
across batches. A change of version, unknown outcome or conflicting timestamp breaks the run. An overlap
reaching into compacted history rebuilds from the overlap. The history contains aliases, timestamps and outcomes. Each collection still verifies the device and rule IDs.

Read `pairedChange.versions` to compare failure counts among devices with two usable evaluations of
the same version. A new failure and a recovery in the same version yield zero net change while the
regression remains visible. Each device contributes its own latest pair, so the two counts need not
refer to common times. `unpaired` counts listed devices excluded by age, evidence quality or version
changes. Partial history yields no pairs. A partial roster limits the result to listed devices.

## cloudflare/dns_incident_triage — direct

DNS Read covers [zone verification](https://developers.cloudflare.com/api/zones/methods/get/) and
[record lookup](https://developers.cloudflare.com/api/dns/records/methods/list/). Supply a zone ID, aliases and
1–24 desired A, AAAA or CNAME rows with ASCII owner names and values. Map each unique owner and typed target
to a distinct alias within its category. One page per owner/type, 48 total observed records. Unexpected targets
get generated aliases beginning with `_extra`. Add a boolean `proxied` to any desired row to require
that proxy state for its owner, type and target. The set's `proxy` array compares matching destinations
separately from missing or extra targets. Missing or conflicting flags leave the proxy state unknown.
Omit `proxied` for address-only comparison. This compares configured records, independent of public resolution.

Use `targetGap` for the number of missing distinct owner/type/target combinations. The maximum is
the number still unobserved. With complete records, the minimum assigns each unresolved record ID
to at most one gap in a set where that ID appeared, covering as many gaps as possible. For example,
one conflicting ID shared across two unmatched sets leaves at least one target missing. The aggregate
verdict is `missing_proven` even when neither set can name the missing target and the individual
comparison remains `inconclusive`. Partial coverage allows additional records, so the minimum is zero.
`all_observed` covers planned targets only. Check extras and proxy requirements separately.

## cloudflare/sre_alert_investigation — partial

With Notifications Read, collect [notification history](https://developers.cloudflare.com/api/alerting/history/methods/list/)
from the trigger window start through the inclusive cutoff. Supply authoritative policy triggers, destination aliases
mapped to exact mechanism types and values, independent history ID → trigger/attempt links and receipt evidence.
Up to eight triggers, four destinations each, 32 links, 48 receipts and eight pages of 50 account sends.
The schema specifies 32-character limits for both IDs, while the response example uses hyphenated UUIDs.
The reader accepts both spellings and compares the supplied strings exactly.
Unlinked sends for the policy, unresolved links or windows older than 30 days make attempt coverage partial.
Each trace reports seconds from the trigger to the first observed send and first valid receipt across
attempts. Set host option `deadlineSeconds` (0–31536000) for an inclusive deadline measured from the
trigger. Missing receipts and incomplete or inconsistent evidence leave deadline status unknown.
A late confirmation still counts as received. A send alone never confirms receipt. Use partial receipt coverage if destination records are unavailable.

For each trace, `firstConfirmation` identifies the send linked to the earliest valid observed receipt
(ties use receipt ID). `sendSeconds` from the trigger plus `transitSeconds` from that send equals
`firstReceiptSeconds`. `earlierSends` counts strictly earlier observed sends. For example, when sends
occur at +1s and +5s and the second receives the first receipt at +7s, the split is 5s plus 2s.
This measures timestamps in the ledger, including any recording delays.

With a deadline, `deadlineStage` locates an overrun before the first send, before the confirming send
or after that send. If no receipt was observed, `window_open` means the cutoff precedes the deadline
and `elapsed_unconfirmed` means the export covers the inclusive deadline. Both leave receipt status
unconfirmed. Any coverage or integrity issue makes the stage unknown.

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
then declaration order. After validating the manifest, a denied or failed target read leaves that identity unknown
and coverage partial. Verified targets and mapping discrepancies remain visible. A successful lookup
returning the wrong identity still rejects the snapshot. Deployment state and service health are outside scope.

## Optional host shortcuts

These alternatives keep the same MCP arguments. Account ID, time windows, scope aliases and independent
assertions stay on the host. Each discovery runs during collection. Replay uses the saved observations.

- **Audit** — Set `history: "unavailable"` for an initial check of actor references in the logs alone.
  Recognized actors remain `incomplete` and unknown actors remain `unknown_actor`. Supply the ledger to check gaps.
- **Fleet** — Replace the device array with `devices: { byName: [{ name: "host-01", site: "branch" }] }`.
  This reads up to four pages of 50 account [DEX device observations](https://developers.cloudflare.com/api/zero-trust/dex/devices/methods/list/)
  using `source=raw` (last seven days) for the selected interval through the final bucket.
  Supply 1–20 exact, case-sensitive names and site assignments. Missing names, conflicting names or IDs,
  and overflow reject collection. Repeated identical pairs are allowed. Use explicit IDs to pin device identity.
- **Posture** — Use `devices: "account_physical_devices"` for the entire current
  [physical inventory](https://developers.cloudflare.com/api/zero-trust/devices/methods/list/) of one authorized account.
  Requires Zero Trust Read. The single cursor page must contain 1–31 unique IDs with an explicit empty `cursor` and no continuation.
  Aliases follow sorted IDs. Use full snapshots only. Supply independent roster coverage and evaluations
  for that scope. Current devices alone cannot establish past membership or assessment results.
- **DNS** — With Zone Zone Read, replace the zone ID with `zoneId: { name: "example.org" }` to
  [resolve a unique zone](https://developers.cloudflare.com/api/zones/methods/list/) by account and exact name.
  The default list excludes internal zones. The detail read rechecks the name, ID and account.
  Independently, use `desired: { generateAliases: true, rows: [{ name: "www.example.org", type: "A", value: "192.0.2.1" }] }`.
  Canonical names and typed values receive aliases in first occurrence order. Supply the intended values independently.
- **Notifications** — Set `useHistoryIds: true` when the destination ledger carries exact send IDs.
  Use `links: [{ historyId, trigger }]` and receipt rows `{ id, historyId, destination, at }`.
  The adapter assigns attempt aliases by exact ID. Missing links remain partial. Keep independent triggers and receipts.
- **Worker** — Set `versionId: "latest"` to resolve the first [listed version](https://developers.cloudflare.com/api/workers/legacy/scripts/versions/methods/list/)
  of the specified script (page 1, one result). Any reported page and record totals must be positive
  and agree at this page size. The version detail must match that ID. Latest means newest
  at collection time, independent of deployment or approval. Use an explicit UUID for a fixed candidate.
