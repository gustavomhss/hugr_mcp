# BGP prefix/event associations — bounded offline qualification

The preserved catalog ID is `cloudflare/bgp_anomaly_investigation`. The offline candidate is `cf_bgp_prefix_event_association_snapshot`, exported as `@hugr/cloudflare/bgp-prefix-event-association-snapshot`. Its public API is `TOOL`, `BgpPrefixEventAssociationInput`, `BgpPrefixEventAssociationFindings` and `assessBgpPrefixEventAssociation(raw, now)`.

It answers: which selected prefix aliases have exact matches in the supplied announcement and source-labeled event selections, which event associations are unresolved, and which observations remain unused? The score is the observed association share among selected prefixes with determinate event evidence. It is not a risk, attack, legitimacy or impact score.

## Preserved source and useful scope

The imported handler collects route statistics, prefix-to-AS mappings, hijack events, route-leak events and ASPA records. It filters announced prefixes by an ASN and accepts events through ASN-role or prefix membership checks. Optional event-source failures become empty arrays with degraded labels. Its organization-impact branch marks announced organization prefixes as impacted without requiring a corresponding event for each prefix. Event counts and ASPA evidence also drive legitimacy labels and operational guidance.

The new analyzer keeps announcement evidence independent from event evidence. It requires an exact supplied prefix reference for every positive event association and preserves source completeness before making a bounded no-match statement. Every match and unused row has a numeric witness; an announcement alone never establishes an event association. The two event-family names are labels supplied by the caller, not independently verified hijacks or leaks.

This contract is distinct from workload-throughput arithmetic, interruption-interval unions, Worker target lookups and device posture comparisons. It does not implement graph reachability or a generic count wrapper. Original handler, schemas, metadata, types, index and tests remain byte-for-byte preserved and unqualified. No live collector is added or repaired.

## Strict normalized input

All fields are required; there are no defaults that turn missing observations into empty collections.

| Field | Accepted evidence |
| --- | --- |
| `scopeAlias` | Non-sensitive alias for the supplied selection |
| `capturedAt` | Integer epoch seconds in the shared range 1 through 4,102,444,800 |
| `basis` | Exact value `supplied_exact_prefix_event_associations` |
| `selectionState`, `selectedPrefixes` | Independent source state and zero through 8 unique prefix aliases |
| `announcementsState`, `announcements` | Source state and zero through 8 `{announcementAlias, prefixRef}` rows |
| `hijacksState`, `hijacks` | Source state and zero through 8 `{eventAlias, prefixRef, observedAt}` rows labeled hijack by the source |
| `leaksState`, `leaks` | Source state and zero through 8 event rows of the same shape, labeled leak by the source |

Each source state is `complete`, `partial` or `unavailable`. An unavailable source must have an empty corresponding array. Complete-empty, partial-empty and unavailable remain distinct. Completeness is a declaration about the supplied selection only; it does not verify account-wide inventory, pagination, provider availability or provenance. Known observations remain usable in a partial selection.

Aliases use the shared 1–48 ASCII letter/digit/underscore/hyphen schema. Selected prefix aliases, announcement aliases, hijack event aliases and leak event aliases are each unique within their own family. The same identifier text is allowed across families, where it has independent meaning. Duplicate identities within a family are rejected, including duplicates with conflicting references. Observation identity never substitutes for a prefix reference.

`prefixRef` is exactly `{state: "known", alias}` or `{state: "unknown"}`. Missing reference information must be normalized to the explicit unknown state. There is no absent-reference variant that could incorrectly assert an absent event. A missing `prefixRef` field, an unknown reference carrying an alias, or a known reference without an alias is invalid. A known unselected alias is allowed and retained as unused evidence; it does not expand the selected population.

Every event requires `observedAt`, either an epoch in the same shared range or null for unknown. Timestamps are separate source observations. Earlier or later times than capture are preserved without inferring freshness, chronology of an incident, simultaneity, causal order or a relationship between the two event families. Unknown timestamps affect data quality but never event-association classification or denominators.

There are no dedicated fields for actual addresses, CIDRs, ASNs, role identities, topology, route payloads, provider confidence, ASPA/RPKI records, account IDs or credentials. No ASN-role metadata is accepted because this bounded contract has no focal ASN against which to interpret it. Unsupported fields, omitted required values, excess cardinality and contradictory source states are rejected. Alias syntax cannot establish anonymization; callers must supply non-sensitive aliases with stable meanings.

## Exact joins and retained witnesses

`BgpPrefixEventAssociationFindings` retains all accepted context, source states and observations. Selected prefix findings sort by alias; announcements sort by `announcementAlias`; each event family sorts independently by `eventAlias`. All numeric indexes refer to these canonical arrays, never the original input order.

Each prefix has `announcementIndexes`, `hijackIndexes` and `leakIndexes`, preserving every exact match in the relevant family. Every supplied observation has the reverse `prefixIndex`, which is null for an unknown reference or a known unselected alias. A singular prefix reference and unique selected aliases imply at most one reverse match per row. Multiple rows may match one selected prefix; the forward index lists retain all such witnesses. Unused observations remain complete in the same arrays, including their known or unknown reference and event time.

Prefix classification uses only the two event families:

| Evidence | Classification | Reason |
| --- | --- | --- |
| At least one exact event match in each family | `observed_match` | `matching_both_event_families` |
| Exact match only in hijack-labeled rows | `observed_match` | `matching_hijack_events` |
| Exact match only in leak-labeled rows | `observed_match` | `matching_leak_events` |
| No match; both supplied event selections complete; no unknown event prefix references | `no_match_in_supplied_set` | `complete_event_sets_without_match` |
| No match and at least one event source incomplete | `unknown` | `incomplete_event_sources` |
| No match and at least one event prefix reference unknown | `unknown` | `unknown_event_prefix_references` |
| No match with both preceding gaps | `unknown` | `incomplete_event_sources_and_unknown_references` |

A positive witness remains determinate even when another row has an unknown reference, either source is partial, or the other source is unavailable. A no-match result requires both event collections to be complete and every event prefix reference known. Any unknown event reference can belong to an otherwise unmatched selected prefix, so it blocks those negative conclusions. It does not erase existing positive evidence. Unknown announcement references never block event conclusions.

`no_match_in_supplied_set` means only that the two supplied complete selections contain no matching row. It does not prove that no event exists elsewhere, that routing is legitimate, or that a selected prefix is healthy. Matching is case-sensitive alias equality. No CIDR parsing, subprefix containment, address-space expansion, ASN inference or authorization evaluation occurs.

Counts retain selected prefixes, prefixes with announcement witnesses, positive/no-match/unknown/determinate classifications, supplied/used/unused rows per family, unknown references per family and unknown times per event family. The strict findings schema reconstructs accepted input and recomputes every forward and reverse witness, classification, reason, count, canonical order, percentage and coverage field. Fabricated derived evidence, inconsistent source states and extra properties fail validation.

## Score, coverage and full unscored evidence

`observedAssociationSharePercent` is **selected prefixes with an observed event match / selected prefixes with a determinate event-association state × 100**, rounded to two decimal places. The canonical score equals that descriptive share. Determinate means either an observed match or a bounded no-match result. A selected prefix counts once regardless of event multiplicity or matches in both families.

`coverage.determinatePrefixFraction` is **determinate selected prefixes / selected prefixes**. The canonical confidence equals this coverage fraction for scored reports. Announcements, timestamps, event counts and unselected references cannot inflate either denominator. The metrics are not calibrated certainty, severity, exposure, attack likelihood or operational impact.

`coverage.state` is partial when any source is incomplete, any selected event association is unresolved, or any retained observation has an unknown reference or timestamp, including unused rows. Independent contextual uncertainty can coexist with association coverage one and a zero confidence penalty. A partial selection similarly does not change the fraction among the selected aliases.

If no selected prefix is determinate, the analyzer returns `not_scored` with `insufficient_evidence` and complete typed findings. A nonempty unresolved selection has coverage zero; an empty selected denominator has null coverage. Complete empty event selections can produce a scored zero for nonempty selected prefixes, whereas empty unavailable or partial event selections cannot establish a no-match result. Known announcements and unused event observations remain available in every unscored result.

The runtime adapter must opt into the existing `hugr/unscored/1` contract, keeping its compatible first error text, full structured findings and matching JSON evidence in both text modes. This analyzer never substitutes a generic unsupported failure or an invented zero for a missing denominator.

## Verification and measured bounds

Thirty new cases include complete handwritten scored and unscored expectations; multiple witnesses per selected prefix; announced prefixes without events; positives under partial/unavailable sources; unknown references blocking only negatives; all nine event-source state pairs; exact case-sensitive joins; independent identity namespaces; unused rows; unknown and future event timestamps; empty selections; source contradictions; strict boundaries; fabricated witnesses, counts, classifications and coverage; deterministic ordering; input immutability; and reporting-clock independence.

Provider typecheck passes. The full Cloudflare suite passes **186 tests across 24 files**, retaining all original tests.

Maximum-cardinality fixtures use 8 selected prefix aliases, 8 announcements, 8 hijack-labeled events, 8 leak-labeled events, 48-character aliases and maximum accepted epochs. Measurements use UTF-8 JSON and fixed reporting time `2026-01-01T00:00:00Z`:

| Measured object | Bytes |
| --- | ---: |
| Complete input with all known long references and longest source-state values | 4,879 |
| Complete scored envelope with all observations unused and determinate no-match classifications | 11,644 |
| Complete scored envelope with 24 dense forward witnesses on one selected prefix | 11,608 |
| Complete scored envelope with one positive and seven unknown selected prefixes | 11,569 |
| Full unscored outer record with longest unknown reasons and retained unused context | 7,207 |
| Full unscored outer record retaining dense announcement witnesses | 7,198 |

`HUGR_BGP_PREFIX_EVENT_ASSOCIATION_BOUND` records the maximum measured scored and unscored sizes with cardinalities and source-review basis. The unscored measurement includes `protocol`, `tool`, `error` and the entire findings object. All records and witnesses remain present; nothing is trimmed. The unchanged 20,000-byte canonical cap remains enforced. These are adversarial measured fixtures, not a mathematical exhaustive maximum, a token count, a latency result or a model-utility comparison. The zero-provider-call statement is based on source review, not instrumented network tracing.

The pure analyzer performs no provider requests, SDK initialization, credential access, file reads, discovery, persistence, validation probes, route changes, escalation or remediation. It establishes no attack, outage, affected address space, reachability, traffic loss, routing legitimacy, authorization or root cause. Live permissions, rate limiting, retries, pagination and cancellation are outside this qualification. Shared runtime admission, timeout and cooperative cancellation behavior remain unchanged.

Independent review, official-client candidate transport and full Linux Foundation CI remain required before promotion. Catalog and production registry changes, final production-only installation and exact-head green merge are separate gates. This provider-only specification does not assert that any of those later gates passed and does not qualify the preserved live handler.
