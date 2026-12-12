# Firewall exception literal references — bounded offline qualification

This contract qualifies a new offline configuration-reference snapshot. The preserved live handler remains unqualified. Production registration and installation require separate reviewed gates.

## Operator question and scope

For one focal team/project, which supplied firewall exception rows have an exact, caller-normalized address reference in a supplied explicitly active blocking rule? Which references, inactive rules, unknown observations and incomplete selections require inspection?

This is a bounded configuration-reference review. It never evaluates conditions or proves that traffic matches a rule, that an exception overrides a rule, that a rule is enforced, that an exception is stale/orphaned/safe to remove, or that a vulnerability exists. Operators, negation, names, actions and timestamps remain evidence. No network/provider/file/credential access, probing, execution or remediation.

The legacy handler, tests, schema, types, metadata and index remain byte-identical and unqualified. Their literal equality join currently asserts OVERRIDES_BLOCK/risk while ignoring operator and negation; the new qualification explicitly narrows those unsupported conclusions to literal references.

## Public API

- Catalog ID: `vercel/firewall_bypass_audit`.
- MCP tool: `vercel_firewall_exception_reference_snapshot`.
- Package export: `@hugr/vercel/firewall-exception-reference-snapshot`.
- Source: `packages/vercel/src/tools/tl_firewall_bypass_audit/snapshot.ts`.
- Symbols: `TOOL`, `FirewallExceptionReferenceInput`, `FirewallExceptionReferenceFindings`, `assessFirewallExceptionReference`.
- Basis: `supplied_literal_address_references`.
- Qualification: `offline_snapshot`, successful envelope `hugr/1`, complete unscored findings supported through the existing adapter.

## Strict normalized input

All objects strict; all fields required. Aliases are the existing 1–48 ASCII letters/digits/underscore/hyphen primitive. Nullable aliases, booleans and timestamps mean unknown. Known timestamps use the existing epoch-second range 1..4102444800. Source state is complete/partial/unavailable.

Top level: `scopeAlias`, `teamAlias`, `projectAlias`, `capturedAt`, exact `basis`, `bypasses`, `rules`.

Both collection objects: `state`, nullable `teamAlias`, nullable `projectAlias`, `records` (max 8). Unavailable collections require empty records and both identities null. Row aliases unique within each collection, independent namespaces across collections.

Bypass row: `alias`, nullable `targetAlias`, `action`, nullable `noteAlias`, nullable `createdAt`.

Rule row: `alias`, nullable `nameAlias`, nullable `active`, `action`, nullable `updatedAt`, `conditions`.

Action on either row is allow/block/deny/drop/challenge/log/other/unknown. Other is a known normalized category; unknown remains unknown. A bypass action is context only and does not gate the reference question.

Conditions object: `state`, `records` (max 4). Unavailable requires empty records. Each condition: `alias`, `kind` (address/other/unknown), nullable `targetAlias`, `operator` (eq/neq/in/not_in/other/unknown), nullable `negated`. Condition aliases unique within each rule; independent namespaces across rules. No actual IP/CIDR/pattern/credential/free-text payload is accepted.

Completeness describes the caller's supplied selection only. Alias equality assumes consistent caller normalization and does not prove it.

## Canonical raw and derived findings

Preserve every input field. Sort bypasses and rules by ASCII alias; sort each condition set by ASCII alias. No row deduplication, mutation or trimming. Findings keep the same top-level context and sources.

Each collection adds `scopeIdentity`: mismatch if any known team/project differs (even with the other unknown), matched if both known and equal, otherwise unknown.

Each bypass adds `createdOffsetSeconds` = createdAt - capturedAt or null, `referencingRuleIndexes`, `unknownRuleIndexes`, `reference` (referenced/not_referenced/unknown), and `reason` below.

Each rule adds `updatedOffsetSeconds`, `activity` (active_blocking/not_active_blocking/unknown), `referencingBypassIndexes`, `unknownBypassIndexes`. Each condition adds `equalBypassIndexes` and `unknownBypassIndexes` for its independent raw literal-address relation. Canonical zero-based indexes refer to sorted arrays; arrays of indexes are ascending and duplicate-free.

All known-negative rule/bypass pairs are the complement of positive and unknown index sets in the complete bounded 8x8 supplied domain. Likewise, all negative condition/bypass relations are the complement in each supplied condition-by-bypass domain. The stored raw fields explain these known negatives. Per-condition raw relations remain visible even if its parent rule is inactive or a collection scope is wrong; those raw equalities do not establish a scoped active-rule reference.

## Exact predicate semantics

Rule activity is false/not_active_blocking if active is false OR action is a known nonblocking category (allow/challenge/log/other), even if the other component is unknown. It is true/active_blocking if active is true AND action is block/deny/drop. Otherwise it is unknown.

For each bypass/condition, the raw literal-address relation is false when kind is other OR both target aliases are known and unequal; true when kind is address AND both aliases are known and equal; otherwise unknown. Operator and negated are deliberately excluded because this is a literal reference, not condition evaluation. Their values remain fully retained.

For each bypass/rule, literal presence is true if any condition relation is true; false if the condition set is complete and every supplied condition relation is false, including complete-empty; otherwise unknown. Thus a known positive survives partial conditions. Unknown/partial-empty/unavailable conditions never imply absence.

The independent rule-pair predicate is activity AND literal presence using three-valued conjunction: either known false is decisive, both true gives true, otherwise unknown. The scoped rule-pair result is this value only if both collection scope identities match and rules are not unavailable; otherwise every supplied pair is unknown. Scope disagreement never reassigns rows to the focal scope. Source unavailability with no rows still leaves the collection-level question unresolved.

For each bypass, final reference and reason follow this exact precedence:

1. rules.state unavailable => unknown / rule_source_unavailable.
2. bypasses.scopeIdentity mismatch => unknown / bypass_scope_mismatch.
3. rules.scopeIdentity mismatch => unknown / rule_scope_mismatch.
4. bypasses.scopeIdentity unknown => unknown / bypass_scope_unknown.
5. rules.scopeIdentity unknown => unknown / rule_scope_unknown.
6. Any scoped positive rule pair => referenced / known_reference.
7. Any scoped unknown rule pair => unknown / unresolved_rule_pairs.
8. rules.state partial => unknown / partial_rule_selection.
9. Otherwise => not_referenced / complete_no_reference.

Known positive references survive partial rule selection. Complete-empty rules with matched collection scope give a known no-reference for every supplied bypass, even when its target is unknown: no rule exists in that declared selection. A partial/unknown bypass selection affects overall contextual quality, not the classification of accepted rows whose scope is known.

Future timestamps remain signed independent context, not exclusion or staleness thresholds. Rule activity, raw literal equalities and all metadata remain visible when scope prevents any primary comparison.

## Counts, score and coverage

Summary fields: `bypasses`, `referencedBypasses`, `unreferencedBypasses`, `unresolvedBypasses`, `rules`, `activeBlockingRules`, `inactiveOrNonblockingRules`, `unknownRuleActivity`, `conditions`, `equalConditionPairs`, `unknownConditionPairs`.

The first three classification counts sum to bypasses; rule activity counts sum to rules. Condition pair counts refer to the complete supplied condition-by-bypass domain, independent of scoped primary decisions.

`referenceSharePercent` = referenced / (referenced + unreferenced) x100, rounded to two decimals; null if denominator zero. This descriptive share is the successful score, never a risk or effective-bypass estimate.

`comparisonCoverage` = (referenced + unreferenced) / bypasses, unrounded; null for empty bypass selection. This numerical coverage is confidence, not calibrated certainty. A nonempty fully unresolved selection has coverage 0 and share null. Known no-reference rows can yield a real zero score.

## Context quality and unscored output

dataQuality unavailable only when both collections are unavailable. Complete requires both collections complete and scope matched, no unresolved bypasses, all bypass target/note/action/createdAt metadata known with no future date, all rule name/activity/action/updatedAt metadata known with no future date, each condition set complete, and all condition kind/target/operator/negated metadata known. Known other counts as known. Every remaining case partial. Primary coverage may be full while contextual quality is partial.

No denominator => `kind:not_scored`, `reason:insufficient_evidence`, full findings. Nothing is converted to an invented zero score or successful envelope. The strict findings validator reconstructs accepted input and recomputes all ordering, raw and scoped relations, reciprocal indexes, offsets, precedence, counts, share, coverage and quality.

Successful report uses shared snapshotReport, captured scope, explicit semantic text, no attack/onset/financial/causal claims, empty affected resources and no mutating action. All provider-call absence statements are source review only, not tracing claims.

## Validation plan and boundaries

The provider suite uses complete hand-computed local examples and covers full references, raw false/unknown distinctions, activity false precedence, negated/neq references without evaluation, complete versus partial absence, wrong/unknown collection identities, known positive under partial sources, all retained metadata, reciprocal indexes and recoverable negative complements, canonical order, immutability, strict input failures, forged findings, full unscored evidence and known-empty denominators.

Maximum bounds: 8 bypasses, 8 rules, 4 conditions/rule, at most 64 primary pairs and 256 raw condition pairs. Boundary measurements use maximum cardinality, 48-character aliases, dense/degraded-dense/sparse/mixed scored objects and complete hugr/unscored/1 outer object under the unchanged 20,000 UTF-8-byte canonical cap. No accepted evidence is removed. An oversize canonical object fails explicitly; no silent truncation or cap change is allowed.

The manual scored case retains four exceptions and three rules, including an inactive rule with unavailable conditions, a known literal reference with a negated not-equal operator, an unknown-activity rule, an unknown exception target and signed timestamps. One referenced and one unreferenced row are determinate; two remain unresolved. Its descriptive share is 50 with coverage 1/2. The manual unscored case changes both collection identities, keeping every raw condition equality and rule activity while all four scoped classifications become unknown.

Only snapshot.ts, snapshot.test.ts, MIGRATION.md and the explicit package export change in this provider handoff. No dependency, lockfile, workflow or legacy source changes. The test suite emits HUGR_FIREWALL_EXCEPTION_REFERENCE_BOUND from its maximum-bound case during the full provider run. The unchanged 20,000-byte limit applies to the canonical scored envelope or complete hugr/unscored/1 outer object, not the duplicated MCP transport response. Measurements are not exhaustive mathematical maxima, token savings, latency or model-utility benchmarks.

The implementation imports only Zod and shared snapshot primitives. Provider-call absence is source-review evidence, not network tracing. It loads no credentials, reads no files and performs no provider request, probe, policy change or remediation. Live authorization, pagination, retries, rate limiting and provider cancellation remain outside qualification. Existing shared-runtime admission and cancellation behavior is unchanged.

Candidate official-client compatibility, independent review, complete Foundation CI and separate explicit registration/production-only installation gates remain prerequisites for promotion. MIT, free, standalone and self-hosted operation is preserved.

## Recorded provider validation

The first actual pinned `corepack pnpm` typecheck passed. The first full Vercel suite, with verbose reporting, passed **607 tests in 37 files**, including **37 new snapshot tests**. No failing assertion, implementation correction or test rerun occurred. The same full run emitted the exact boundary marker below. The report clock was fixed at 2026-01-01T00:00:00Z.

| Measured object | UTF-8 bytes |
| --- | ---: |
| Dense normalized input | 9,847 |
| Dense scored envelope | 18,778 |
| Degraded-dense scored envelope | 19,154 |
| Sparse scored envelope | 16,400 |
| Mixed scored envelope | 19,190 |
| Complete unscored outer record | 14,727 |

All cases retain eight exception rows, eight rules and four conditions per rule, with the 64-rule-pair and 256-condition-pair domains available. Maximum alias length is 48. The marker reports providerCalls 0 with providerCallBasis source_review_only. These are provider-local receipts; they do not claim later MCP, full CI or installation outcomes.
