# Firewall control comparison — bounded offline qualification

The preserved live handler infers incident or normalization from the attack-mode flag unless an explicit mode overrides it. Missing or failed configuration can become false flags, failed collection reads can become empty lists, and inactive rules are removed from the displayed inventory. The rules read repeats the active-configuration request and catches its own errors. Returned team and project identities are not checked. The original handler, its tests, schema, types, metadata and index remain unchanged and unqualified.

## Operator question and public API

For one explicitly selected team and project, which requested attack-mode, firewall and managed-ruleset states agree with the supplied observations, and what independent rule and exception inventory accompanies them?

- Existing catalog ID: **vercel/firewall_incident_state**.
- MCP name: **vercel_firewall_control_comparison_snapshot**.
- Explicit export: **@hugr/vercel/firewall-control-comparison-snapshot**.
- Symbols: **TOOL**, **FirewallControlComparisonInput**, **FirewallControlComparisonFindings**, **assessFirewallControlComparison**.
- Qualification scope: **offline_snapshot**.
- Basis: **supplied_firewall_control_expectations**.

The pure analyzer imports only Zod and shared offline snapshot primitives. It uses caller-supplied normalized observations; it does not infer the appropriate desired policy or an incident phase. Disabled and enabled are equally valid explicit expectations.

## Strict input and limits

Every object is strict and every field is required. Top-level context is scopeAlias, teamAlias, projectAlias, capturedAt and the exact basis above. Aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Known times are integer epoch seconds from 1 through 4,102,444,800. Explicit null means unknown metadata.

The expectations object contains attackMode, firewall and managedRuleset, each enabled, disabled or not_requested. All three may be not_requested; that is an explicitly empty comparison selection, with complete retained observations and no score.

| Source | Required fields |
| --- | --- |
| attackMode | state, outcome, returnedTeamAlias, returnedProjectAlias, enabled, enabledAt, disabledAt |
| configuration | state, outcome, returnedTeamAlias, returnedProjectAlias, configAlias, firewallEnabled, managedRulesetEnabled, updatedAt |
| rules | state, nullable teamAlias, nullable projectAlias and up to 8 records |
| Rule record | alias, nullable nameAlias, nullable conditionAlias, action, nullable active |
| bypasses | state, nullable teamAlias, nullable projectAlias and up to 8 records |
| Bypass record | alias, nullable targetAlias, action, nullable noteAlias, nullable createdAt |

State is complete, partial or unavailable. Lookup outcome is found, confirmed_absent or unknown. Returned identities and configAlias are nullable aliases; observed flags and rule activity are nullable booleans. Actions are allow, block, challenge, log, other or unknown. Other is a known normalized category and makes no assertion about an original provider string.

An unavailable lookup must have outcome unknown. Every nonfound lookup requires all identity and metadata fields to be null. Found allows unknown identities or metadata; presence of an observation does not establish trusted scope. In particular, a confirmed-absent configuration does not imply false flags.

An unavailable collection must have empty records and null team/project identities. Row aliases must be unique within each collection, while the two collections use independent namespaces. Repeated metadata aliases are legal and never collapse rows. Complete describes the supplied selection; it does not certify paging, authorization or full provider coverage.

Names, targets, conditions and notes are represented only by normalized aliases. There are no fields for raw IPs, CIDRs, conditions, free-text notes, URLs, credentials or tokens. No condition, pattern or address is evaluated. Alias syntax cannot attest consistent normalization, anonymization or authorized provenance.

## Independent identities and canonical evidence

The findings retain every normalized input field. Rules and bypasses are sorted by alias in ASCII order without mutating the caller's data. Inactive and unknown-activity rules remain present.

Each lookup adds independent teamIdentity and projectIdentity fields. For a found observation, a known exact match is matched, a known differing alias is mismatch and null is unknown. Both identities are not_applicable for nonfound outcomes, while outcome retains the distinction between absence and unknown evidence. Equality is case-sensitive.

Each collection adds scopeIdentity. Any known differing team or project makes the scope mismatch, including when the other identity is unknown. Both components known and equal give matched; otherwise the scope is unknown. All collection rows and their descriptive counts survive a scope disagreement. No collection identity can repair a lookup identity, and no lookup can reassign a collection.

Known times add signed capture-relative offsets: enabledOffsetSeconds and disabledOffsetSeconds on attackMode, updatedOffsetSeconds on configuration, and createdOffsetSeconds on each bypass. Unknown times retain null offsets. The range is minus 4,102,444,799 through plus 4,102,444,799 seconds. No ordering is required between independent timestamps. Future values stay visible and degrade contextual quality without removing known control comparisons.

## Explicit comparisons and precedence

The comparisons object has attackMode, firewall and managedRuleset entries, each containing comparison and reason. Comparison is match, mismatch, unknown or not_requested.

Attack mode uses only the attackMode lookup. The firewall and managed-ruleset controls use their independent observed flags from configuration. Each control follows this reason precedence:

1. not_requested
2. source_unavailable
3. lookup_absent
4. lookup_unknown
5. team_identity_mismatch
6. project_identity_mismatch
7. team_identity_unknown
8. project_identity_unknown
9. value_unknown
10. comparable

A known wrong identity is decisive before an unknown identity. Both original identity witnesses remain visible. Not-requested controls stay not_requested even when their source is absent or unavailable.

Only comparable produces match or mismatch by comparing the known boolean with the explicitly expected enabled/disabled state. All other requested reasons produce unknown. False is retained as known data and never substitutes for absent, unavailable or unknown observations.

## Eleven counts, descriptive share and coverage

The summary contains requestedControls, comparableControls, matchingControls, differentControls, unknownControls, notRequestedControls, rules, activeRules, inactiveRules, unknownRuleActivity and bypassEntries.

Requested plus not-requested controls equals three. Matching plus different equals comparable. Unknown controls equals requested minus comparable. Active, inactive and unknown-activity rule counts sum to all supplied rules, including rows in a mismatched or unknown collection scope.

**deviationSharePercent**, also used as the score, is different controls / comparable controls × 100, rounded to two decimals. **comparisonCoverage**, also used as confidence, is the exact comparable controls / requested controls fraction. It is numerical evidence coverage, not calibrated certainty.

No comparable controls gives a null share. No requested controls gives null coverage; a nonempty requested set with no comparables gives zero coverage. A fully known matching selection can return a real score of zero. Inventory actions, cardinality, metadata and timestamps do not enter either denominator.

## Contextual quality and complete unscored evidence

Data quality is unavailable only when all four observation sources are unavailable.

Complete quality requires all four sources complete, no unknown requested comparisons, both collection scopes matched, and known applicable metadata with no future timestamp. Each lookup must be confirmed absent with its required placeholders, or found with both identities matched and all metadata known. Every rule must have known name and condition aliases, known activity and a non-unknown action. Every bypass must have known target/note aliases, a known nonfuture creation time and a non-unknown action. Action other counts as known.

All remaining cases are partial. Known flags can have full numerical coverage while unrelated inventory metadata is partial or unavailable. Confirmed absence can be complete context when its controls are not requested; it cannot establish a requested boolean.

When no controls are comparable, the analyzer returns not_scored with reason insufficient_evidence and full typed findings. All expectations, raw flags, identities, unresolved reasons, records, metadata, offsets and counts remain. It does not manufacture a decision or a zero score.

The strict findings validator reconstructs strict input and recomputes canonical ordering, identities, precedence, every offset, each comparison, all eleven counts, share, coverage and quality. It rejects inconsistent derived evidence; it cannot prove the truth of supplied observations.

## Validation and publication boundary

The manual fixture independently specifies a known matching disabled attack mode, a differing firewall flag and an unknown managed-ruleset flag. Its score is 50 with exact coverage 2/3. It retains an active, inactive and unknown-activity rule, plus mismatched exception context and a future timestamp. A complete manual unscored fixture keeps every field while lookup identity disagreements prevent all three comparisons.

Tests cover false versus unknown, exact expected-state comparison, unrequested controls, explicit absence, unknown outcomes, unavailable sources, independent identity witnesses and precedence, complete unscored evidence, collection scope, inactive rule retention, independent namespaces, repeated metadata, ASCII order, input immutability, capture offsets, future dates, contextual gaps, malformed input and forged findings.

Maximum-cardinality fixtures retain all eight rules and eight bypass entries, 48-character aliases and the accepted offset extremes. Dense, degraded-dense, sparse and mixed scored results pass the canonical publication validator. The unscored measurement includes the complete hugr/unscored/1 outer object. The fixed report clock is 2026-01-01T00:00:00Z.

The local typecheck passed. The first full Vercel suite, run with the verbose reporter, passed all **570 tests in 36 files**, including **33 new snapshot tests**. No failing assertion or implementation correction occurred during this validation run. Its **HUGR_FIREWALL_CONTROL_COMPARISON_BOUND** marker records:

| Measured object | UTF-8 bytes |
| --- | ---: |
| Dense normalized input | 4,896 |
| Dense canonical scored envelope | 10,111 |
| Degraded-dense canonical scored envelope | 10,523 |
| Sparse canonical scored envelope | 9,029 |
| Mixed canonical scored envelope | 10,494 |
| Complete unscored outer record | 6,106 |

All boundary scenarios retain three controls, eight rules and eight bypass entries with 48-character aliases. The marker reports providerCalls as 0 and providerCallBasis as source_review_only.

The unchanged **20,000-byte limit applies to a canonical scored envelope or complete unscored outer record**, not duplicated MCP text-plus-structured transport. Excess cardinality is rejected before analysis and no accepted evidence is trimmed. The measured fixtures are not an exhaustive mathematical maximum or a token, latency or model-utility benchmark.

Provider-call absence is based on source review, not network tracing. The snapshot loads no credentials, reads no files, performs no provider request, persists no history and executes no probe, bypass attempt, configuration change or remediation. Live authorization, paging, retries, rate limiting and upstream cancellation remain outside qualification. Shared runtime admission and cooperative cancellation are unchanged.

The six legacy files, dependencies, lockfile and workflows remain unchanged. Candidate MCP verification, complete Foundation CI and a separate explicit registration/installation gate remain prerequisites to promotion. MIT, free, standalone, self-hosted operation is preserved.
