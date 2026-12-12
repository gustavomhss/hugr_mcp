# WAF custom-rule state snapshot

This additive offline adapter implements the approved batch46 v1 contract at base `e69c8946ef7f0b7e2bc69723da71470ffd1435c2`. Contract SHA-256: `c349f5f4bcc8afaf421abc04f1d72a02d53b2683f925e2058fa1ba6825c3fc72`.

The six existing legacy workflow files in this directory remain byte-for-byte unchanged. They are historical provenance, not a runtime dependency of this adapter. `snapshot.ts` imports only Zod and the shared snapshot protocol. It does not call a provider, read credentials, execute the legacy handler or write configuration. Runtime/catalog registration is handled separately from this package change.

The public input and findings schemas are strict and bounded. The analyzer returns either a complete findings-bearing `not_scored` result or a `validated_candidate` envelope; the shared qualification gate remains responsible for canonical publication validation. The caller provides already-normalized, non-sensitive observations. Nothing here attests to their provenance, authorization or completeness beyond the supplied selection.

## Purpose and boundaries

Existing catalog ID: `cloudflare/waf_incident_triage`.

Operator question: **Which supplied zone custom-rule configuration rows explicitly report enabled or disabled after resolving their ruleset references and checking zone, kind and phase, and which observations remain unresolved?** The report also retains independent IP Access configuration and all supplied ruleset metadata.

This is distinct from `cf_waf_group_configuration_snapshot`: it has no managed package, group mode, override, sensitivity or package-action analysis. It resolves current Rulesets API rule-to-ruleset relationships and reads the explicit `enabled` field. A known disabled label is configuration evidence, never a claim about traffic or effective protection. No expression evaluation, action precedence, attack inference, live API operation, probing, credentials, remediation or persistence.

The preserved legacy workflow fetched zone data, legacy firewall rules, IP Access entries and ruleset metadata, then inferred active protection from incomplete inventories. Cloudflare's official migration document says Firewall Rules/Filters APIs have been unsupported since 2025-06-15. Their original files remain unchanged. This new offline contract accepts caller-normalized observations based on current ruleset/rule records; it does not claim to collect those records.

Public MCP name / `TOOL`: `cf_waf_custom_rule_state_snapshot`.
Package export: `@hugr/cloudflare/waf-custom-rule-state-snapshot` → `./src/tools/tl_waf_incident_triage/snapshot.ts`.
Exports: `WafCustomRuleStateInput`, `WafCustomRuleStateFindings`, `assessWafCustomRuleState`, `TOOL`.

## Scalar vocabulary

- `Alias`: shared `observationId`, 1–48 ASCII `[a-zA-Z0-9_-]`; caller supplies consistent non-sensitive aliases. Syntax does not prove anonymization, ownership or authorization.
- `Time`: shared `epochSeconds`, integer 1–4,102,444,800. `Time?` and `Alias?` mean required fields accepting null, not optional fields.
- `State`: `complete | partial | unavailable`. Completeness is the caller's selected collection, not global inventory or independently verified pagination.
- `Identity`: `matched | mismatch | unknown`. A null actual identity is unknown; nonnull exact equality is matched, otherwise mismatch.
- `Kind`: `zone | custom | root | managed | other | unknown`.
- `Phase`: `custom_firewall | managed_firewall | other | unknown`. `custom_firewall` is the caller's normalized exact `http_request_firewall_custom` phase.
- `Action`: `block | challenge | js_challenge | managed_challenge | log | skip | execute | other | unknown`. Labels remain context; the analyzer does not execute or simulate any action.
- `Mode`: `block | challenge | js_challenge | whitelist | other | unknown`.
- `Target`: `ip | ip_range | asn | country | other | unknown`. Only a non-sensitive target alias is accepted, never an address, expression or URL field.
- `ScopeKind`: `zone | account | other | unknown`.
- `Offset`: signed integer −4,102,444,799…4,102,444,799 or null, calculated as supplied time minus `capturedAt`.

Every object is strict. No unknown keys, coercion, defaults, truncation or implicit omission.

## Exact input

```ts
{
  scopeAlias: Alias,
  accountAlias: Alias,
  zoneAlias: Alias,
  capturedAt: Time,
  basis: "supplied_waf_custom_rule_states",
  rulesets: {
    state: State, zoneAlias: Alias?, observedAt: Time?,
    records: Array<{ // maximum 6; unique alias
      alias: Alias, zoneAlias: Alias?, kind: Kind, phase: Phase,
      versionAlias: Alias?, updatedAt: Time?
    }>
  },
  rules: {
    state: State, zoneAlias: Alias?, observedAt: Time?,
    records: Array<{ // maximum 8; unique observation alias
      alias: Alias, zoneAlias: Alias?, rulesetAlias: Alias?,
      enabled: boolean | null, action: Action,
      position: integer 1..1000000 | null, updatedAt: Time?
    }>
  },
  ipAccess: {
    state: State, zoneAlias: Alias?, observedAt: Time?,
    records: Array<{ // maximum 4; unique alias
      alias: Alias, scopeKind: ScopeKind, scopeAlias: Alias?,
      mode: Mode, targetKind: Target, targetAlias: Alias?
    }>
  }
}
```

An unavailable collection has `zoneAlias:null`, `observedAt:null`, and no records. Complete and partial collections may retain unknown or mismatched identities and fields; they are valid observations, not silently repaired. Aliases are unique within each collection namespace; equality across namespaces is allowed. No assumption links the supplied focal account and zone beyond the caller's declaration.

## Canonical findings and exact derivation

Preserve all context and every accepted raw source/record field. Sort each collection by raw `alias` using shared ASCII `compare`. All indexes refer to these canonical arrays, are zero-based, unique and ascending.

The findings shape is the input shape with the following additions, plus the final summary/ratios/quality. No raw field is dropped.

Each collection adds `zoneIdentity: Identity` relative to focal `zoneAlias` and `observedOffsetSeconds: Offset`.

Each ruleset adds:

```ts
zoneIdentity: Identity; // row zone versus focal zone, independently of collection
updatedOffsetSeconds: Offset;
referencingRuleIndexes: number[]; // every rule with exact nonnull rulesetAlias === this alias
```

Each rule adds:

```ts
zoneIdentity: Identity;
updatedOffsetSeconds: Offset;
rulesetIndex: integer 0..5 | null;
rulesetReference: "supplied" | "not_supplied" | "unknown";
comparison: "enabled" | "disabled" | "unknown";
comparisonReason: Reason;
```

Lookup uses exact nonnull `rulesetAlias` in the canonical ruleset array, regardless of source/row scope, kind, phase or enabled value. Thus raw reciprocal references remain recoverable even when primary comparison is blocked. A null reference gives unknown; a known reference without a supplied row gives not_supplied. Neither state establishes provider absence, even when the ruleset collection is marked complete.

Determine `comparisonReason` by the first satisfied clause in this exact order:

1. `rulesets_unavailable`: rulesets.state is unavailable.
2. `rule_collection_zone_mismatch`: rules.zoneIdentity is mismatch.
3. `ruleset_collection_zone_mismatch`: rulesets.zoneIdentity is mismatch.
4. `rule_zone_mismatch`: this rule.zoneIdentity is mismatch.
5. `referenced_ruleset_zone_mismatch`: a supplied referenced ruleset has zoneIdentity mismatch.
6. `rule_collection_zone_unknown`: rules.zoneIdentity is unknown.
7. `ruleset_collection_zone_unknown`: rulesets.zoneIdentity is unknown.
8. `rule_zone_unknown`: this rule.zoneIdentity is unknown.
9. `ruleset_reference_unknown`: rulesetAlias is null.
10. `ruleset_not_supplied`: nonnull reference has no supplied ruleset.
11. `referenced_ruleset_zone_unknown`: referenced ruleset.zoneIdentity is unknown.
12. `ruleset_kind_other`: referenced kind is root, managed or other.
13. `ruleset_kind_unknown`: referenced kind is unknown.
14. `ruleset_phase_other`: referenced phase is managed_firewall or other.
15. `ruleset_phase_unknown`: referenced phase is unknown.
16. `enabled_unknown`: enabled is null.
17. `comparable`: otherwise.

Only comparable rows use the enabled field: true → enabled; false → disabled. Every other reason → unknown. Partial sources can support a supplied positive comparison, while the report remains partial. Position, action and modification time never change a row's primary classification.

Each IP Access row adds `focalScope: "zone" | "account" | "other" | "unknown"`:

- scopeKind zone/account and scopeAlias null → unknown.
- scopeKind zone with exact focal zone alias → zone; a different known alias → other.
- scopeKind account with exact focal account alias → account; a different known alias → other.
- scopeKind other → other regardless of alias; scopeKind unknown → unknown regardless of alias.

This raw contextual classification is independent of IP Access collection identity and does not claim inheritance or application to any request.

Exact summary keys (all are nonnegative integer counts):

```ts
{
  rules, rulesets, ipAccessRules,
  rawEnabledRules, rawDisabledRules, rawUnknownEnabledRules,
  comparableRules, enabledRules, disabledRules, unresolvedRules,
  suppliedRulesetReferences, missingRulesetReferences, unknownRulesetReferences,
  referencedRulesets, unusedRulesets,
  zoneKindRulesets, customKindRulesets, otherKindRulesets, unknownKindRulesets,
  customPhaseRulesets, managedPhaseRulesets, otherPhaseRulesets, unknownPhaseRulesets,
  zoneIpAccessRules, accountIpAccessRules, otherIpAccessRules, unknownIpAccessRules,
  blockIpAccessRules, challengeIpAccessRules, whitelistIpAccessRules,
  otherModeIpAccessRules, unknownModeIpAccessRules
}
```

`raw*EnabledRules` count raw true/false/null. `enabledRules` and `disabledRules` count primary comparison labels; comparableRules is their sum and unresolvedRules is rules−comparableRules. Reference counts count the three raw reference labels. referencedRulesets means nonempty referencingRuleIndexes; unusedRulesets is its complement. otherKindRulesets combines root/managed/other. Ruleset phase counters count each phase label. IP scope counters count focalScope labels. challengeIpAccessRules combines challenge and js_challenge; remaining mode counters map exactly to block, whitelist, other and unknown. No IP Access count enters the primary score.

Final fields:

```ts
disabledRuleSharePercent: number 0..100 | null;
ruleComparisonCoverage: number 0..1 | null;
dataQuality: State;
```

Share is shared `pct(disabledRules, comparableRules)` if comparableRules>0, else null. Coverage is comparableRules/rules when rules>0, else null. Zero disabled among comparable rows is a scored zero. A zero comparison denominator returns `not_scored` with the complete findings and `reason:"insufficient_evidence"`.

## Exact quality rules

`dataQuality` is unavailable iff all three collections are unavailable; otherwise it is partial iff any gap below holds; otherwise complete.

- Collection gap: state is not complete, collection zoneIdentity is not matched, or observedAt is null.
- Ruleset-row gap: row zoneIdentity is not matched, kind or phase is unknown, versionAlias is null, or updatedAt is null. Known other/root/managed kind and known noncustom phase are retained context; they become primary gaps only for a referencing rule.
- Rule-row gap: comparison is unknown, action is unknown, position is null or updatedAt is null.
- IP-row gap: focalScope is unknown, mode or targetKind is unknown, or targetAlias is null. Known other scope/mode/target labels remain explicit context; no efficacy claim is made.

Known future timestamps and their signed offsets are retained and do not alone create a gap. IP Access context gaps and unused ruleset metadata can degrade quality without changing numerical comparison coverage.

## Validation, report and tests

`WafCustomRuleStateFindings` is strict and reconstructs the exact accepted input, re-runs the derivation and demands equality for every raw field, ordering, reciprocal reference, label, reason, offset, summary value, ratio and quality. Unknown or invented derived fields, removed raw evidence, tampered counts/indexes/score and unsupported field coercion fail validation. Input object-key order can vary; record order is canonicalized by alias.

Scored envelope uses shared `snapshotReport` and `hugr/1`. Score semantics: disabled / comparable supplied custom-rule configuration rows (%), never a security, protection, enforcement or incident score. Confidence is ruleComparisonCoverage. `affected_resources` contains canonical aliases whose comparison is disabled; their operational effect is unknown. No onset/history/cost claims. Complete and partial verdicts are `observed_waf_custom_rule_states` and `partial_waf_custom_rule_states`. Join sources name supplied rulesets, rules and IP Access; records report accepted counts. Any next action is informational review only with empty command/api_call and mutating:false.

Use the unchanged 20,000-byte canonical publication bound. Provider suite must record dense, degraded-dense, sparse, mixed and unscored serialized sizes with all maximum arrays, 48-character aliases and worst-case reason labels. Any required change to these frozen input limits needs prospective contract review; never truncate accepted records or raise the cap silently. Source review establishes providerCalls:0; do not claim network tracing or superiority.

The accompanying tests cover: all enabled/disabled/unknown combinations; partial positive evidence; every reason/precedence branch; kind and phase independence; row versus collection scopes; raw references despite blocking; missing references not absence; sorted reciprocal indexes and unused metadata; account/zone/other/unknown IP scope; true false null and zero-ish counts; source unavailability shape; duplicate/oversized/unsafe inputs; strict full findings recomputation; every byte boundary; full unscored evidence; deterministic clock; frozen legacy blobs unchanged. Run full Cloudflare typecheck and suite once on the finished implementation with verbose markers; fix any real failures without weakening assertions.

## Verified official sources (read 2026-12-12)

- https://developers.cloudflare.com/waf/reference/legacy/firewall-rules-upgrade/ — legacy API deprecation and migration to current custom rules. This contract does not implement any migration or configuration mutation.
- https://developers.cloudflare.com/api/rulesets/methods/get/ — ruleset identity/kind/phase and contained rule enabled/action/last_updated fields.
- https://developers.cloudflare.com/api/rulesets/entrypoint/methods/get/ — scoped entry point ruleset observations.
- https://developers.cloudflare.com/ruleset-engine/custom-rulesets/deploy-custom-ruleset/ — custom ruleset scope/phase relationship; the analyzer deliberately does not infer deployment from mere inventory.

The input is an intentionally normalized observation contract, not an API-response parser or a claim that every Cloudflare field is represented.

## Verification receipt

The first provider typecheck (`corepack pnpm --filter @hugr/cloudflare typecheck`) and first complete verbose suite (`corepack pnpm --filter @hugr/cloudflare test --reporter=verbose`) both exited 0. The suite passed **514 tests in 32 files**, including the preserved 411-test/30-file baseline and 103 new tests in the two snapshot files. No repeat execution was needed to obtain markers.

This adapter contributes **41 tests**. The original verbose log contains one `HUGR_WAF_CUSTOM_RULE_STATE_BOUND` receipt with the full maximum dimensions and `aliasLength: 48`. Complete envelope sizes are measured with the unchanged canonical 20,000-byte limit; unscored sizes include the complete `hugr/unscored/1` outer response.

| Case | Serialized bytes |
| --- | ---: |
| Dense input | 5,428 |
| Dense scored | 12,755 |
| Degraded dense scored | 13,096 |
| Sparse unscored | 8,604 |
| Mixed scored | 12,900 |
| Fully unscored | 8,672 |

`providerCalls: 0` is established by source review only (`providerCallBasis: "source_review_only"`), not network tracing. All six legacy files in this directory match their frozen pre-implementation bytes and Git blobs. The handoff records both contract hashes, all changed blobs, both original logs and the unchanged legacy identities.
