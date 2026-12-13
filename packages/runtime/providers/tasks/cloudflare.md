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

## Account-scoped reads

Set an account-restricted `CLOUDFLARE_API_TOKEN` on the host and an empty connection object.
Each selection needs only the relevant read permissions. The four tasks accept a 32-character account ID.

- **identity_incident_triage** directly reads [Access applications](https://developers.cloudflare.com/api/zero-trust/access/applications/methods/list/)
  and [identity providers](https://developers.cloudflare.com/api/zero-trust/identity-providers/methods/list/).
  Grant Access Apps and Policies Read and Access Organizations, Identity Providers, and Groups Read.
  Supply a provider UUID. Require stable, complete pagination within eight pages of 50 per list.
  Absence means missing from that account inventory at collection. Only explicit `allowed_idps` entries
  count. An omitted list cannot establish a sole reference. Authentication remains unknown.
- **waf_incident_triage** directly checks [zone ownership](https://developers.cloudflare.com/api/zones/methods/get/)
  and reads the [approved ruleset version](https://developers.cloudflare.com/api/rulesets/versions/methods/get/)
  and [latest ruleset](https://developers.cloudflare.com/api/rulesets/methods/get/).
  Grant Zone Read and Zone WAF Read. Supply the zone and ruleset IDs and approved version string.
  Compare up to 64 distinct custom rules in the union by ID. Positions are one-based.
  Missing counterparts and unsupported actions yield pending comparisons. No traffic is evaluated.
- **dlp_violation_triage** reads the [DLP profile](https://developers.cloudflare.com/api/zero-trust/dlp/profiles/methods/get/)
  with Zero Trust Read. Bind the profile UUID and approval version. Import `approved` (up to 24 required
  enabled entries and 24 rule IDs) and `references` (up to 64 independently verified Gateway references).
  A disabled entry fails even with validation. Only explicit Luhn configuration confirms validation here.
  Missing validation metadata stays pending. Only complete reference evidence supports a negative by omission.
  Compare capture times separately. The review cannot establish detection effectiveness.
- **emergency_network_triage** uses Magic WAN Read or Magic Transit Read for
  [routes](https://developers.cloudflare.com/api/magic-transit/routes/methods/list/),
  [GRE](https://developers.cloudflare.com/api/magic-transit/gre-tunnels/methods/list/) and
  [IPsec](https://developers.cloudflare.com/api/magic-transit/ipsec-tunnels/methods/list/).
  Import `before` with the earlier account IDs and IPv4 configuration, up to 16 routes and 16 combined tunnels
  per capture. The collector matches literal next hops to endpoint roles, preserving every candidate.
  Unknown endpoints preclude a unique match. A literal reference says nothing about traffic or reachability.

## Local evidence only

These reviews need independently retained records. No token or network access is used.
The backticked fields below can be imported via the host evidence file.

- **bgp_anomaly_investigation** uses `inventory` and `notices` (48 each). Match prefix aliases against service
  assignments active at the notice timestamp. Unknown time and incomplete inventory remain distinct.
  A coincident notice is a chronology candidate. It establishes no cause.
- **campaign_ioc_investigation** uses `indicators` and `issues` (24 each). Preserve the exact dataset/event,
  typed references and independent case states. No public enrichment or target lookups. Partial records can
  establish documented links only. One open issue with two indicators yields one task.
- **incident_triage** uses `observations` (64 coverage intervals and 64 interruption intervals from one monitor).
  The calculation intersects interval unions within the specified window. With no coverage the percentage
  is null. Incomplete interruption evidence bounds the observed time from below.
- **platform_incident_triage** uses a single queue `ledger` and a completion target for the full period.
  Closing minus opening must equal arrivals minus completions and discards. A mismatch or unknown count
  prevents attribution. Growth can coexist with a met target. Inspect shortfall separately.
- **threat_triage** uses `findings` (48) and existing `history` (96). Supply opaque reference aliases only.
  Group by exact alias, retain all latest ties, and expire at age greater than or equal to the TTL.
  Conflicting verdicts remain inconclusive. No message content or URL is used.
- **waf_rule_investigation** uses `approved` and `current` (48 each) for the same zone and selected package.
  This preserves historical evidence for the [deprecated legacy WAF group API](https://developers.cloudflare.com/api/firewall/waf/packages/groups/methods/list/).
  A one-sided group is unpaired. No removal or enforcement is inferred.
- **weekly_threat_landscape** uses `previous` and `current` for equal, non-overlapping windows.
  Bind one series alias to an identical dimension, filter, source and unit across both periods.
  Independently supply counts where available. Percentage comparisons allow half a millionth of a
  percentage point of rounding. Missing or inconsistent counts suppress the volume delta.
