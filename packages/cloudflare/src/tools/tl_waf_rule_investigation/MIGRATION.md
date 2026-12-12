# WAF group configuration — bounded offline qualification

Base: `97b8c3c60ff82a119a3c04beba117193e647bbc0`. Existing ID: `cloudflare/waf_rule_investigation`. This is a bounded offline replacement surface; all six legacy files stay unchanged.

## Preserved legacy behavior

The imported handler fetches package, rule-group, ruleset and override observations. When no package is requested, it chooses the first returned package, labels off/default_off groups disabled, filters rulesets by kind or phase and trims rendered tables to a row budget. Optional lookup failures can appear as empty collections. These behaviors do not validate that returned groups belong to the focal zone/package, establish effective WAF enforcement or prove a false positive. All six original files remain byte-identical and unqualified. The new snapshot has a distinct MCP name and explicit export; it does not register or call the legacy handler.

The new analyzer uses only Zod and existing shared offline snapshot primitives. It supplies no collector, dependencies, credential loading, account discovery, network operation, history store or provider adapter.

## Question and scope

For one explicitly selected zone and WAF package, which supplied rule groups report `on`, `off` or `default_off`, after checking the package lookup, collection scope and each group's package reference? Preserve the independent package configuration, ruleset metadata, and override summary observations needed to review those reported modes.

No provider calls, credentials, network access, pattern/expression evaluation, request replay, configuration changes, false-positive judgment, attack diagnosis, effectiveness, active enforcement, reachability or exposure inference. Alias-only observations; counts of patterns or overridden rules do not contain the patterns/rules themselves. Counts describe supplied observations and are not independently verified.

## Public exports

- Package export: `@hugr/cloudflare/waf-group-configuration-snapshot` -> `./src/tools/tl_waf_rule_investigation/snapshot.ts`.
- `TOOL = "cf_waf_group_configuration_snapshot"`.
- `WafGroupConfigurationInput`.
- `WafGroupConfigurationFindings`.
- `assessWafGroupConfiguration(raw: unknown, now?: () => Date)` -> `SnapshotReport<Findings>`.

## Common scalar contracts

- `alias`: shared `observationId`, ASCII letters/digits/underscore/hyphen, length 1..48. Nullable aliases use explicit `null` for unknown.
- `time`: shared epoch seconds, integer 1..4_102_444_800. Nullable time uses explicit `null`.
- Source state: `complete | partial | unavailable`.
- Reported count: integer 0..2_147_483_647 or explicit `null`; zero is known zero.
- Group mode: `on | off | default_off | other | unknown`.
- Package action mode: `block | challenge | simulate | other | unknown`.
- Package detection mode: `traditional | anomaly | other | unknown`.
- Sensitivity: `low | medium | high | other | unknown`.
- Ruleset kind: `managed | custom | other | unknown`.
- Ruleset phase: `managed_firewall | custom_firewall | other | unknown` (normalized supplied labels, not execution evidence).

All objects are strict. All fields below are required. No defaults or ignored extra fields. Row aliases are unique within their source namespace. Cross-family aliases may coincide. Arrays are bounded to 8 records each; an explicit empty complete source differs from unavailable.

## Exact input shape

```ts
{
  scopeAlias: alias,
  zoneAlias: alias,
  packageAlias: alias,
  capturedAt: time,
  basis: "supplied_waf_group_configuration",
  packageLookup: {
    state: SourceState,
    outcome: "found" | "confirmed_absent" | "unknown",
    returnedZoneAlias: alias | null,
    returnedPackageAlias: alias | null,
    actionMode: PackageActionMode,
    detectionMode: PackageDetectionMode,
    sensitivity: Sensitivity,
    modifiedAt: time | null
  },
  groups: {
    state: SourceState,
    zoneAlias: alias | null,
    packageAlias: alias | null,
    records: Array<{
      alias: alias,
      packageAlias: alias | null,
      mode: GroupMode,
      reportedRuleCount: Count | null,
      modifiedAt: time | null
    }> // 0..8
  },
  rulesets: {
    state: SourceState,
    zoneAlias: alias | null,
    records: Array<{
      alias: alias,
      kind: RulesetKind,
      phase: RulesetPhase,
      versionAlias: alias | null,
      updatedAt: time | null
    }> // 0..8
  },
  overrides: {
    state: SourceState,
    zoneAlias: alias | null,
    records: Array<{
      alias: alias,
      paused: boolean | null,
      urlPatternCount: Count | null,
      overriddenRuleCount: Count | null,
      rewrittenActionCount: Count | null
    }> // 0..8
  }
}
```

Input consistency constraints:

1. Unavailable `packageLookup` must have outcome `unknown`.
2. A non-found lookup must have both returned identities null, all three configuration labels `unknown`, and modifiedAt null. Found lookups may have unknown identities or metadata, preserving missing returned fields. An explicitly absent lookup may have complete or partial source state; partial always remains a source gap.
3. An unavailable collection must be empty and have all its wrapper identities null. A complete or partial collection may have null identities; these become visible gaps.
4. Each collection has unique row aliases. No automatic package choice from array order and no acceptance of arbitrary expressions, URLs, credentials or remediation instructions.

## Exact findings shape

Findings retain the five context keys and all four input source objects. Arrays are sorted lexicographically by `alias` with shared `compare`. No row or accepted field is dropped. The following fields are added:

### `packageLookup`

After the raw fields, append:

```ts
zoneIdentity: "matched" | "mismatch" | "confirmed_absent" | "unknown",
packageIdentity: "matched" | "mismatch" | "confirmed_absent" | "unknown",
modifiedOffsetSeconds: number | null
```

Identity derivation independently for zone and package: confirmed_absent outcome -> `confirmed_absent`; unknown outcome -> `unknown`; found plus null returned identity -> `unknown`; found plus exact focal alias -> `matched`; otherwise `mismatch`.

Every timestamp offset is **observed timestamp minus capturedAt**, in seconds. Positive means the supplied timestamp is later than capture; negative means earlier. Never clamp or discard future offsets. Null time -> null offset.

### `groups`

Retain `state`, `zoneAlias`, `packageAlias`, sorted `records`; append wrapper `zoneIdentity` and `packageIdentity`, each `matched | mismatch | unknown`. Null is unknown, exact focal alias matched, other known alias mismatch.

Each row retains its five raw fields and appends:

```ts
packageMembership: "focal_package" | "other_package" | "unknown",
modifiedOffsetSeconds: number | null,
comparison: "reported_on" | "reported_off" | "reported_default_off" | "unknown",
comparisonReason: GroupReason
```

Membership is independent: null package alias -> unknown; exact selected package -> focal_package; otherwise other_package. The mode comparison uses the first matching reason in this exact order:

1. `package_unavailable`: packageLookup.state is unavailable.
2. `package_absent`: packageLookup.outcome is confirmed_absent.
3. `package_lookup_unknown`: packageLookup.outcome is unknown.
4. `package_zone_mismatch`: lookup zoneIdentity mismatch.
5. `package_identity_mismatch`: lookup packageIdentity mismatch.
6. `package_zone_unknown`: lookup zoneIdentity unknown.
7. `package_identity_unknown`: lookup packageIdentity unknown.
8. `group_collection_zone_mismatch`: groups.zoneIdentity mismatch.
9. `group_collection_package_mismatch`: groups.packageIdentity mismatch.
10. `group_collection_zone_unknown`: groups.zoneIdentity unknown.
11. `group_collection_package_unknown`: groups.packageIdentity unknown.
12. `group_package_mismatch`: row packageMembership other_package.
13. `group_package_unknown`: row packageMembership unknown.
14. `group_mode_unknown`: row mode unknown.
15. `group_mode_other`: row mode other.
16. `comparable`: all identities match and row mode is on/off/default_off.

Only `comparable` produces a reported_on/reported_off/reported_default_off comparison matching the raw mode. Every other reason produces comparison unknown. Raw modes, membership and offsets remain independent even when an earlier gate prevents comparison. Partial but supplied identity-matched evidence may be compared; incomplete state affects dataQuality, never invents missing rows.

### `rulesets`

Retain state, zoneAlias and all sorted raw records. Append wrapper `zoneIdentity: matched | mismatch | unknown`. Each row appends `updatedOffsetSeconds`. No filtering by kind or phase; managed/custom/other/unknown labels survive independently. These rows cannot change group comparison or supply active-enforcement evidence.

### `overrides`

Retain state, zoneAlias and all sorted raw records. Append wrapper `zoneIdentity: matched | mismatch | unknown`. Paused true, false and null remain distinct. No pattern interpretation, per-rule join, summed scope claim or automatic recommendation to add/remove an override.

### Top-level `summary`

All fields below are integer 0..8:

```ts
{
  groups,
  rawOnGroups,
  rawOffGroups,
  rawDefaultOffGroups,
  rawOtherModeGroups,
  rawUnknownModeGroups,
  focalPackageGroups,
  otherPackageGroups,
  unknownPackageGroups,
  comparableGroups,
  comparableOnGroups,
  comparableOffGroups,
  comparableDefaultOffGroups,
  unresolvedGroups,
  rulesets,
  managedKindRulesets,
  customKindRulesets,
  otherKindRulesets,
  unknownKindRulesets,
  managedPhaseRulesets,
  customPhaseRulesets,
  otherPhaseRulesets,
  unknownPhaseRulesets,
  overrides,
  pausedOverrides,
  unpausedOverrides,
  unknownPausedOverrides
}
```

Raw group counts use raw mode; membership counts use independent packageMembership. Comparable counts use the comparison field; comparableGroups is their sum, unresolvedGroups counts unknown comparisons. Ruleset counts classify raw supplied kind and phase regardless of scope identity. Override counts classify raw paused regardless of scope identity. These contextual totals never fill the group denominator. No count sums across overlapping packages/rulesets or pattern counts are inferred.

### Remaining top-level fields

```ts
disabledModeSharePercent: number | null,
groupComparisonCoverage: number | null,
dataQuality: "complete" | "partial" | "unavailable"
```

- disabledModeSharePercent = shared pct(comparableOffGroups + comparableDefaultOffGroups, comparableGroups), rounded to 2 decimals; null when comparableGroups=0. This is a share of supplied identity-checked reported modes, not disablement effectiveness or security risk.
- groupComparisonCoverage = comparableGroups / groups.records.length, unrounded; null for an empty supplied group selection. A nonempty unresolved selection has zero coverage.
- Package gap: source state not complete; outcome unknown; or found with either identity not matched, any config label unknown, or modifiedAt null. A complete explicit absence does not by itself degrade dataQuality (it still prevents a group comparison).
- Group gap: source state not complete; either wrapper identity not matched; or any row packageMembership not focal_package, mode other/unknown, reportedRuleCount null, or modifiedAt null.
- Ruleset gap: source state not complete; wrapper zoneIdentity not matched; or any row kind unknown, phase unknown, versionAlias null, or updatedAt null. Known other labels are retained context and not gaps.
- Override gap: source state not complete; wrapper zoneIdentity not matched; or any row paused/count field null.
- dataQuality unavailable iff all four source states are unavailable. Otherwise partial iff any of the four gap predicates is true, else complete. Numerical coverage is independent of contextual quality and can be 1 with partial dataQuality.

Strict findings validation reconstructs the exact raw input (removing only derived fields), reruns the input schema, derives the complete canonical findings, and rejects any difference, including changed counts, reasons, identity labels, order, offsets, mode comparison, ratios or quality. It does not remove observations to get under the byte limit.

## Report semantics

- Null disabledModeSharePercent -> `{kind:"not_scored",reason:"insufficient_evidence",findings}` with every accepted field retained for runtime `hugr/unscored/1` handling.
- Otherwise `hugr/1` via shared snapshotReport; verdict `partial_waf_group_configuration` if dataQuality not complete, else `observed_waf_group_configuration`.
- Score = disabledModeSharePercent. Confidence = groupComparisonCoverage (coverage, not probability).
- Decision counts = complete summary. Headline reports comparableOffGroups+comparableDefaultOffGroups out of comparableGroups.
- Sources: supplied_package_lookup, supplied_rule_groups, supplied_rulesets, supplied_waf_overrides, with source quality from the four gap predicates and actual supplied record counts (lookup 0 if unavailable else 1).
- Affected aliases = sorted comparable groups reporting off/default_off. It is an evidence selection, not confirmed affected traffic.
- Recommendations, if present, ask only to review source identities, reported modes and independent context. No mutation or enforcement instruction.
- Canonical envelope / complete unscored object must remain under unchanged 20,000 UTF-8-byte limit for max-alias dense, sparse, degraded and mixed cases. Duplicated MCP text+structured response may be larger and is measured separately.

## Verification scope

- Explicit focal identities, all three comparable modes, supported exact zero counts, field/row order determinism and timestamp offsets including future values.
- All precedence reasons independently; known mismatch before unknown within each independent identity layer; collection/row mismatches with raw context retained; complete absence/unknown/unavailable distinguished.
- Partial positive evidence still compares; unknown/other modes never become off; independent raw mode, membership, ruleset and override counts remain visible when unscored.
- Empty complete vs unavailable; all null shapes; bounded cardinality, aliases, integer/time constraints, duplicate aliases, inconsistent unavailable/nonfound observations, extra fields.
- Strict findings rejects tampered fields, omission/order changes, ratios/quality/summary/offsets and source identity contradictions.
- Full provider typecheck and regression suite, verbose boundary marker in first full run. Bound marker named `HUGR_WAF_GROUP_CONFIGURATION_BOUND` includes tool, groups=8, rulesets=8, overrides=8, aliasLength=48, inputBytes, denseBytes, degradedDenseBytes, sparseBytes, mixedBytes, unscoredBytes, providerCalls=0 and providerCallBasis="source_review_only".
- Root owns independent literal MCP cases authored before analyzer review, official-client transport, production registration and Linux CI gates. This contract author will not inspect root oracle values.

## First local execution receipts

Both commands used the repository-pinned `corepack pnpm` version **10.32.1**, with frozen dependency installation prepared by the integrating reviewer. Provider typecheck and the complete Cloudflare suite passed on their **first actual executions**, without focused extraction reruns or altered expectations: **373 tests / 29 files**, including **37 new cases** and all **336 existing regressions**. The full suite used verbose reporting from its first run and emitted the complete boundary marker there.

| Specified fixture | UTF-8 bytes |
| --- | ---: |
| Dense supplied input | 5,446 |
| Dense canonical scored envelope | 12,635 |
| Dense envelope with all sources partial | 13,005 |
| Sparse canonical scored envelope | 11,538 |
| Mixed canonical scored envelope | 12,803 |
| Complete unscored outer record | 7,927 |

Dense and degraded-dense share is 62.5 with coverage 1. Sparse retains one comparable off-mode group among eight, share 100 and coverage 1/8. Mixed retains four comparable groups (one on, two off, one default_off), share 75 and coverage 4/8. All bounds use eight group rows, eight rulesets, eight override summaries and 48-character aliases; reported counts reach 2,147,483,647. The unscored case retains the dense input when the group collection's package scope mismatches, including every independent ruleset and override observation.

The complete manual provider oracle covers three groups, two rulesets and two overrides; a second full unresolved oracle retains those observations under a mismatched package-lookup zone plus unknown returned package identity. Root owns separate literal MCP expectations and has not shared their values with this implementation author.

Typecheck log SHA-256: `60f965e738a002c5ce2f3e2fd10013ef23e9c9e350edb1e52bf0405bc8461453`. Full provider-suite log SHA-256: `dfec7ee0d6f348b260c9c7748badaaa400ea78da50cb6a2df1e882228c8ba4be`. Provider-call count zero is established by source review, not network tracing. These size fixtures are explicit measured cases, not token, latency, API-workflow or model-utility comparisons and not an exhaustive mathematical maximum proof.

Isolated MCP compatibility, full Linux CI, catalog promotion and standalone registration/install remain separate gates owned by the integrating reviewer. No passing provider suite alone certifies a registered or live tool. The production registry is unchanged by these four provider files. Live permissions, pagination, retry/rate limits and upstream cancellation are outside the offline contract; runtime admission and cooperative cancellation remain unchanged. Dependencies, lockfile, workflows and all six legacy files remain unchanged. MIT, free, standalone and self-hosted use remains the product boundary.
