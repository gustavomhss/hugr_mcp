# DNS record-selection evidence — bounded offline qualification

The preserved catalog ID is `cloudflare/dns_incident_triage`. The offline candidate is `cf_dns_record_selection_evidence_snapshot`, exported as `@hugr/cloudflare/dns-record-selection-evidence-snapshot`. Its public API is `TOOL`, `DnsRecordSelectionEvidenceInput`, `DnsRecordSelectionEvidenceFindings` and `assessDnsRecordSelectionEvidence(raw, now)`.

The operator question is: for these selected owner-alias/record-type pairs, which have exact witnesses in the supplied records, which have no match within a complete supplied selection, and which remain unresolved? Separately, what zone, reported DNSSEC and secondary-configuration observations were supplied?

## Original behavior and narrower scope

The imported handler resolves a domain to a zone and gathers zone details, one page of up to 100 records, DNSSEC status, account-level firewall clusters and secondary DNS configuration. A failed record lookup becomes an empty array and can trigger `MISSING_DNS_RECORDS`. A null or failed secondary lookup becomes `configured: false`. Zone status, a DNSSEC error label and the presence of account firewall mitigation then participate in an ordered root-cause ladder with operational instructions. The firewall observations do not supply a relationship to the queried zone. The listed configuration and record observations do not establish the claimed incident causes.

This analyzer keeps record selection distinct from operational diagnosis. It uses exact owner/type pairs, tests compatibility of each unknown key independently, and requires declared completeness before a bounded no-match result. Other configuration observations remain explicit context, never a substitute for query evidence. Account firewall inventory is excluded because this legacy path provides no zone association to analyze. There are no domains, network lookups, query metrics, DNS record contents, DNSSEC cryptographic material or executable instructions in the new contract.

This is distinct from the existing single-prefix event association, Worker target lookup, posture, interval and throughput contracts. Its useful join is a two-component record-selection matrix where a known incompatible component excludes a row despite another unknown component. Multiple exact records and all unresolved witnesses remain visible. The original handler, fetchers, synthesis, formatting, schemas, types, metadata, index and tests remain unchanged and unqualified.

## Strict normalized input

All input fields are required. Input and findings objects reject unexpected properties. `snapshot.schemas.ts` contains the strict source and findings structures; `snapshot.ts` derives the report and validates findings by reconstruction.

| Field | Accepted observations |
| --- | --- |
| `scopeAlias`, `zoneAlias` | Non-sensitive labels for one caller-normalized selection and zone scope |
| `capturedAt` | Integer epoch seconds from 1 through 4,102,444,800 |
| `basis` | Exact value `supplied_dns_record_selection_evidence` |
| `selectionState`, `queries` | Source state and zero through 8 `{alias, ownerAlias, recordType}` rows |
| `recordsState`, `records` | Source state and zero through 12 `{alias, ownerRef, recordType, proxied, modifiedAt}` rows |
| `zoneState`, `zone` | Source state and `{status, paused}` observation |
| `dnssecState`, `dnssecStatus` | Source state and reported normalized status |
| `secondaryState`, `secondary` | Source state and explicit configured/not-configured/unknown observation |

Every source state is `complete`, `partial` or `unavailable`. Unavailable query and record selections must be empty. Partial-empty, complete-empty and unavailable selections remain distinct. Completeness describes only the supplied selection; it does not verify authoritative inventory, account coverage, pagination completion or data provenance. Known observations remain usable under a partial source.

All aliases use the shared 1–48 ASCII letter/digit/underscore/hyphen schema. Query aliases are unique, selected `(ownerAlias, recordType)` pairs are unique, and record aliases are unique. Query and record aliases have independent namespaces. Different record aliases may share the same owner/type pair and remain separate witnesses. Aliases are caller-normalized labels, not DNS names; their matching is case-sensitive, with no DNS name normalization, suffix matching, wildcard expansion or record resolution.

Selected types are exactly `A`, `AAAA`, `CNAME`, `MX`, `TXT`, `NS`, `SRV` and `CAA`. Observed record types additionally permit known `other` and `unknown`. `other` means a type outside the selected vocabulary and cannot match a selected query. It is not an alias for an unknown type or a wildcard.

`ownerRef` is `{state: "known", alias}` or `{state: "unknown"}`. Omitted reference information must be represented as unknown; an omitted field is invalid. An unknown reference cannot carry an alias. There is no absent-owner state that could be mistaken for proof of a nonexistent record. `proxied` is required true, false or null. `modifiedAt` is a required shared epoch or null. These metadata fields never decide owner/type compatibility. Times before or after capture are retained without a freshness, chronology or simultaneity claim.

Zone status is `active`, `pending`, `initializing`, `moved`, `deleted`, `deactivated`, `other` or `unknown`; `paused` is a nullable boolean. DNSSEC status is `active`, `disabled`, `pending`, `error`, `other` or `unknown`. An unavailable zone requires unknown status and null paused; unavailable DNSSEC requires unknown status. These are supplied normalized labels, not independently verified service or cryptographic states.

Secondary observations are a strict union:

- `{state: "configured", peerCount, checkedAt}`: peer count is an integer from zero through 1,000,000,000 or null; checked time is a shared epoch or null.
- `{state: "not_configured"}`: explicitly observed no configuration, with no peer/time fields.
- `{state: "unknown"}`: configuration is unknown, with no peer/time fields.

An unavailable secondary source requires the unknown variant. Explicit not-configured is therefore distinct from failed or unavailable lookup evidence. Configured with zero reported peers is allowed as a supplied observation and does not imply misconfiguration. The peer-count bound is a local serialization constraint, not a provider capability claim. The whole input is a normalized evidence contract, not a statement about live Cloudflare API nullability or lifecycle guarantees.

No dedicated fields accept domains, real record contents, provider identities, IP addresses, firewall endpoints, keys, DS records, secrets or credentials. Alias syntax cannot establish anonymization or stable meanings; callers must remove sensitive and identifying data before invocation.

## Compatibility, classification and witnesses

For each selected query and supplied record:

1. A known owner alias different from the selected owner, or any known type different from the selected type, excludes the row. This remains true if the other component is unknown.
2. Both known components equal to the selected pair produce an exact match.
3. Otherwise the row is compatible but unresolved because at least one key component is unknown.

For example, a record with owner `mail` and unknown type cannot block a no-match result for owner `web`. A record with unknown owner and known type `MX` cannot block a no-match result for an `A` query. A row with both key components unknown is compatible with every selected pair. These relations are confined to the supplied labels and do not prove behavior of a DNS resolver.

Each selected query has complete `matchingRecordIndexes` and `unresolvedRecordIndexes` lists. Queries sort by their alias and records by theirs; indexes refer to these canonical arrays. Each record retains reverse `matchingQueryIndexes` and `unresolvedQueryIndexes`. Selected-pair uniqueness limits an exact reverse match to one query, while an unresolved record can be compatible with all eight. A record unused by selected queries has both lists empty and remains fully retained.

| Evidence for a selected query | Classification | Reason |
| --- | --- | --- |
| At least one exact matching record | `observed_present` | `matching_records` |
| No match, complete supplied record selection and no compatible unresolved row | `no_match_in_complete_selection` | `complete_selection_without_match` |
| Unavailable record source | `unknown` | `record_source_unavailable` |
| Partial selection without compatible unresolved rows | `unknown` | `incomplete_record_selection` |
| Complete selection with compatible unresolved rows | `unknown` | `unresolved_record_keys` |
| Partial selection with compatible unresolved rows | `unknown` | `incomplete_selection_and_unresolved_keys` |

An exact match establishes observed presence even under a partial source or alongside unresolved rows. The unresolved witnesses are still retained. A complete empty record selection can establish a bounded no-match result; an unavailable or partial empty source cannot. A no-match result says only that the supplied complete selection has no exact compatible record. It does not establish deletion, a DNS resolution failure, expected configuration correctness or an absent record elsewhere.

Counts retain selected, present, no-match, unknown and determinate queries; supplied, matched, unresolved and unused records; and every kind of unknown record field. Matched and unresolved record categories are disjoint because an exact tuple requires both key components known. The strict findings schema reconstructs accepted input and recomputes every relation, witness in both directions, classification, reason, count, canonical order, percentage and quality field. Inconsistent source states, fabricated derived values and extra fields fail validation.

## Score, confidence and complete unscored evidence

`noMatchSharePercent` is **queries with no match in the complete supplied record selection / determinate selected queries × 100**, rounded to two decimal places. Determinate queries are observed-present or bounded no-match. Each query contributes once, regardless of how many matching records it has. The canonical score equals this descriptive selection fraction.

`coverage.queryResolutionFraction` is **determinate selected queries / selected queries** and equals canonical confidence for scored reports. Record multiplicity, context flags, timestamps, proxy observations, unselected tuples and unused rows cannot inflate either denominator. Neither metric is a DNS failure rate, incident likelihood, risk score or calibrated probability.

`coverage.state` is partial when any source is incomplete, a selected query is unresolved, any retained record field is unknown, or any applicable zone/DNSSEC/secondary metadata is unknown. This includes unknown fields in unused records. An explicit `not_configured` observation has no missing peer/time metadata. Known error, paused, disabled or zero-peer values are not themselves unknown data and do not alter query classification. Contextual degradation can coexist with full query coverage and a zero confidence penalty.

Without any determinate selected query, the analyzer returns `not_scored`, `insufficient_evidence` and complete typed findings. An empty query selection has null resolution coverage; a nonempty wholly unresolved selection has zero. A fully observed-present selection has a valid score of zero, while a wholly unresolved selection has no score. All known configuration and unused record observations survive every unscored outcome.

The runtime must opt into the existing `hugr/unscored/1` boundary to preserve the compatible first error text block, full typed structured findings and matching JSON fallback in both text modes. Invalid input and arbitrary errors cannot gain synthetic evidence. No evidence is trimmed to fit a result.

## Verification and bounds

Provider typecheck passes. The complete Cloudflare suite passes **218 tests across 25 files**, including **32 new cases**, with all original tests retained. The focused cases use independent full handwritten scored and unscored expectations, all nine same/different/unknown key combinations, known-other exclusion, shared exact records, positive evidence under partial sources and unavailable unrelated context, source-state distinctions, independent metadata, zero-peer versus absent secondary configuration, strict variants and boundaries, forged witnesses/counts, deterministic ordering, input immutability and reporting-clock independence.

Adversarial fixtures use eight selected queries, twelve record observations, 48-character aliases and maximum accepted timestamps and peer counts. The fully unresolved dense case retains all 96 compatible query/record pairs, with all 96 indexes in each witness direction. The mixed scored case retains 88 unresolved pairs plus one exact match. A separate dense exact case retains all twelve witnesses on one selected query. Every scenario retains all twenty supplied rows and all independent contexts.

At reporting time `2026-01-01T00:00:00Z`, UTF-8 JSON measurements are:

| Complete measured object | Bytes |
| --- | ---: |
| Maximum-cardinality input fixture | 4,224 |
| Largest exercised scored envelope: bounded no-match with unused records | 11,133 |
| Scored envelope with dense exact witnesses | 11,110 |
| Scored envelope with mixed exact and unresolved witnesses | 10,729 |
| Largest exercised full unscored outer record with long retained references | 6,350 |
| Full unscored outer record with 96 unresolved pairs in both directions | 6,008 |

The full unscored measurement includes protocol, tool, error and all findings. `HUGR_DNS_RECORD_SELECTION_EVIDENCE_BOUND` emits these measurements and cardinalities. The unchanged 20,000-byte cap is preserved without trimming. These are specified adversarial measurements, not an exhaustive mathematical maximum, a token-count result, a latency benchmark or an agent-utility comparison. Zero provider calls is a source-review-only assertion, not instrumented network tracing.

This pure local analysis performs no network probe, domain lookup, provider call, DNSSEC verification, credential access, file read, persistence, executable action or remediation. It establishes no cause, outage, traffic effect, firewall interference, synchronization failure or affected resource. Live permissions, paging, retries, rate limits, network timeouts and provider cancellation remain outside the qualification. Existing shared runtime admission, timeout and cooperative cancellation guarantees remain unchanged. Standalone, MIT and free operation are preserved.

Provider checks do not automatically qualify the live handler or register a tool. Independent review, official-client candidate stdio, full Linux candidate CI, explicit catalog/registry promotion, clean production installation and exact-head final CI remain separate gates. This provider-only record does not claim that those later gates have passed or that a public runtime release exists.
