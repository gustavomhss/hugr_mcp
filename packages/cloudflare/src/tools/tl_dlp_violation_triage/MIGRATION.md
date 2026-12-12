# DLP profile configuration — bounded offline qualification

The preserved live handler fetches logging configuration, a DLP profile, devices and gateway rules, but does not inspect a violation event or payload. It computes a false-positive score from entry type and validation-string presence, without considering entry enablement. It then combines that heuristic with device/rule counts to produce true/false-positive labels and escalation or archive recommendations. Failed device/rule lookups can become empty arrays; missing HTTP filter metadata can be treated as HTTP; gateway actions are treated as evidence of DLP enforcement without an explicit profile reference. Those behaviors do not establish detection accuracy, a leak, device attribution or effective enforcement. The six original files remain unchanged and unqualified.

## Operator question and public API

For one identity-checked focal profile, which enabled entries explicitly report configured validation, and which supplied gateway rules explicitly reference that profile with enabled and HTTP flags? What independent logging, entry-type, action and precedence context accompanies those observations?

- Existing catalog ID: `cloudflare/dlp_violation_triage`.
- MCP name: `cf_dlp_profile_configuration_snapshot`.
- Explicit export: `@hugr/cloudflare/dlp-profile-configuration-snapshot`.
- Symbols: `TOOL`, `DlpProfileConfigurationInput`, `DlpProfileConfigurationFindings`, `assessDlpProfileConfiguration`.
- Qualification scope: `offline_snapshot`; original `cf_dlp_violation_triage` remains unregistered.

The analyzer accepts supplied normalized observations and uses only Zod plus the shared offline snapshot primitives. It does not collect provider data, load credentials, inspect payloads, evaluate patterns or traffic expressions, discover devices, persist history, send probes, change rules or execute remediation. Device attribution and TP/FP determination are outside this contract.

## Strict input and bounded selections

Every field is required and every object rejects additional fields. Top-level context is `scopeAlias`, `profileAlias`, `capturedAt`, and basis `supplied_dlp_profile_configuration`. Aliases use 1–48 ASCII letters, digits, underscores or hyphens. Capture is an integer epoch second from 1 through 4,102,444,800. It is supplied context, not a freshness or causal check.

| Source | Fields and bound |
| --- | --- |
| `profile` | `state`, `outcome`, nullable `returnedAlias`, `type` |
| `entries` | `state`, nullable collection `profileAlias`, at most **8** records |
| Entry | `alias`, `type`, nullable boolean `enabled`, `validation` |
| `payloadLogging` | `state`, nullable booleans `enabled` and `publicKeyConfigured` |
| `gatewayRules` | `state`, at most **8** records |
| Gateway rule | `alias`, nullable booleans `enabled` and `httpFilter`, `profileReferences`, `action`, nullable `precedence` |
| Rule profile references | `state`, at most **4** unique `aliases` |

All source and reference-list states are `complete`, `partial` or `unavailable`. Completeness describes only the caller's chosen selection; it does not verify paging, permissions, account inventory or provenance. Entry and rule aliases are unique within their own collections; identical aliases across those collections are legal. Every accepted row and reference survives the report.

Profile outcome is found, confirmed_absent or unknown. Found requires a returned alias; nonfound requires a null returned alias and unknown type. An unavailable lookup must remain unknown. Profile and entry types are custom, predefined, other or unknown. The entry collection carries its own profile identity, independently of the lookup. An unavailable entry collection has a null profile alias and no records. An unavailable gateway collection is empty. Unavailable logging requires both flags null.

Entry validation is configured, none or unknown. Configured records presence of a supplied configuration label, without evaluating the validator or asserting quality. None is explicit absence; unknown is neither configured nor absent. Disabled entries remain visible with their validation/type metadata.

A rule's reference list supports multiple profiles. Unavailable requires an empty alias list. Complete empty means explicitly no references in that supplied list. Partial empty or partial without the focal alias leaves focal membership unresolved. A focal alias remains a positive witness under partial coverage. Arrays above four aliases are rejected even if marked partial; the analyzer does not truncate. A caller may deliberately supply a bounded incomplete selection and must declare it partial.

Rule actions are block, isolate, audit, allow, other or unknown. Precedence is null or an integer from 0 through 2,147,483,647. Actions and precedence do not determine the focal-reference association or the primary share. A supplied HTTP flag is not inferred by parsing expressions, and missing filter metadata must remain unknown. Logging enablement and public-key-configuration flags do not establish payload availability, key validity or effective logging. No raw key, regex, validation method, traffic expression, sensitive payload, email, device record or credential has an accepted dedicated field. Alias syntax cannot attest anonymization or authorized provenance.

## Identities and entry comparison

Findings retain the complete input. Entries and gateway rules sort by alias using ASCII order; each reference list independently sorts using the same order. Input objects are not mutated.

The profile adds identity matched, mismatch, confirmed_absent or unknown. The entry collection adds scopeIdentity matched, mismatch or unknown. Equality is exact and case-sensitive. Neither identity is inferred from row positions, entry names, rule actions or logging configuration.

Each entry adds comparison and comparisonReason with this exact precedence:

| Condition, first applicable | comparisonReason | comparison |
| --- | --- | --- |
| Profile source unavailable | profile_unavailable | unknown |
| Profile explicitly absent | profile_absent | unknown |
| Lookup outcome unknown | profile_lookup_unknown | unknown |
| Returned profile identity differs | profile_identity_mismatch | unknown |
| Collection profile identity differs | entry_scope_mismatch | unknown |
| Collection profile identity unknown | entry_scope_unknown | unknown |
| Entry explicitly disabled | entry_disabled | not_applicable |
| Enablement unknown | enabled_unknown | unknown |
| Validation unknown | validation_unknown | unknown |
| Enabled, identities matched, validation configured | comparable | configured |
| Enabled, identities matched, validation none | comparable | not_configured |

Partial source coverage and unknown type metadata do not erase independently known comparisons. An absent or mismatched profile does not delete the separate entry collection. Raw enablement and validation counts still include every supplied entry, even when no row is comparable.

## Gateway membership, witnesses and presence

Each rule adds profileMembership, association and associationReason. Membership is focal_profile when its supplied list contains the focal alias, including a partial list. Otherwise, a complete nonempty list is other_profiles and a complete empty list is reference_none. Partial without the focal alias and unavailable lists are unknown.

Association describes only the conjunction of an explicit focal reference, enabled true and HTTP true. It does not establish policy evaluation, traffic matching or enforcement.

| First applicable condition | associationReason | association |
| --- | --- | --- |
| Membership other_profiles | other_profile_references | does_not_match |
| Membership reference_none | no_profile_reference | does_not_match |
| Enabled false | rule_disabled | does_not_match |
| HTTP false | http_filter_absent | does_not_match |
| Focal reference, enabled true, HTTP true | focal_enabled_http | matches |
| Membership unknown | unknown_profile_references | unknown |
| Enablement unknown | enabled_unknown | unknown |
| HTTP unknown | http_filter_unknown | unknown |

A known false component resolves the conjunction even when another component is unknown. Rule associations depend on the explicit focal alias, not the independent profile lookup result; a rule's reference cannot repair an entry comparison blocked by profile identity. Action and precedence remain visible without changing association.

Gateway presence retains matchingRuleIndexes and unresolvedRuleIndexes into canonical rule order. At least one match produces observed_match / matching_rule_observations, even with partial sources. Without a match, only a complete gateway selection with zero unresolved associations produces no_match_in_supplied_selection / complete_selection_without_possible_match. Other cases are unknown with incomplete_selection, unresolved_candidates or incomplete_selection_and_unresolved_candidates as appropriate. This reports evidence presence within the supplied selection, not absence of enforcement across an account.

## Counts, descriptive share and independent quality

The summary fields are entries, enabledEntries, disabledEntries, unknownEnabledEntries, validationConfiguredEntries, validationAbsentEntries, unknownValidationEntries, comparableEntries, comparableConfiguredEntries, comparableUnconfiguredEntries, gatewayRules, focalProfileReferences, otherProfileReferences, noProfileReferences, unknownProfileReferences, enabledHttpReferences, excludedHttpReferences and unknownHttpReferences.

All raw entry enablement/validation counts include the entire supplied collection, including a wrong-profile collection and disabled rows. Comparable counts include only configured and not_configured comparison states. All gateway membership counters count **rule rows**, never the number of profile aliases; a rule with four references contributes once.

`validationConfiguredSharePercent` and the score are **comparableConfiguredEntries / comparableEntries × 100**, rounded to two decimals. Confidence and `entryComparisonCoverage` are the exact **comparableEntries / all supplied entries** fraction. A nonempty unresolved or disabled selection has coverage zero; an empty entry selection has null coverage. Known enabled entries all reporting none can yield a real score of zero. No comparable denominator yields a null share and complete `not_scored` / `insufficient_evidence` findings.

`dataQuality` is unavailable only when all four top-level sources are unavailable. It is complete when all four sources are complete; profile outcome is confirmed absent or found with matching identity and known type; entry scope matches and every entry type/enablement/validation is known; both logging flags are known; and every rule has known enablement, HTTP, action and precedence, with a complete reference list. All other cases are partial.

Other type/action categories are known normalized buckets. Unknown metadata on a disabled entry or excluded rule still degrades context. A partial reference list remains partial context even when it already contains a positive focal witness. Complete quality means the stated context is known; it does not erase explicit contradictory observations or imply numerical comparability. A fully described absent profile may coexist with a separately scoped entry selection, complete quality and a blocked score. Numerical coverage can likewise be one with partial independent context.

The strict findings validator reconstructs strict input and recomputes every identity, comparison, ordering, reference membership, witness index, count, share, coverage and quality value. It rejects inconsistent derived output. It does not authenticate the supplied facts.

## Verification and publication gates

Provider tests contain a complete hand-authored three-entry/three-rule expectation, with one comparable configured entry, one comparable explicit-none entry and one retained disabled configured entry: share 50, coverage 2/3 and complete context. A separate full wrong-profile expectation keeps raw counts and all gateway observations while every entry comparison becomes unknown. The root authors independent complete MCP expectations before inspecting this implementation.

Further tests exercise multiple profile references, partial positive witnesses, false-component precedence, identity and collection precedence, explicit absence versus unknown, complete empty versus unavailable selections, disabled/unknown entry states, genuine zero, independent type/action/logging metadata, canonical order, immutable input, strict boundaries, duplicate identities, scalar/cardinality limits and tampered findings.

Maximum-cardinality dense, degraded-dense, sparse, mixed and full-unscored fixtures use eight entries, eight rules, four profile references per dense rule, 48-character aliases, the maximum capture epoch and maximum precedence. The report clock is fixed at 2026-01-01T00:00:00Z. The first full-suite run emits `HUGR_DLP_PROFILE_CONFIGURATION_BOUND`, including complete UTF-8 sizes and `providerCalls: 0` with `providerCallBasis: source_review_only`.

Local typecheck and the complete Cloudflare suite passed on their first executions: **295 tests / 27 files**, including **34 new cases** and all **261 previous regressions**. The full suite used verbose reporting from the start and emitted the boundary marker in that run; no focused extraction rerun was needed.

| Specified fixture | UTF-8 bytes |
| --- | ---: |
| Dense supplied input | 4,643 |
| Dense canonical scored envelope | 11,355 |
| Dense scored envelope with partial sources and reference lists | 11,732 |
| Sparse canonical scored envelope | 10,124 |
| Mixed canonical scored envelope | 11,367 |
| Complete unscored outer record | 6,891 |

Dense and degraded-dense retain score 50 and numerical coverage 1. Sparse retains score 100 and coverage 1/8; mixed retains score 40 and coverage 5/8. The full unscored fixture preserves all eight entries and all eight rules with all 32 profile-reference aliases while a mismatched profile lookup prevents every entry comparison.

Typecheck log SHA-256: `4f9ea2041079ab32c6a83f010f95afb977ab9b60fd2b20204673fdf8758c5c13`. Complete full-suite log SHA-256: `60948c80a1baf81b0aa71e1053d05f8b00a2baddce07bcf58f7c3f75ff638cb7`.

Candidate MCP verification, complete Foundation CI and separate explicit registration/install gates remain required before promotion. No CI or production registration is performed by this module change.

The existing **20,000-byte cap** covers a canonical scored envelope or a complete unscored outer record. Duplicated MCP text-plus-structured transport is a separate measurement. Inputs above bounds are rejected, accepted evidence is never trimmed, and these specified fixtures do not prove an exhaustive mathematical size maximum. They are not latency, token, API-workflow or model-utility comparisons.

Provider-call absence is based on source review, not network tracing. The runtime's existing admission and cooperative cancellation remain unchanged. Live authorization, paging, retries, rate limits and upstream cancellation are outside this offline scope. The six legacy files, dependencies, lockfile and workflows remain unchanged. MIT, free, standalone and self-hosted use remains the product boundary.
