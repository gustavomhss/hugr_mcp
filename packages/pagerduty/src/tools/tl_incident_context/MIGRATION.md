# Incident/service context — bounded offline qualification

The preserved catalog ID is `pagerduty/incident_context`. The offline candidate is `pd_incident_service_context_snapshot`, exported as `@hugr/pagerduty/incident-service-context-snapshot`. The public API is `TOOL`, `IncidentServiceContextInput`, `IncidentServiceContextFindings` and `assessIncidentServiceContext(raw, now)`.

## Operator question and scope

Which supplied incidents can be joined to the explicitly referenced service observation, and which observed escalation-policy references or team sets agree, differ or remain unknown within those verified identity pairs?

The analyzer audits an evidence package before its service metadata is used as incident context. It keeps the requested and returned service identities separate, compares two independent dimensions, retains every witness and unused lookup, and measures only explicit context differences. A difference is not proof of an error: incident and service observations can describe different contexts without establishing drift, current routing behavior, ownership or a required response.

This differs from the existing PagerDuty snapshots for aggregate handoff documentation, reviewed incident-pair cohorts, service dependency reachability, automation definition/service membership and change-window association. It does not collect or reconstruct incident events. It performs no API calls, SDK initialization, credential access, publishing, execution or remediation.

## Preserved legacy behavior

The imported handler fetches a focal incident, then a service and optional changes, logs, custom fields and templates. It enriches the incident with the returned service without verifying that the returned service ID matches the requested service. It uses the first supplied acknowledgement as the first acknowledgement, translates `triggered` into an ownership assertion, and maps `high` urgency to P1 guidance. Optional failures become empty collections with separate degraded labels, mode selection excludes evidence, and custom-field normalization drops null values and stringifies other content.

Those behaviors and all original handler, schema, metadata, types, index and regression tests remain byte-for-byte preserved and unqualified. This new contract does not repair or expose the live handler. It accepts no event/log payloads, descriptions, custom-field values, acknowledgement records, templates, user identities, contact information or URLs. Status and urgency are retained only as independently supplied labels; they create no ownership, priority, impact or escalation conclusion.

## Strict normalized input

All fields are required and all objects are strict. There are no defaults that convert missing information into empty evidence.

| Field | Accepted observation |
| --- | --- |
| `scopeAlias` | Non-sensitive alias for the supplied selection |
| `capturedAt` | Integer epoch seconds from 1 through 4,102,444,800 |
| `basis` | Exactly `supplied_incident_service_context` |
| `incidentSourceState`, `serviceSourceState` | Independent `complete`, `partial` or `unavailable` source-selection declarations |
| `incidents` | Zero through 6 distinct incident observations |
| `services` | Zero through 6 distinct requested service lookup observations |

An incident observation is `{incidentAlias, serviceRef, escalationPolicyRef, teams, status, urgency}`. Incident status is `triggered`, `acknowledged`, `resolved`, `other` or `unknown`; urgency is `high`, `low` or `unknown`.

A service observation is `{requestedAlias, outcome, returnedAlias, escalationPolicyRef, teams, status}`. Outcome is `found`, `confirmed_absent` or `unknown`. Service status is `active`, `warning`, `critical`, `maintenance`, `disabled`, `other` or `unknown`. These are normalized caller-supplied labels, not independently evaluated health states.

Each reference is exactly `{state: "known", alias}`, `{state: "none"}` or `{state: "unknown"}`. None is an affirmative observation of no reference. Unknown includes information that was not supplied or could not be established; it never establishes absence. Unknown and none cannot carry an alias. The same text can appear in independent incident, service, policy and team namespaces; it does not implicitly connect those namespaces.

Each team set is `{state, aliases}`, with zero through 4 unique team aliases and its own source state. Complete-empty means an explicitly empty observed set. Partial-empty describes an incomplete supplied list. Unavailable requires an empty list. A partial set may retain known members without asserting that omitted members are absent.

A `found` service requires a non-null returned alias, which may differ from the requested alias. A `confirmed_absent` or `unknown` lookup requires `returnedAlias: null`, an unknown policy reference, unavailable-empty teams and unknown status. These placeholders prevent metadata for a service that was not found from being treated as observed service facts. Confirmed absence does not identify a reason such as deletion or access denial.

Unavailable top-level sources must have empty arrays. Complete and partial sources may also be empty; those states remain distinct. Completeness applies only to the supplied selection and does not prove account coverage, pagination, authorization or provenance. Known rows remain usable in a partial selection.

All aliases use the shared 1–48 ASCII letter/digit/underscore/hyphen schema. Incident aliases and requested service aliases are unique within their own families. Returned identities need not be unique across different requested lookups; a returned identity never changes which lookup was requested. Each team list rejects duplicate aliases. Syntax cannot independently establish anonymization, so callers must supply non-sensitive aliases with stable meanings. Capture time provides context only; it does not establish freshness or temporal comparability.

## Exact joins and independent comparisons

Findings retain all accepted input fields. Incidents sort by `incidentAlias`, services by `requestedAlias`, and each team list by alias. All indexes refer to these canonical arrays. A known incident service reference selects a service lookup only by equality with `requestedAlias`. `serviceIndex` records that lookup even if its outcome is unknown, absent or mismatched. Services contain reverse `referencingIncidentIndexes`; unused service observations remain in the same array.

| Evidence | `serviceResolution` |
| --- | --- |
| Found lookup with the exact returned identity | `identity_matched` |
| Found lookup with a different returned identity | `identity_mismatch` |
| Explicit confirmed-absent lookup | `confirmed_absent` |
| Incident explicitly has no service reference | `reference_absent` |
| Incident service reference unknown | `reference_unknown` |
| Supplied lookup outcome unknown | `lookup_unknown` |
| Known reference has no supplied lookup in a complete or partial collection | `lookup_not_supplied` |
| Known reference and service source unavailable | `source_unavailable` |

Missing lookups remain unknown even when the service collection is complete. The analyzer does not search by returned alias, reinterpret a mismatched lookup as another requested observation or use mismatched metadata for either comparison.

Every incident has separate `policyComparison` and `teamComparison` objects. Each has state `same`, `different`, `unknown` or `not_applicable` and an explicit reason. A policy difference never removes an unknown team dimension, and a team difference never removes an unknown policy dimension.

For an exact identity pair, policy comparison requires both references to be known or none. Two known equal aliases, or two explicit none references, compare the same. Different known aliases or a known/none pair compare different. An unknown reference keeps that dimension unknown.

Team-set comparison requires both sets to be complete, including explicitly empty sets. Only then do equal membership and different membership become `same` or `different`. Any partial or unavailable team set keeps the dimension unknown. Exact matched identity pairs still retain `commonTeamIndexes`, `incidentUnmatchedTeamIndexes` and `serviceUnmatchedTeamIndexes` for their supplied lists. Common witnesses carry both `incidentTeamIndex` and `serviceTeamIndex`. Unmatched means no equal alias in the other supplied list; it does not prove absence outside an incomplete list. Both comparison states remain unknown for an unresolved service, and team witnesses are empty because no service metadata is eligible for comparison.

An explicit none service reference makes both dimensions `not_applicable`, with no team witnesses. Its independently supplied policy, teams, status and urgency remain retained. It is not replaced with an empty incident context.

## Score, coverage and full unscored evidence

There are two selected comparison dimensions per incident: policy and teams. Only the two dimensions of an explicit none service reference are excluded as not applicable. Unknown service references, missing lookups, unknown outcomes, confirmed-absent lookups and mismatched returned identities remain eligible but non-comparable.

`contextDifferenceSharePercent` and the canonical score equal **different dimensions / comparable dimensions × 100**, rounded to two decimal places. Comparable dimensions are exactly those classified same or different. Policy and teams each contribute one dimension per incident; they are not weighted by team size or lookup multiplicity. Several incidents can reference one service without deduplicating their distinct comparisons. This is a descriptive dimension share, not a fraction of faulty incidents or services.

`coverage.comparableDimensionFraction` and scored confidence equal **comparable dimensions / eligible dimensions**. Eligible dimensions equal twice the selected incident count minus not-applicable dimensions. Unknown reference eligibility stays in that denominator. An empty eligible denominator has null coverage. The fraction is not calibrated certainty or a measure of source completeness.

`coverage.state` describes the quality of all supplied context, including unused lookups. It is partial when a source is incomplete, a dimension remains unknown, incident metadata is unknown/incomplete, or a supplied service lookup is unknown, identity-mismatched or has unknown/incomplete found-service metadata. Required unknown placeholders on a confirmed-absent lookup are not extra missing-metadata defects. Independent uncertainty can coexist with coverage one and a zero confidence penalty.

If no dimensions are comparable, the analyzer returns `not_scored`, `insufficient_evidence` and complete typed findings. Known incident metadata, verified joins, team witnesses, explicit absence and unused service observations remain intact. It does not fabricate a zero score. The runtime adapter must retain the full structured findings in the existing `hugr/unscored/1` outer record and preserve matching JSON evidence in both text modes.

The strict findings schema reconstructs the accepted input and recomputes canonical ordering, identity resolution, both comparison dimensions, all forward/reverse witnesses, every count, coverage and percentage. Fabricated derived fields, contradictory source observations and extra properties are rejected.

## Verification boundary

Provider tests include complete handwritten scored and unscored expectations; independent unknown dimensions; complete, partial and unavailable team sets; explicit none eligibility; confirmed absence versus unknown lookups; missing lookup under complete source declarations; mismatched returned identities; shared lookups and separate namespaces; retained unused metadata; strict input/output invariants; deterministic ordering; input immutability; and reporting-clock independence.

Provider typecheck passes. The complete PagerDuty suite passes **237 tests across 26 files**, including 35 new cases and all preserved regressions. Frozen offline installation reused all 239 packages with no downloads or dependency changes.

Maximum-cardinality fixtures retain all 6 incidents, 6 service lookups and 4 team aliases per set, with 48-character aliases and the maximum accepted capture epoch. The `HUGR_INCIDENT_SERVICE_CONTEXT_BOUND` marker records UTF-8 JSON bytes for complete scored envelopes and complete unscored outer records, using fixed reporting time `2026-01-01T00:00:00Z`. Sparse, dense, mixed and fully unresolved evidence layouts are included. No record or witness is trimmed, and the unchanged 20,000-byte canonical cap is enforced. These measured fixtures are not an exhaustive mathematical maximum, a token count or a latency/utility claim. Provider-call absence is based on source review, not instrumented network tracing.

| Measured complete object | UTF-8 JSON bytes |
| --- | ---: |
| Input with maximum cardinality and long aliases | 6,639 |
| Scored envelope with sparse team witnesses | 14,664 |
| Scored envelope with dense team and shared-service witnesses | 15,582 |
| Scored envelope with matched and mismatched service lookups | 14,703 |
| Full unscored outer record with all service identities mismatched | 9,491 |
| Full unscored outer record with dense witnesses and unknown dimensions | 10,416 |

Scored measurements pass the shared `prepareQualifiedEnvelope` boundary. Both unscored measurements include `protocol`, `tool`, `error` and the complete findings object, with all six records in each source family and all four supplied team aliases per set retained.

Independent review, official-client candidate transport and full Linux Foundation CI remain separate gates before production promotion. The provider contract alone does not establish those gates, public release readiness or qualification of the preserved live handler.
