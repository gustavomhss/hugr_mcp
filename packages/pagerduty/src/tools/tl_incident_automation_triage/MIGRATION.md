# Incident automation definition association snapshot

## Operator question and source boundary

For one supplied incident service alias, which supplied action and workflow definitions have an explicit service association, and what runner assignment or recorded timestamp evidence accompanies those definitions?

The candidate is `pd_incident_automation_definition_snapshot`, exported through `@hugr/pagerduty/incident-automation-definition-snapshot`. It is a pure offline analyzer, with no credentials, SDK, network request, account discovery, execution, file access or persisted state. The caller supplies normalized anonymous observations from an authorized scope. Alias syntax permits only bounded ASCII letters, digits, underscores and hyphens; syntax cannot establish that an alias is anonymous. The caller remains responsible for removing real identities and sensitive information.

The original `pd_incident_automation_triage` handler remains unchanged and unqualified. It fetches an incident, action definitions and workflow definitions, matches service-name substrings, falls back to all definitions and enriches the top action. Its `mode` does not select a different execution-status path. A last-run timestamp does not establish an outcome, and a workflow update time describes a definition rather than an execution. The offline contract therefore does not retain unsupported readiness or workflow-execution claims. It does not reconstruct mappings from names or descriptions. Caller-supplied explicit service aliases are additional normalization assertions, not verified PagerDuty relationships or provider-derived provenance.

This candidate differs from the existing workflow rehearsal snapshot: that tool compares paired observed outcomes from ordinary rehearsals. This tool assesses definition-to-service membership and preserves separate metadata; it takes no rehearsal, execution result or effectiveness input.

## Input and retained evidence

`IncidentAutomationDefinitionInput` is strict. It accepts one scope alias, capture epoch seconds, incident alias and nullable incident service alias; a fixed `supplied_explicit_service_associations` basis; independent incident, action and workflow source states (`complete`, `partial`, `unavailable`); and a recency threshold from 1 to 2,678,400 seconds, inclusive.

There are at most 12 action definitions and 12 workflow definitions. Each has a unique alias within its source and either `null` service mappings or a set of up to four unique service aliases. `null` is unknown mapping; `[]` explicitly means no supplied association. The same alias may exist in the separately typed action and workflow namespaces. Unavailable action/workflow sources must carry empty arrays. An unavailable incident source must have a null service alias; complete or partial incident context may still explicitly lack that field.

Actions retain kind (`process_automation`, `script`, `unknown`), runner assignment (`assigned`, `unassigned`, `unknown`) and nullable last-run epoch seconds. Workflows retain nullable definition-update epoch seconds. Unknown timestamps are not interpreted as never executed or never updated. Timestamps after capture time are invalid. No script, command, description, raw provider object, credentials, execution status or real provider identifier is accepted.

`IncidentAutomationDefinitionFindings` retains every accepted observation, source state and capture context. Rows and service-alias sets are canonically sorted. Each definition receives an exact, case-sensitive `matches`, `other` or `unknown` association. A missing incident service makes every comparison unknown, even when other evidence remains available. Runner assignment is independent of action kind: an unassigned script is not declared unusable, and an assigned process-automation action is not declared ready.

Recorded timestamp age is capture minus timestamp. `within_threshold` includes equality; `older` is strictly above the threshold; unknown timestamps keep null ages and `unknown` recency. Last-run recency establishes neither success nor relevance to this incident. Recent workflow definition changes establish no run, enabled status or readiness.

## Decision and incomplete evidence

The score is **matching definitions / comparable definitions × 100**, rounded to two decimal places. Comparable definitions have both a known incident service and a known explicit service-alias set. Each definition counts once, even if it lists several services. A known empty set is a nonmatch; unknown mappings are excluded from the denominator. This is a descriptive share of the caller's selection, not readiness, usefulness, risk, execution success, incident coverage or a ranking recommendation.

Confidence is **comparable definitions / selected definitions**, with no probabilistic interpretation. Incomplete source states, unresolved associations or unknown action kind/runner/timestamps make the report partial. A partial source can have confidence 1 when all supplied definitions are comparable; the degradation remains explicit and its confidence penalty is zero. Source completeness is caller-declared for an intended bounded selection and does not establish account-wide completeness. Source status and per-field unknowns remain independent.

If there are no comparable definitions, the analyzer returns `not_scored` with `insufficient_evidence` and the complete typed findings. Complete-empty, partial-empty and unavailable sources retain different states. Empty source selections have null comparison coverage; nonempty all-unknown selections have zero comparison coverage. Neither is converted into a zero membership score. Known nonmatching definitions can produce a scored zero.

The findings schema cross-validates source consistency, timestamp constraints, exact association classifications, recency, canonical order, every derived count, coverage and percentage. Unsupported nested fields and fabricated derived values fail validation. There are no next actions, affected-resource assertions, causal joins or automated remediation.

## Verification and measured limits

The provider suite covers literal expected findings, exact versus substring matches, unknown versus empty mappings, multiple associations, all runner assignments across action kinds, inclusive time boundaries, missing incident context, source-state distinctions, partial selections, unscored retention, contradictory source input, future timestamps, duplicate identities, malformed scalars, strict nested fields, cardinality limits, fabricated derived output, deterministic sorting and input immutability.

A fixed maximum-cardinality fixture exercises 12 actions, 12 workflows, four 48-character service aliases per definition, 48-character context/definition aliases and extreme accepted timestamp ages. It validates the complete scored envelope through `prepareQualifiedEnvelope` and measures the complete unscored outer record against the 20,000-byte canonical limit. Every row is retained; no truncation is used. These are UTF-8 byte measurements for specified adversarial fixtures, not token counts, a proof over every accepted input, or a claim of superiority. Source review establishes zero provider calls; the printed test count is not an instrumented network trace.

Provider tests and typecheck alone do not promote this candidate. Candidate official-client stdio evidence, independent review and full Linux CI must pass before explicit production registration. Catalog promotion and clean production-install verification remain separate gates managed by the qualification workflow.
