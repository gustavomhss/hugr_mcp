# IPv4 address membership — bounded offline contract

The existing catalog ID is `supabase/network_threat_view`. This candidate is `supabase_network_address_membership_snapshot`, exported through `@hugr/supabase/network-address-membership-snapshot`. Its public API is `NetworkAddressMembershipInput`, `NetworkAddressMembershipFindings` and `assessNetworkAddressMembership`.

## Operator question

Which supplied IPv4 addresses belong to the supplied IPv4 CIDR ranges, which are confirmed outside a complete supplied range set, and which remain unresolved? The answer preserves every observed address, CIDR, normalized network boundary and pairwise witness. Supplied network-configuration status remains independent context.

This is mathematical set membership. It does not establish active bans, a threat, compromise, a configuration conflict, network reachability, effective access or eligibility for changing any rule. It does not test endpoints or collect network observations.

## Preserved implementation and scope change

The imported live handler fetches network bans and network restrictions. It maps missing ban/range response fields to empty arrays, uses permissive `parseInt`-based IPv4/CIDR conversion, and produces hints that interpret overlap as possible misconfiguration and an empty range list as allowing all connections. Its displayed results are subject to output truncation. Those conclusions and collection behaviors are outside this candidate's qualification.

The legacy handler, input schema, metadata, types, index and original regression tests are unchanged. This candidate adds a strict offline contract beside them. It does not repair or expose the live handler. The existing Supabase snapshots cover other questions; this candidate specifically adds exact address/range correspondence with independent source completeness.

## Input contract

Required top-level fields are `scopeAlias`, `capturedAt`, `basis: "supplied_ipv4_network_membership"`, `family: "ipv4"`, and the three sources below. Capture time is an integer epoch from 1 through 4,102,444,800; it identifies the supplied observation and does not imply recency or configuration application time.

| Source | Fields and bounds |
| --- | --- |
| `configuration` | `state`; `reportedStatus` equal to `applied`, `not_applied`, `pending`, `other` or `unknown`. |
| `addresses` | `state`; zero through 12 records with unique `alias` and nullable `address`. |
| `ranges` | `state`; zero through 8 records with unique `alias` and nullable `cidr`. |

Source states are `complete`, `partial` and `unavailable`. An unavailable collection must be empty. Unavailable configuration must have unknown status. Complete collections may contain null observations; null is an explicit unknown and reduces data quality. Omission is malformed input. All objects are strict and reject additional fields. No credential, project ID, endpoint, remediation command, ban reason or free-form content is accepted as a dedicated field.

Aliases are 1–48 ASCII letters, digits, underscores or hyphens and are unique within each family. Different records may contain identical address/CIDR values, and an address alias may equal a range alias. Neither causes a join or deduplication. Scope and record aliases are caller assertions; their syntax cannot establish authorization, anonymity or provenance. Use only data the operator is authorized to analyze.

Completeness describes the selected source supplied by the operator. A selection clipped to these local bounds must be marked partial if it omits records from its intended range. No provider pagination or project-wide discovery is performed.

### IPv4 and CIDR grammar

Only dotted-decimal IPv4 with exactly four octets is accepted. Each octet is either `0` or a decimal integer from 1 through 255 without leading zeros. Signs, whitespace, terminal newlines, hexadecimal/octal forms, abbreviated addresses, trailing characters and numeric coercion are rejected. IPv6, IPv4-mapped IPv6 and hostnames are unsupported and rejected.

A CIDR requires an explicit slash and decimal prefix 0 through 32, with no sign, leading zeros, whitespace, fractional notation, exponent or suffix. Host bits in the supplied CIDR address are accepted and preserved in the original `cidr`. For example, `192.0.2.99/24` remains visible while its normalized network is `192.0.2.0/24` with inclusive bounds `192.0.2.0` and `192.0.2.255`.

The analyzer uses exact integer arithmetic for all 32-bit unsigned addresses. `/0` includes all IPv4 values; `/32` includes exactly its supplied address. `/31` retains both mathematical members. Network and broadcast addresses participate normally: no service-specific usability assumption is made.

## Findings, witnesses and classification

Findings preserve all input fields. Both collections sort independently by exact alias. All indexes refer to these canonical sorted arrays, starting at zero. Every supplied address/range pair belongs to exactly one class, retained in both directions:

- Each address has `matchedRangeIndexes`, `nonmatchingRangeIndexes` and `unknownRangeIndexes`.
- Each range has `matchingAddressIndexes`, `nonmatchingAddressIndexes` and `unknownAddressIndexes`.
- A pair is unknown if the address or CIDR is null. Otherwise the numeric address is compared with the inclusive normalized network bounds.

Each range also records `normalizedCidr`, `networkAddress`, `lastAddress`, `prefixLength` and `hostBitsPresent`. These five fields are all null for a null CIDR. The supplied CIDR is always retained, including host bits. Known ranges unused by any address remain visible.

The address-level comparison uses this priority:

| Condition | `comparison` | `reason` |
| --- | --- | --- |
| Address is null | `unknown` | `address_unknown` |
| One or more observed matching pairs | `member` | `observed_match` |
| Known address; complete range source; no null ranges and no matches | `nonmember` | `complete_no_match` |
| Otherwise, unavailable range source | `unknown` | `ranges_unavailable` |
| Otherwise, partial range source | `unknown` | `ranges_incomplete` |
| Otherwise, unknown CIDR in the complete range source | `unknown` | `unknown_range` |

A positive witness establishes membership in the supplied set even when additional ranges are unknown or omitted. An unmatched known range remains a negative pair witness, but it cannot establish overall nonmembership when another range is unknown or the collection is incomplete. All those witnesses remain visible.

A known address is a nonmember of a complete-empty observed range set. That does not mean the service allows or denies it. An unknown address remains unresolved even for a complete-empty range set. Partial-empty and unavailable ranges remain distinct and cannot establish nonmembership. The completeness of the address source does not alter the mathematical comparison of an individual supplied row.

The `summary` retains selected/known/unknown address and range counts; comparable/member/nonmember/unresolved address counts; and matched/nonmatching/unknown pair counts. The pair counts sum to selected addresses multiplied by selected ranges, with at most 96 pairs. Multiple matching ranges count as multiple witnesses but only one member address.

`dataQuality` is complete only when every source is complete and all supplied address, CIDR and configuration-status observations are known. It is unavailable only when all three sources are unavailable. All other combinations are partial. A supplied status of `other` is a known normalized observation; its operational meaning is not inferred.

The findings schema reconstructs the input and recomputes the exact canonical output. It rejects invented counts, ratios, network bounds, pair indexes, reverse relationships, classifications, source inconsistencies and noncanonical ordering. Rows and witnesses are never trimmed to fit a response.

## Score and complete unscored evidence

The score is `membershipSharePercent`: member addresses divided by comparable addresses, multiplied by 100 and rounded to two decimal places. Comparable means member plus nonmember. Confidence is `comparisonCoverage`: comparable addresses divided by supplied address records. It is not probability, correctness, project-wide completeness or access confidence. Configuration status is never part of either denominator.

No comparable addresses yields `not_scored` with `insufficient_evidence` and complete typed findings. An empty address selection has null coverage; a nonempty selection with no determinate comparisons has zero coverage. Neither becomes a zero score. A known nonmember selection can legitimately score zero.

Scored reports use `observed_ipv4_membership` for complete data and `partial_ipv4_membership_observations` otherwise. A partial report may have confidence one if every supplied address comparison is determinate while configuration or source selection remains incomplete. Those data gaps remain explicit even when their comparison-coverage penalty is zero.

The production adapter must use the existing complete `hugr/unscored/1` transport for unscored findings. The error flag and first `insufficient_evidence` text block remain compatible; structured evidence and the second JSON text block preserve all findings. Both text modes retain identical evidence. The unchanged 20,000-byte canonical limit fails explicitly.

## Validation and implementation boundary

The provider suite uses independently written expected findings and tests complete/partial/unavailable sources, unknown observations, complete-empty versus unavailable sets, multiple witnesses, duplicate values with distinct aliases, canonical ordering, invalid input/output, unsigned boundary arithmetic, `/0`, `/1`, `/8`, `/16`, `/24`, `/31`, `/32`, host-bit normalization, preservation of input and independence from report generation time.

Maximum-cardinality fixtures exercise 12 addresses, eight CIDRs, 48-character aliases, and all 96 pair witnesses in both directions. Dense, sparse, mixed and complete unscored measurements are emitted as `HUGR_NETWORK_ADDRESS_MEMBERSHIP_BOUND`. These are UTF-8 JSON sizes of specified fixtures, not token savings, exhaustive size maxima, live behavior or model utility. The provider-call label has basis `source_review_only`, not an instrumented network trace.

At the fixed reporting clock `2026-01-01T00:00:00Z`, the specified mixed input measures **1,996 bytes**. Complete canonical envelopes measure **10,097 bytes** for dense matches, **10,319 bytes** for sparse matches and **10,128 bytes** for mixed evidence. The complete unscored outer record measures **6,068 bytes**, retaining all 20 observations and 96 unknown pair witnesses. Local provider typecheck passed; the full provider suite passed **179 tests across 22 files**, including 28 new tests. A focused run of the bounds case with the verbose reporter exposed its receipt after the default full-suite reporter suppressed console output; it did not replace the full-suite run.

The implementation imports only Zod and the shared snapshot protocol. It has no provider client, filesystem access, network access, credential lookup, persistence, configuration change or remediation. Live permission failures, rate limits, pagination and timeouts remain outside this qualification. Runtime admission/cancellation behavior is reused without additional guarantees.

Root owns official-client MCP fixtures, independent review, candidate Linux CI, explicit registration, production-only install parity and final CI. This document records a candidate contract; it does not by itself qualify a live integration or publish a runtime release.
