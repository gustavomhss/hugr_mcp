# Supplied ingress-rule matching snapshot

The reviewed offline entry is `aws_ec2_ingress_rule_match_snapshot`, exported from `@hugr/aws-ec2/ingress-rule-match-snapshot`. It answers: **Which supplied ingress rules match each selected IPv4 TCP/UDP probe, and which probes remain unresolved?** A probe is a supplied source address, protocol and destination port. The implementation sends no network traffic.

The imported `aws_ec2_security_group_audit` handler, fetchers, weighted risk model and original tests remain preserved and unqualified. This snapshot does not reuse their provider calls, exposure weights, flow-log joins, memory or remediation commands. It describes one operator-selected group's supplied ingress rules. It does not establish attachment, routing, network reachability, accepted traffic, effective access or security risk.

## Contract and normalization

The strict input requires `basis: "supplied_selected_group_ingress_rules_and_ipv4_probes"`, `scopeAlias`, `capturedAt`, `selectionState`, `rulesState`, `rules` and `probes`. Unknown keys are rejected at every object boundary. Aliases use the shared 1–48 ASCII identifier contract; capture time is an integer epoch second from 1 through 4,102,444,800. It labels the supplied snapshot and does not establish collection time or provenance independently.

| Field | Meaning |
| --- | --- |
| `scopeAlias` | A synthetic or normalized alias for the selected group. |
| `selectionState` | `complete` or `partial`, describing the selected probe population. A partial selection affects the report's scope, not an individual probe's rule-match result. |
| `rulesState` | `complete`, `partial` or `unavailable`, describing the selected group's ingress-rule collection. `unavailable` requires an empty rule array. |
| `rules` | Zero through twelve normalized source rules with unique rule aliases. |
| `probes` | Zero through twelve selected IPv4 TCP/UDP triples with unique probe aliases. Rule and probe alias namespaces are independent. |

Normalize each source entry in a supplied ingress permission into a separate rule, retaining its protocol and port observations. An AWS `IpPermission` may contain multiple source arrays. Do not mark a filtered subset of the selected group's ingress rules as a complete collection. The input contains no provider group IDs, credentials, account IDs, descriptions, tags, ENIs, egress rules or flow logs.

Each rule requires an alias, a protocol category, explicitly nullable `fromPort` and `toPort`, and one source object. Each known port is an integer from 0 through 65,535; two known bounds must be ordered. Null means unknown, including for a supplied TCP/UDP bound. Missing fields are invalid.

| Source object | Matching semantics |
| --- | --- |
| `{kind:"ipv4_cidr", cidr:"203.0.113.87/24"}` | Exact numeric IPv4 CIDR membership. The supplied CIDR is retained and `canonicalCidr` is `203.0.113.0/24`. |
| `{kind:"ipv4_cidr", cidr:null}` | IPv4 source range is unknown. |
| `{kind:"ipv6_cidr"}` | Known address-family mismatch for every supported IPv4 probe. The marker is retained without accepting or parsing an IPv6 CIDR. |
| `{kind:"security_group", alias:"caller"}` | Membership is unresolved. The referenced group is not expanded. |
| `{kind:"prefix_list", alias:"clients"}` | Membership is unresolved. The prefix list is not expanded. |
| `{kind:"unknown"}` | Source kind and membership are unresolved. |

Protocol normalization is explicit: AWS `tcp` or protocol 6 becomes `tcp`; `udp` or protocol 17 becomes `udp`; `-1` becomes `all`. A known protocol other than TCP or UDP becomes `other`; unavailable protocol evidence becomes `unknown`. Raw provider protocol strings or numbers are not accepted by this snapshot.

`all` matches either supported probe protocol and ignores port bounds, while preserving the supplied bounds in findings. `other` is a definite protocol mismatch. An unknown protocol cannot use port observations to exclude a probe, because the missing protocol might mean all protocols. IPv4 addresses and CIDR prefixes require canonical decimal spelling: leading zeros, whitespace, signs, exponent forms, malformed component counts and out-of-range values are rejected. A CIDR's address may contain host bits; the network is calculated without changing the retained input.

## Exact arithmetic and evidence

IPv4 arithmetic uses unsigned values represented exactly as ordinary integers: `a*2^24 + b*2^16 + c*2^8 + d`. For prefix `p`, block size is `2^(32-p)` and the network is `floor(address/blockSize)*blockSize`. Containment uses the half-open interval from that network through `network+blockSize`. There is no signed bit-shift conversion. Both `/0` and `/32`, the highest unsigned IPv4 address, and every address inside `/31` are handled as CIDR members; no host usability assumption is added.

TCP/UDP port bounds are inclusive. A known lower bound can exclude a smaller port even when the upper bound is null, and a known upper bound can exclude a larger port even when the lower bound is null. A port remaining inside a one-sided observation is unresolved. Both bounds must be known to establish a port match, except for `all` protocol rules.

For each probe/rule pair, any known source, protocol or port exclusion determines a non-match, even if another component is unknown. Three matching components establish a match. Remaining pairs are unresolved. A source-group or prefix-list marker therefore cannot obscure a definite protocol or port exclusion.

| Probe classification | Required evidence |
| --- | --- |
| `observed_rule_match` | At least one supplied rule is a known match. This positive witness survives a partial rule collection and other unresolved rules. |
| `no_rule_match_in_complete_snapshot` | The rule collection is declared complete, no supplied rule matches, and no supplied rule is unresolved for this probe. This is not an effective-denial or reachability statement. |
| `rule_match_unknown` | No known witness exists and either the rule collection is incomplete or at least one supplied rule remains unresolved. |

A complete empty rule collection yields known non-matches. Partial-empty and unavailable collections yield unresolved probes. Incomplete probe selection alone never changes a known non-match into an unknown result.

Findings retain scope, capture time, basis, both completeness states, every supplied rule and source marker, derived canonical CIDRs, every selected probe, and all `matchingRuleAliases` and `unresolvedRuleAliases`. Known non-matching rules remain in the retained rule inventory. Rules, probes and witness aliases use deterministic ASCII order. No findings or witness lists are truncated. The findings schema checks derivations, counts, ordering, canonical CIDRs, classification and exact witness lists.

## Score, completeness and missing evidence

`counts.matched` counts probes with at least one known match. `counts.noMatch` counts known non-matches against complete collections. `counts.comparable = matched + noMatch`; unresolved probes are excluded. `matchSharePercent` is `100*matched/comparable`, rounded to two decimal places by the shared `pct` helper. It describes selected supplied probe matches, not a risk score, probability, provider-wide population or access guarantee.

`probeResolutionFraction` is the unrounded `comparable/selected` ratio, or null when no probes were supplied. Successful envelope confidence uses this same resolution fraction. It measures supplied-probe resolution; it is not a probability that the input is correct. Unknown rule comparisons are counted independently as `unresolvedPairs`, including comparisons for probes that already have a known positive witness.

The overall report is partial when probe selection is partial, rule collection is partial, or a supplied probe/rule pair is unresolved. A partial report can have resolution fraction 1 when every probe has a positive witness. A missing selected population does not invent an additional numeric completeness penalty.

When no probe is comparable, `SnapshotReport` returns `kind:"not_scored"`, `reason:"insufficient_evidence"` and the complete validated findings. An empty probe selection retains the supplied rule inventory and has null score and resolution fraction. Nonempty all-unknown probes have null score and resolution fraction 0. The runtime's reviewed unscored adapter publishes these findings through `hugr/unscored/1`; no successful envelope, score, verdict or confidence is fabricated.

## Bounds and validation evidence

The maximum input has twelve rules and twelve probes, producing at most 144 rule/probe comparisons. For a given pair, its alias appears in at most one of the matching and unresolved witness lists. The shared canonical publication cap remains **20,000 UTF-8 bytes** for both successful and unscored records. Oversized output fails the publication boundary; the implementation does not trim evidence to fit.

`snapshot.test.ts` contains independently expected cases for CIDR/port boundaries, protocol categories, unknowns, exclusions, partial selection, partial and unavailable rule inventories, empty selections, deterministic ordering, invalid input and invalid findings. Maximum-cardinality tests preserve all witness references with 48-character aliases. The scored case combines one matching rule and eleven unresolved rules for twelve probes, plus partial selection and rule collection metadata. The unscored case retains all 144 unresolved references. Both tests log `HUGR_INGRESS_CAPABILITY_FINDING` with byte counts before applying the unchanged 20,000-byte gate. `providerCalls:0` is explicitly marked source-reviewed.

These cases were staged without local execution; observed Linux CI results are recorded below. Qualification requires runtime discovery/invocation, canonical evidence and clean production-install gates. The separately supplied handoff fixture has literal independently derived decision/findings expectations for a 2/3 comparable match share and a full unscored case. No live provider request, mutation, credential access, local persistence or project execution is needed for this implementation.

## Primary semantic references

- [AWS VPC security group rules](https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html): source forms, TCP/UDP protocol numbers, port ranges, rule aggregation and referenced-group semantics.
- [EC2 `IpPermission`](https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_IpPermission.html): source arrays, port bounds, protocol names/numbers and `-1` all-protocol semantics.
- [EC2 `AuthorizeSecurityGroupIngress`](https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_AuthorizeSecurityGroupIngress.html): normalized source choices, TCP/UDP port requirements and CIDR canonicalization. This is a semantic reference; the snapshot does not invoke this API.

## Qualification evidence

The scoped candidate passed [Foundation run 48830875626](https://github.com/gustavomhss/hugr_mcp/actions/runs/48830875626) at commit `1c0f61a4c9a4b4b8604baabbbc13fb103b8a52b2`, with all 18 jobs successful. Its provider suite passed 112 tests, including 64 new analytical cases. The 130-test runtime suite exercised the three candidate adapters through real stdio in both text modes, including complete unscored records and production quarantine.

See the [qualification record](../../../../../evidence/aws-ec2/ingress_rule_match_snapshot.md) for reviewed semantics, exact measured payload sizes, source-review limits and the separate production-registration gate tracked in [PR #31](https://github.com/gustavomhss/hugr_mcp/pull/31). The original live name remains unqualified.
