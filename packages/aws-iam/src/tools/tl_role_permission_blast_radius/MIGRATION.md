# IAM role permission scope snapshot

## Identity and operator question

Existing catalog ID: `aws-iam/role_permission_blast_radius`. Candidate MCP name: `aws_iam_role_permission_scope_snapshot`. Export: `@hugr/aws-iam/role-permission-scope-snapshot`. Offline supplied observations only.

Which fully observed Allow statements in the supplied normalized policy selection have broad action/resource scope? Which supplied trust statements combine wildcard principal and AssumeRole? These are separate descriptive questions. The original live handler remains preserved and unqualified.

## Why the old report is insufficient

The legacy handler treats Action=* as full admin even with a specific Resource; skips parse failures; reads only ten inline and ten managed policies without establishing full pagination; and can describe a wildcard trust principal as assumption permission without checking Effect, Action or conditions. Its reports also truncate evidence. The recovered PR candidate had two failing tests: incorrect expected canonical order and a boundary scenario that exceeded the unchanged 20,000-byte publication limit. Neither test was skipped.

## Strict input and preservation

All fields are required: `roleAlias`, `capturedAt`, `basis: supplied_normalized_role_statements`, `policySetState`, `trustPolicyState`, `permissionStatements`, `trustStatements`. States are complete, partial or unavailable. Unavailable sources must have no records; complete empty sources remain distinct. Aliases use the shared ASCII identifier syntax with 1–48 characters; timestamps use shared bounded epoch seconds.

At most **24 permission statements from 20 distinct policy aliases** and **12 trust statements** are accepted. The former 64/32 candidate limit did not fit the publication contract. Larger inputs are rejected explicitly; records are never silently deleted. The selected policy set and its completeness are operator assertions, not independently verified account coverage.

Permission rows retain policy and statement aliases, inline/managed kind, Allow/Deny/unknown effect, action scope (all/service_wildcard/specific/unknown), resource scope (all/specific/unknown), and condition state (none/present/unknown). A policy alias must have one kind. Policy/statement pairs are unique. Trust rows retain unique statement aliases, effect, principal class, condition state and AssumeRole/other/unknown action class. No raw policies, principals, ARNs, account IDs or credentials are accepted.

Findings retain all scope metadata, both source states and every supplied row, ordered by explicit ASCII alias order. A strict canonical validator rejects inconsistent ordering, classifications, accounting and derived percentages. Original observations survive scored and complete `hugr/unscored/1` results.

## Classification and score

Any unknown field makes that row unverified, including a known Deny with other unknown attributes. Known Deny rows remain independent observations and never cancel Allows. Fully known Allow rows distinguish all-action/all-resource, broad action, service wildcard and wildcard resource patterns, each retaining condition presence. The class labels containing `unrestricted` mean only **no supplied condition**; they do not establish effective unrestricted access. Known specific action/resource rows are classified separately.

A known wildcard principal with AssumeRole is classified separately for absent/present conditions; a Deny is not wildcard Allow trust. Other known principal/action combinations remain scoped observations. Unknown trust metadata remains unverified. Trust observations do not enter the permission ratio.

`broadAllowSharePercent` is broad fully observed Allow rows divided by all fully observed Allow rows, rounded to two decimals. It can describe the known subset inside an unscored result. An aggregate decision is emitted only when the permission source is complete, every supplied permission row is fully observed, and at least one Allow row is comparable. Otherwise `scoreStatus` records policy_selection_incomplete, unknown_permission_facts or no_allow_observations. Zero is emitted only for a comparable non-broad Allow selection; a Deny-only selection is unscored.

`permissionObservationCoverage` is fully observed permission rows / supplied permission rows, or null for an empty selection. Decision confidence is 1 only under the strict permission scoring prerequisites; it is not a measure of permission correctness or independent trust completeness. Incomplete/unknown trust remains reported as degraded with zero penalty to this separate permission-coverage metric. `dataQuality` is complete only with both complete sources and no unverified rows, unavailable only when both sources are unavailable, otherwise partial.

Affected references use `policy/policyAlias/statementAlias` and `trust/statementAlias`. They are evidence references, not reachable resources or an impact estimate.

## Exclusions and validation

No AWS calls, credential loading, policy retrieval, effective permission evaluation, Deny cancellation, condition evaluation, SCP/RCP/boundary/session/resource-policy handling, NotAction/NotResource expansion, reachable-resource inference, exploitation, remediation or configuration change occurs.

Provider tests cover all classification branches, complete/partial/unavailable/empty observations, contradictory metadata, exact canonical findings, deterministic ordering and sparse/dense/unscored boundary fixtures. Actual MCP stdio tests compare complete literal findings, both text modes, scored arithmetic, complete unscored evidence, invalid arguments and production quarantine. Registration requires the full candidate gate, independent review and a separate final production-install gate. Byte receipts are specified-fixture measurements, not exhaustive maxima, token savings or instrumented network traces.
