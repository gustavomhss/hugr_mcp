# Incident and alert-rule associations — bounded offline evidence

The preserved [live handler](handler.ts) filters the incident list to status 1 or 2 before honoring a requested incident. An empty active list therefore prevents an explicit focus on an incident that may be resolved or absent from that list. It does not check the returned identity of either the requested incident detail or the referenced rule. It labels every non-2 detail status as WARNING, calculates an active duration from `Date.now()` without requiring an active status, and produces a threshold-breach explanation from a status label. Its bounded textual list also does not preserve every supplied incident. The imported handler, metadata, schema, types, index and regression tests remain unchanged and unqualified.

## Operator question and scope

For explicitly selected incident aliases, which supplied incident-to-alert-rule chains have independently matched identities, which have explicit association gaps, and which remain unresolved? Preserve the requested and returned identities, unknown states, unused observations and raw rule references so an operator can see where an association is actually supported.

- MCP name: `sentry_incident_rule_association_snapshot`.
- Package export: `@hugr/sentry/incident-rule-association-snapshot`.
- API: `IncidentRuleAssociationInput`, `IncidentRuleAssociationFindings`, `assessIncidentRuleAssociation`, `TOOL`.
- Existing catalog ID: `sentry/incident_triage`.
- Literal basis: `supplied_incident_rule_associations`.

This is an offline analysis of caller-supplied normalized observations. It makes no provider calls, validates no live endpoint and requires no credentials. The caller supplies observations from an authorized, consistently scoped environment. No live incident enumeration, automatic target selection, raw provider-ID conversion, active-incident filtering, alert-condition evaluation or remediation occurs. The aliases selected by the caller are honored regardless of status. The existing replay/issue snapshot concerns a separate replay-reference mapping; this snapshot validates both returned identities in a selected incident-detail/rule-lookup chain and preserves independently observed incident and rule context.

## Strict input contract

All fields are required; every object is strict. Aliases use the shared one-to-48-character ASCII `[a-zA-Z0-9_-]` schema. `capturedAt`, `startedAt` and `detectedAt` use integer epoch seconds from 1 through 4,102,444,800, with null permitted only for the latter two. `scopeAlias`, `capturedAt` and the literal `basis` accompany these three collections:

| Collection | Shape and limit |
| --- | --- |
| `selections` | `{state, incidentAliases}`; at most six unique incident aliases |
| `incidents` | `{state, records}`; at most six incident lookup observations, unique by `requestedAlias` |
| `rules` | `{state, records}`; at most six rule lookup observations, unique by `requestedAlias` |

Each collection state is `complete`, `partial` or `unavailable`. Unavailable collections must be empty. A complete declaration describes only the supplied selection; it is not organization-wide completeness and does not establish the absence of an omitted lookup. Empty-complete, empty-partial and unavailable collections remain distinguishable.

Each incident lookup has:

```text
requestedAlias, outcome, returnedAlias, status,
startedAt, detectedAt, ruleRef
```

`outcome` is `found`, `confirmed_absent` or `unknown`. A found lookup must carry `returnedAlias`; it may mismatch the requested alias. Incident `status` is `warning`, `critical`, `resolved`, `other` or `unknown`. `ruleRef` is exactly `{state: "known", alias}`, `{state: "none"}` or `{state: "unknown"}`. Null times are unknown observations, not zero times. A nonfound incident requires null returned identity and timestamps, unknown status, and an unknown rule reference.

Each rule lookup has:

```text
requestedAlias, outcome, returnedAlias, status,
aggregateAlias, timeWindowMinutes, threshold
```

Found rules require a returned identity. Rule `status` is `active`, `inactive`, `other` or `unknown`. `aggregateAlias` is an alias or null, `timeWindowMinutes` is an integer from zero through 525,600 or null, and `threshold` is a finite number between −1,000,000,000 and 1,000,000,000 or null. These are retained observations, not a guarantee of valid live configuration. Zero window/threshold values and negative thresholds remain numeric observations. Nonfound rules require null returned identity, aggregate, window and threshold, plus unknown status.

Raw identifiers, incident titles, organization/project names, aggregate expressions, user information, URLs, payloads and credentials are outside the input contract. Aliases must be stable and non-sensitive; syntax alone cannot prove anonymization or provenance. Provider denial, failure, omission or unavailability must never be normalized to `confirmed_absent` or a `none` reference.

## Identity checks and classifications

Selections are sorted by incident alias; lookup observations are sorted by requested alias. Each selected alias first matches an incident lookup by `requestedAlias`. A found incident advances the selected chain only when its returned alias equals that requested alias. Its explicit known rule reference then matches a rule lookup by requested alias; a found rule must independently return the requested identity. No observation is redirected using a returned alias, and equal alias text in the incident and rule namespaces does not create a reference.

| Incident evidence | Rule evidence | Classification |
| --- | --- | --- |
| Explicitly confirmed absent | Not needed | `incident_absent` |
| Identity matched | Explicit `none` reference | `no_rule` |
| Identity matched | Known reference and identity-matched found rule | `matched_rule` |
| Identity matched | Known reference and explicitly confirmed-absent rule | `rule_absent` |
| Missing, unavailable, unknown or identity-mismatched incident | Cannot advance the selected chain | `unresolved` |
| Identity-matched incident | Unknown reference, or missing/unavailable/unknown/identity-mismatched rule lookup | `unresolved` |

`incidentResolution` preserves `identity_matched`, `identity_mismatch`, `confirmed_absent`, `lookup_unknown`, `lookup_not_supplied` and `source_unavailable`. `ruleResolution` preserves those lookup results plus `reference_none`, `reference_unknown`, `incident_unresolved` and `incident_absent`. A missing row has `lookup_not_supplied` under complete or partial source declarations and `source_unavailable` only when that entire source is declared unavailable.

Absence and no-reference are explicit observations within the supplied scope. They do not establish deletion, global nonexistence, alert suppression, erroneous configuration or a required operational action. Status labels and numeric configuration values never turn an unresolved identity chain into a matched association.

## Complete evidence and indexes

Findings contain `scopeAlias`, `capturedAt`, `basis`, all three original source states, every supplied incident/rule lookup field, all selected aliases, derived rows, counts, coverage and the share. Input `selections.incidentAliases` is losslessly represented as `selections.records[].incidentAlias`; no selected status is filtered.

Every index is zero-based in a sorted output collection:

| Field | Meaning |
| --- | --- |
| Selection `incidentIndex` | Lookup requested for this alias, including unknown, absent or identity-mismatched results |
| Incident `selectionIndex` | Reverse selected-alias reference; null for unused incident lookup observations |
| Selection `ruleIndex` | Rule lookup reached only after incident identity matched and its rule reference was known; the rule lookup itself can still be unknown, absent or mismatched |
| Rule `selectionIndexes` | Reverse selected-chain rule-lookup references; association validity still requires `ruleResolution: identity_matched` |
| Incident `rawRuleIndex` | Lookup matching the observed known rule reference, even if that incident is unused or its returned identity mismatches |
| Rule `rawIncidentIndexes` | Reverse raw references from incident lookup rows; these are not validated selected-chain associations |

Index arrays are in ascending numeric order. Every unused lookup remains present. A mismatch retains the returned identity and every supplied metadata field; its raw rule reference does not complete a selected incident's chain. A known raw reference from an unused incident to an omitted rule is retained as an alias with null `rawRuleIndex`; the absence of that unused lookup does not manufacture a negative assertion or a selected-chain gap.

Each incident retains signed `startedOffsetSeconds` and `detectedOffsetSeconds`, calculated separately as timestamp minus capture time, or null for an unknown timestamp. Future and inverted timestamps are retained. No active duration, latency, freshness or chronology validity is inferred from these offsets.

## Score, coverage and metadata quality

A determinate selection is `matched_rule`, `rule_absent`, `incident_absent` or `no_rule`. The association-gap numerator is `absentIncidents + absentRules + noRuleReferences`; score is that numerator divided by determinate selected chains, as a percentage rounded with the shared two-decimal helper. It describes explicit association gaps only. It is not incident severity, an error rate, rule correctness, threshold breach, service health or customer impact.

Confidence and `coverage.determinateSelectionFraction` are the exact fraction of determinate selected chains over all selected aliases. Each distinct selected incident counts once, including when several refer to one rule. Metadata and unused lookups never add a denominator. An empty selection has null coverage; a nonempty wholly unresolved selection has zero coverage.

`coverage.state` is partial if any source is partial/unavailable, any selected chain is unresolved, any supplied lookup outcome is unknown, any found lookup has a returned-identity mismatch, or any found lookup has unknown metadata. Incident metadata includes status, started/detected times and rule reference. Rule metadata includes status, aggregate alias, window and threshold. These quality checks include unused lookup observations. Schema-required unknown/null metadata on an explicitly absent lookup is not an additional defect. A known unused rule reference does not require an omitted rule lookup to be supplied. Source diagnostics also disclose missing lookups required by selected chains. Full chain coverage can coexist with unknown independent metadata and a zero numerical confidence penalty.

Counts separately report selected incidents, matched rules, absent incidents/rules, explicit no-rule references, unresolved and determinate selections, gaps, supplied/used/unused incident and rule lookups, and raw-referenced rule lookups. A used rule lookup is referenced by at least one `selectionIndexes` entry; a raw-referenced rule lookup has at least one `rawIncidentIndexes` entry. Neither count asserts a valid returned identity or operational impact.

With no determinate selection, the analyzer returns full typed `not_scored` findings. The runtime can publish them as `hugr/unscored/1`, preserving every source state, raw and selected-chain reference, unknown/mismatched outcome, independent metadata field, unused lookup, timestamp offset and count. No missing observation becomes a zero score.

The handwritten six-selection test has one matched rule, one confirmed-absent rule, one confirmed-absent incident, one explicit no-rule reference, one mismatched incident and one omitted incident lookup. Its share is 3/4 = 75%, with confidence 4/6. The mismatched incident's known raw reference remains visible but cannot complete its selected chain. Selecting only the mismatched and omitted incidents produces unscored findings while retaining all six incident and all six rule lookup observations.

## Bounds and measured evidence

Schemas cap each source at six records, all aliases at 48 characters, each index at 0–5 and each count at 0–6. Findings validation reconstructs the exact normalized input and recomputes sorting, identities, selected chains, raw references, indexes, offsets, counts, coverage and share; inconsistent derived output is rejected. The unchanged canonical-object boundary remains 20,000 UTF-8 JSON bytes. No output is trimmed to meet it.

The maximum-cardinality fixtures use six selections, six incident lookups and six rule lookups with 48-character aliases. The dense case sends every selected incident to the same rule, preserving all six selected-chain and all six raw reverse references. The mixed case preserves incident and rule identity mismatches. The unscored case changes every incident returned identity to a mismatching alias while preserving all raw rule references and all independent rule metadata. At fixed report time `2026-01-01T00:00:00Z`, the `HUGR_INCIDENT_RULE_ASSOCIATION_BOUND` test recorded these UTF-8 JSON measurements:

| Specified fixture record | Bytes |
| --- | ---: |
| Dense supplied input | 4,142 |
| Dense scored `hugr/1` envelope | 11,864 |
| Mixed scored `hugr/1` envelope | 11,919 |
| Complete `hugr/unscored/1` outer record | 6,555 |

Both scored fixtures also passed the unchanged shared canonical preparation boundary. The complete outer unscored object retained all six selections and all twelve lookup rows. These are specified-fixture measurements, not exhaustive maxima, token savings, utility scores or network-instrumentation results. The `providerCalls: 0` statement has basis `source_review_only`.

Local provider verification with pnpm 10.32.1 passed `corepack pnpm --filter @hugr/sentry typecheck` and the full `corepack pnpm --filter @hugr/sentry test` suite: **898 tests in 24 files**, including 70 new snapshot tests and all 828 existing tests. The byte test was additionally selected on its own with console interception disabled to collect the complete measurement marker; the full-suite result is the unfiltered provider run.

Candidate provider typecheck/tests, independent review, official-client subprocess tests, full Linux candidate CI, explicit production registration and clean production-only installation remain separate gates. This document specifies only the offline implementation for the existing catalog ID. It does not qualify the preserved live handler, publish a release or establish unsupported operational conclusions.
