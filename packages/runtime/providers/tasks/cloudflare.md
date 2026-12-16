# Cloudflare review tasks

[Eleven synthetic examples](./cloudflare.examples.mjs) give exact host options and expected results.
Use `{}` for MCP arguments. For example, run
`node packages/runtime/test/provider-tasks.mjs cf_observed_interruption_time` from the checkout.
Its two interruptions overlap by five minutes. The union covers 15 of 50 monitored minutes, with one 10-minute gap.

Use Unix seconds and half-open intervals. Supply authorized records only. Use stable non-sensitive aliases
for local identifiers. Keep all raw IDs and configuration on the trusted host. Provider IDs in answers
use `r` followed by the first 20 lowercase hex digits of SHA-256 of the exact UTF-8 ID, for local correlation.
These tokens can still be linked. Collectors reject malformed envelopes, scope mismatches and oversize results.
The API paths below have synthetic tests only. A sequence of reads can span configuration changes.

See [Cloudflare collection examples](../../../../docs/continuity.md#collect-cloudflare-records) for routing
notice dispatches, aggregate HTTP monitor results, queue depth checkpoints and global Radar device shares.

## Account-scoped reads

Set an account-restricted `CLOUDFLARE_API_TOKEN` on the host and an empty connection object.
Each selection needs only the relevant read permissions. Use a 32-character account ID.

- **identity_incident_triage** directly reads [Access applications](https://developers.cloudflare.com/api/zero-trust/access/applications/methods/list/)
  and [identity providers](https://developers.cloudflare.com/api/zero-trust/identity-providers/methods/list/).
  Grant Access Apps and Policies Read and Access Organizations, Identity Providers, and Groups Read.
  Supply a provider UUID. Require stable, complete pagination within eight pages of 50 per list.
  All five application lists can each hold up to 400 entries. Each application can list up to
  100 provider IDs. A ninth page would exceed the read budget (`read_limit`). The whole report
  must fit in 20,000 bytes (`response_too_large`), including repeated application tokens.
  Either limit rejects the report in full.
  Absence means missing from that account inventory at collection. Only explicit `allowed_idps` entries
  count. When the selected provider is absent, `noListedProviderPresent` includes referring applications
  whose entire list is absent, even with multiple IDs. `registeredAlternatives` gives the distinct
  match count and one provider token per other referring application, chosen by lowest UUID.
  An omitted list cannot establish a sole reference. Authentication remains unknown.
  `registrationImpact` holds application lists and other registrations fixed and changes only the
  selected UUID's presence in the comparison. Count lists gaining their first registered match if
  absent, or losing their last match if present. The minimum includes sole references and lists whose
  other distinct IDs are all absent. The maximum adds applications with unavailable lists. An explicit
  empty list contributes zero. This estimates configuration matches only.
- **waf_incident_triage** directly checks [zone ownership](https://developers.cloudflare.com/api/zones/methods/get/)
  and reads the [approved ruleset version](https://developers.cloudflare.com/api/rulesets/versions/methods/get/)
  and [latest ruleset](https://developers.cloudflare.com/api/rulesets/methods/get/).
  Grant Zone Read and Zone WAF Read. Supply the zone and ruleset IDs and approved version string.
  Compare up to 64 distinct custom rules in the union by ID. Positions are one-based.
  Missing counterparts and unsupported actions yield pending comparisons. When both versions
  provide expressions, `expressionText` compares them exactly, including whitespace. An absent
  expression yields `pending`. Text is limited to 16,384 UTF-16 code units per rule and discarded
  after comparison. Text differences do not establish a change in traffic or behavior.
  Read `order` for additions, removals and relative ordering among retained IDs. Each reversed pair
  counts once in `inversions` and once for each participant's `crossedPeers` (null for additions
  and removals). An insertion at the front shifts all positions with zero reversals. Reversing three
  rules leaves the middle position unchanged but crosses two peers there. `minimumMoves` subtracts
  the longest retained sequence that kept its relative order from the retained count. It counts
  single-item relocations beyond insertions and removals, independent of any actual edit history.
- **dlp_violation_triage** reads the [DLP profile](https://developers.cloudflare.com/api/zero-trust/dlp/profiles/methods/get/)
  with Zero Trust Read. Bind the profile UUID and approval version. Import `approved` (up to 24 required
  enabled entries and 24 rule IDs) and `references` (up to 64 independently verified Gateway references).
  The collector uses the deprecated embedded `entries`, `enabled` and `pattern.validation` fields.
  It requires the embedded list. A disabled entry fails even with validation. Only explicit Luhn configuration confirms validation here.
  Missing validation metadata stays pending. Only complete reference evidence supports a negative by omission.
  Set `referenceMaxAgeSeconds` on the selection options (default 3600). At collection, a capture aged
  at least that many seconds leaves every rule pending, including explicit links and complete omissions.
  Future captures are rejected. Entry checks remain independent. Replay preserves the collection-time
  review. The review cannot establish detection effectiveness.
  In `cf_profile_requirement_review`, can a fresh reference export alone settle all pending rows?
  `evidenceGaps` separates entry tokens needing an enabled field (`enabledOnly`), validation evidence
  (`validationOnly`) or `both`. Rule tokens need a fresh record (`refresh`), a value for an explicit
  unknown (`unavailable`) or a missing row in a partial export (`omitted`). Expiry takes precedence.
  `decision` tests all approved requirements together. Any deviation settles that question even if
  other rows are pending. `checksToSettleAll` counts individual facts needed to decide every pending
  row, assuming conclusive evidence becomes available. Check enabled first for each `both` entry.
  If false it needs one fact, otherwise two. Each pending rule needs one reference fact. These are
  counts of facts, independent of how many exports supply them.
- **emergency_network_triage** uses Magic WAN Read or Magic Transit Read for
  [routes](https://developers.cloudflare.com/api/magic-transit/routes/methods/list/),
  [GRE](https://developers.cloudflare.com/api/magic-transit/gre-tunnels/methods/list/) and
  [IPsec](https://developers.cloudflare.com/api/magic-transit/ipsec-tunnels/methods/list/).
  Import `before` with the earlier account IDs and IPv4 configuration, up to 16 routes and 16 combined tunnels
  per capture. The collector matches literal next hops to endpoint roles, preserving every candidate.
  Two observed candidates in each capture establish `ambiguity_persistent`. An exhaustive unique
  match after ambiguity yields `ambiguity_resolved`, or `reference_recovered` after a confirmed
  absence of candidates. Unknown endpoints preclude a unique match. A literal reference says
  nothing about traffic or reachability.
  For retained routes, `reconciliation` checks whether the next hop changed and which substitution
  reproduces the new set of tunnel and side pairs. It tests the current route with the old inventory
  and the old route with the current inventory. An unchanged next hop with an extra matching tunnel
  yields `inventory_only`. Other results are `route_only`, `either`, `both_required` or `no_change`
  in the candidate set. Non-exhaustive matches stay `pending`. One-sided routes have null
  reconciliation. These comparisons do not identify the order of edits.

## Optional API reads for administrative reviews

Use the same Cloudflare connection as above. Select one of the following host option shapes.
Keep the API selector in the host configuration. The MCP argument remains `{}`.

### Case status history

For `cf_campaign_issue_queue`, replace `issues` with `caseAudit`. Provide only previously linked
case IDs from the selected account and typed aliases from the event ledger.

```json
{
  "account": "shop", "dataset": "spring", "event": "eventX",
  "indicators": {"complete": true, "rows": [
    {"id": "itemA", "dataset": "spring", "event": "eventX", "type": "domain", "value": "refA"}
  ]},
  "caseAudit": {"accountId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "complete": false, "cases": [
    {"issueId": "existingCaseA", "references": [{"type": "domain", "value": "refA"}]}
  ]}
}
```

Use account-level Security Center Insights read access with permission to read the selected
[issue audit logs](https://developers.cloudflare.com/api/security-insights/audit-logs/methods/get/).
The collector asks for status changes before collection, newest first. The most recent recorded
[active or resolved status](https://developers.cloudflare.com/api/resources/security_center/)
determines the open or resolved bucket. An empty log, cleared status or conflicting latest values
at millisecond precision leave the case unknown and coverage incomplete. The log describes
recorded changes only. It cannot prove the current state outside its retention or reporting window.
Set `complete` only for an exhaustive link ledger. Every selected case must match at least one
event reference. No account-wide listing or reference lookup runs. Up to 24 cases may share
32 requests, with up to eight pages of 50 entries per case to settle latest ties.

### Completed reviews in Cloudflare Workflows

For `cf_message_review_queue`, replace `history` with `reviewWorkflow` when your organization
already records one review per [Workflow instance](https://developers.cloudflare.com/api/workflows/instances/methods/get/).
Grant Workers Metadata Read-Only for that workflow. Select up to 32 existing instance IDs.

```json
{
  "account": "shop", "message": "mailA", "ttlSeconds": 3600,
  "findings": {"account": "shop", "message": "mailA", "complete": true,
    "rows": [{"id": "itemA", "address": "refA"}]},
  "reviewWorkflow": {"accountId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "workflowName": "review-records", "instances": ["recordA"], "complete": false}
}
```

This mode requires the following convention in your existing workflow. Its `params` include
`accountId`, `workflowName`, `instanceId`, `message` and `address` matching the host scope and
finding aliases. Its final string `output` must be exactly `clean`, `malicious` or `inconclusive`.
These labels have the meaning assigned by your review process. The collector reads with
`simple=true`, checks successful completion, and uses the workflow end time in whole Unix seconds
as the recorded review time. Supply this mode only if the end time marks the review.
An unfinished instance or missing binding rejects the collection. No workflow runs, message
content reads or URL checks are requested. Set `complete` only if the selected IDs exhaust the
relevant history. `rememberReviews` scopes retained verdicts to this account, workflow and
message. A partial update still prevents a current verdict.

### Managed ruleset tag settings

For `cf_package_mode_changes`, select `managedTags` alone. Give Zone Read and Zone WAF Read.
The host explicitly approves a ruleset version and identifies one execution rule.

```json
{
  "managedTags": {
    "accountId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "zoneId": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "rulesetId": "cccccccccccccccccccccccccccccccc", "ruleId": "dddddddddddddddddddddddddddddddd",
    "managedRulesetId": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", "approvedVersion": "7"
  }
}
```

After checking [zone ownership](https://developers.cloudflare.com/api/zones/methods/get/), compare
the [approved version](https://developers.cloudflare.com/api/rulesets/versions/methods/get/) with
the [latest version](https://developers.cloudflare.com/api/rulesets/methods/get/) of that zone's
`http_request_firewall_managed` ruleset. In this mode `package` identifies the managed ruleset
executed by the selected rule, and `group` identifies a [category override](https://developers.cloudflare.com/ruleset-engine/managed-rulesets/override-examples/override-ruleset-tag-rule/).
Both captures must contain the same execution rule and managed ruleset ID, with explicit category
lists of up to 48 entries each. Only explicit `enabled` booleans supply on/off values.
Missing flags remain pending. `approvedAt` is the approved version's last update time.
`currentAt` is the collection time. The comparison excludes inherited settings, rule-level
overrides and traffic behavior. Cloudflare [ended support for legacy package APIs](https://developers.cloudflare.com/waf/reference/legacy/old-waf-managed-rules/upgrade/)
on June 15, 2025. Historical group IDs and modern tags are separate. Use the local option
below for legacy comparisons.

## Local evidence modes

The local options below use independently retained records without a token or network access.
The backticked fields below can be imported via the host evidence file.

- **bgp_anomaly_investigation** uses `inventory` and `notices` (48 each). Match prefix aliases against service
  assignments active at the notice timestamp. Unknown time and incomplete inventory remain distinct.
  When the notice has a documented duration, use `at` as its start and add an exclusive `endAt`,
  later than the start and at or before collection. For example,
  `{"id":"early","prefix":"p","at":1699995800,"endAt":1699997300}` starts before the example
  window. With assignment from 1699996700 onward, `overlapSeconds` is 600. This counts the
  union of matching assignments during the notice and window, a lower bound with partial inventory.
  Omit `endAt` for point evidence. Coincidence establishes no cause.
- **campaign_ioc_investigation** uses `indicators` and `issues` (24 each). Preserve the exact dataset/event,
  typed references and independent case states. No public enrichment or target lookups. Partial records can
  establish documented links only. One open issue with two indicators yields one task.
  Each selected indicator appears in `followUp`. An open link takes precedence. Otherwise
  incomplete issue coverage or unknown linked states yield `uncertain`. Only `resolved_only`
  and `no_issue` qualify for `withoutOpenIssue`. A partial indicator list limits the scope to
  supplied indicators.
  In `cf_campaign_issue_queue`, how many case files must a reviewer read to see every indicator
  already linked to an open case? `openCover.minimumIssues` gives the exact minimum for the supplied
  links. `example` gives one such set. `requiredInEveryMinimum` identifies cases shared by every
  minimum set and `alternatives` indicates a tie. If A covers indicators 1 and 2, B covers 2 and 3
  and C covers 1 and 3, any two suffice and none is individually required. `coveredIndicators`
  counts distinct selected IDs with open links. Incomplete exports can change the minimum in
  either direction. This calculation never settles an issue or removes it from the queue.
- **incident_triage** uses `observations` (64 coverage intervals and 64 interruption intervals from one monitor).
  The calculation intersects interval unions within the specified window. With no coverage the percentage
  is null. `windowBounds` gives minimum and maximum interrupted minutes and percentages of the
  full window. The minimum counts only covered interruptions. With complete interruption records
  the maximum adds every gap. With partial records the maximum is the entire window. For example,
  the observed 30% in the example above implies 15 to 25 minutes for complete records, or 15 to
  60 minutes for partial records.
- **platform_incident_triage** uses a single queue `ledger` and a completion target for the full period.
  Closing minus opening must equal arrivals minus completions and discards. A mismatch or unknown count
  sets `signals` to null. Otherwise `signals` reports positive growth (zero when draining), discarded
  work and target shortfall together. The signed `growth` and primary `assessment` remain available.
  For example, 120 arrivals, 60 completions and 10 discards from an empty queue leave 50 queued
  and a shortfall of 40 against a target of 100. A closing balance of 51 leaves a residual of 1.
- **threat_triage** uses `findings` (48) and existing `history` (96). Supply opaque reference aliases only.
  Group by exact alias, retain all latest ties, and expire at age greater than or equal to the TTL.
  Opposing fresh `clean` and `malicious` verdicts at the latest timestamp yield status
  `conflict`. Other inconclusive reviews yield `inconclusive`. Either counts once per address
  in `pending`. No message content or URL is used.
  In `cf_message_review_queue`, which addresses account for at least half the pending findings?
  `workload.halfBatch` gives a smallest set, taking the largest groups first and breaking ties
  by alias. Compare `coveredFindings` with `pendingFindings`. Three findings for one address
  count as one address review. `nextExpiry` gives the seconds until the first current group
  expires, all addresses tied there and the pending finding count afterward, assuming no new
  records. It is null when none are current. Partial history cannot establish a current group.
  These figures describe review effort for supplied findings only.
- **waf_rule_investigation** uses `approved` and `current` (48 each) for the same zone and selected package.
  This preserves historical evidence for the [deprecated legacy WAF group API](https://developers.cloudflare.com/api/firewall/waf/packages/groups/methods/list/).
  Its group modes are `on` and `off`. The additional `default_off` label is local review metadata.
  A group missing from a partial capture yields `pending_current` or `pending_approved` to
  identify the capture to complete. With complete coverage on the missing side, `approved_only`
  or `current_only` confirms absence in that capture. No removal or enforcement is inferred.
  In `cf_package_mode_changes`, could unchanged totals conceal a change of labels?
  `retainedMix` compares only group identities present on both sides. `byIdentity` bounds how
  many changed. `byTotalsAlone` bounds how many changes the label counts alone force, allowing
  arbitrary pairing. Both ranges span all ways to fill unknown modes. `minimumHiddenChanges`
  is the smallest difference between those measures for the same completion. For example,
  three groups cycling through three different labels leave the totals unchanged and hide
  three changes even if other retained groups have unknown labels. The bounds exclude groups
  missing from either capture.
- **weekly_threat_landscape** uses `previous` and `current` for equal, non-overlapping windows.
  Bind one series alias to an identical dimension, filter, source and unit across both periods.
  Independently supply counts where available. Percentage comparisons allow half a millionth of a
  percentage point of rounding by default. If documented, supply `"rounding":{"decimals":2,"rule":"half_up"}`
  on each applicable period. The collector checks the exact ratio at 0–9 decimal places using
  `half_up`, `half_even` or `truncate`. This also works with partitions and checkpoints.
  Missing or inconsistent counts suppress the volume delta.
  In `cf_category_share_and_volume`, would the old mix at the new total explain the change?
  `volumeBridge.atPreviousShare` gives the implied category count. `totalEffect` measures its
  difference from the old count and `mixEffect` measures the new count minus the implied count.
  Each reports the floor and ceiling in occurrences. Pair one effect's floor with the other's
  ceiling to recover the signed change. Going from 100 of 1,000 to 80 of 400 gives 40 at the
  old mix, a total effect of −60 and a mix effect of +40. `exactShare` gives the direction from
  counts even when the displayed percentages tie. `toReachOrCrossPreviousShare` is the minimum
  occurrences that would have to switch category at the new fixed total for the share to reach
  or cross its old value. The bridge is null unless both count pairs are consistent.

## Optional preparation from existing records

The examples below replace or add fields in the corresponding [synthetic options](./cloudflare.examples.mjs).
Keep the other identifiers and scopes. The same evidence fields can carry the new export shapes.
For retained observations enable [private history](../history.md) in the selection, with a separate
directory and key per authorized audience. Use stable, unique aliases within that store.
The store's maximum age applies to each checkpoint. Partial updates retain original event times.
A missing or expired comparison checkpoint needs a new first observation.

### Reuse the last observation

- **emergency_network_triage** accepts `{"accountId":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","before":"checkpoint"}`.
  This direct mode uses only provider observations. Importing an earlier capture keeps the hybrid mode.
  The first collection seeds the three Magic reads. Each later collection compares with the last successful
  capture in the same account and credential scope, then replaces it. The encrypted checkpoint includes
  IPv4 addresses and raw configuration IDs. Answers still use tokens. Account authorization, read permissions
  and a second observation remain necessary.
- **platform_incident_triage** can use a monitor's cumulative counters. For example, set
  `"window":{"seconds":60}` and
  `"ledger":{"queue":"orders","epoch":"startA","at":1699999940,"balance":0,"arrivals":7,"completions":7,"discarded":0}`.
  Supply the actual queue and target. The first reading seeds the counters. With the same epoch, a second
  reading at 1700000000 with balance 60, arrivals 127, completions 67 and discarded 0 yields 120 arrivals
  and 60 completions. Balances remain independent. Null measurements stay unknown. Use an epoch alias
  unique to the uninterrupted counter series. Resets need a new epoch. Gaps, decreases and repeated
  timestamps reject the comparison. Supply the missing reading or start a new baseline after a gap.
- **weekly_threat_landscape** accepts `"previous":"checkpoint"`. Supply a new `current` for each collection.
  The first seeds a period for the selected series, category and duration. Equal periods must progress
  without overlap. Keep the reported percentage independent. In either period, instead of `counts`,
  a producer can supply an exhaustive partition such as
  `"partition":{"complete":true,"disjoint":true,"rows":[{"category":"one","count":80},{"category":"other","count":320}]}`.
  The collector sums up to 48 unique categories and requires an explicit count for the selected category.
  Use this only for measured, mutually exclusive categories. Omit counts when unavailable.

### Retain a ledger or a pinned review

- **bgp_anomaly_investigation** accepts `"rememberNotices":true`. Send new notices such as
  `"notices":{"complete":false,"rows":[{"id":"next","prefix":"p","at":1699999400}]}`.
  The collector combines them with retained notices for that account, service and interruption window
  and rechecks the entire timeline against the supplied dated inventory. Supply actual timestamps or null.
- **threat_triage** accepts `"rememberReviews":true`. For example, send
  `"history":{"account":"shop","complete":false,"rows":[{"id":"next","address":"link","at":1699999999,"verdict":"clean"}]}`.
  Send current findings and the validity limit. The collector retains existing verdicts for the same
  account and message and recalculates recency and ties. A partial ledger cannot confirm current status.

Both ledgers accept identical repeats across batches, reject conflicting IDs and enforce their original
combined limits. A partial batch keeps the result partial. A full authoritative export with `complete:true`
replaces the ledger and is required to correct earlier rows or recover complete coverage.

- **waf_rule_investigation** accepts `"rememberApproval":true` with an explicitly approved capture and
  a later current capture. Keep the switch enabled and use `"approved":{"reuseAt":1699999940}` on later
  runs to reuse that exact approval for the selected zone and package. A different capture at the
  same approval time fails. Supply a current export each time and reimport the approved one if it expires.
  An observed mode never becomes an approval automatically.

### Derive inputs from less processed exports

- **incident_triage** accepts `"window":{"lastSeconds":3600}` ending at collection time and
  `"observations":{"monitor":"checkout","interruptionsComplete":false,"buckets":[{"at":1699999940,"seconds":60,"state":"down"}]}`.
  Supply up to 64 non-overlapping, measured durations with states `up`, `down` or `unknown`.
  Unknown or missing spans remain gaps. A point sample alone cannot establish a duration.
- **campaign_ioc_investigation** accepts one record per explicit link, for example
  `"issues":{"account":"shop","complete":false,"links":[{"id":"caseA","state":"open","type":"domain","value":"hostX"}]}`.
  The collector groups links by case and rejects inconsistent states. Supply the independent event ledger
  and typed aliases. The original limits of 24 cases and 12 references per case still apply.
- **dlp_violation_triage** accepts rule rows such as
  `{"id":"00000000-0000-4000-8000-000000000004","profileIds":["00000000-0000-4000-8000-000000000002"]}`
  inside `references.rows`. Supply an exhaustive list of up to 64 explicit DLP profile UUIDs for that rule,
  or null if unavailable. A verified empty list is negative. Keep the approved requirements, profile
  permission, source identity, capture time and coverage declaration. The collector checks membership
  without interpreting traffic expressions. [Gateway reusable expressions](https://developers.cloudflare.com/api/zero-trust/gateway/profiles/methods/list/)
  and the [DLP Profile selector](https://developers.cloudflare.com/cloudflare-one/data-loss-prevention/dlp-policies/)
  are different resources. A separate rule export is still required.
