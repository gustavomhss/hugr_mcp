# DLP profile configuration snapshot — qualification evidence

- Existing catalog ID: `cloudflare/dlp_violation_triage`.
- MCP name: `cf_dlp_profile_configuration_snapshot`; scope: `offline_snapshot`; successful contract: `hugr/1`.
- Explicit export: `@hugr/cloudflare/dlp-profile-configuration-snapshot`.
- Local provider commit: `113cae55e0f4aa703524830ffcd87b0733bb70f4`; tree `453723865a9c9d4c8ee35e1d4a562fd0e9dbaac5`.
- Four-file digest, sorted UTF-8 relative path + NUL + bytes + NUL: `a1383c166ce34784feb09a2296ebe8d5b9a0380f91740c50f5003850ac918911`.

- [Strict input, findings and analyzer](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/cloudflare/src/tools/tl_dlp_violation_triage/snapshot.ts).
- [Provider tests and boundary fixtures](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/cloudflare/src/tools/tl_dlp_violation_triage/snapshot.test.ts).
- [Full migration contract and legacy assessment](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/cloudflare/src/tools/tl_dlp_violation_triage/MIGRATION.md).
- [Complete literal MCP cases](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/runtime/test/firewall-connectivity-dlp-cases.mjs) and [official-client assertions](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/runtime/test/firewall-connectivity-dlp-snapshots.test.ts).

## Operator question and legacy boundary

For one identity-checked focal profile, which enabled entries explicitly report configured validation, and which supplied gateway rules explicitly reference that profile with enabled and HTTP flags? What independent logging, entry-type, action and precedence observations accompany them?

The preserved handler does not inspect a violation event or payload. It estimates false-positive likelihood from entry type and validation-string presence without considering entry enablement, then combines device/rule counts with heuristic escalation or archive labels. Failed collections can become empty, missing HTTP metadata can be assumed true, and rule actions can be treated as enforcement without explicit profile references. The snapshot instead reports the supplied configuration and independent reference relationships. It establishes no leak, TP/FP rate, payload attribution, device attribution or effective enforcement. All six original files and the legacy name `cf_dlp_violation_triage` remain unchanged and unqualified.

## Strict input and canonical evidence

Every field is required and every object is strict. Context contains scopeAlias, profileAlias, capturedAt and exact basis `supplied_dlp_profile_configuration`. Aliases have 1–48 ASCII letters, digits, underscores or hyphens; capture is integer epoch seconds 1..4,102,444,800 and remains contextual. The four sources carry complete/partial/unavailable state.

Profile lookup retains outcome found/confirmed_absent/unknown, nullable returnedAlias and type custom/predefined/other/unknown. Found requires a returned identity; nonfound requires null identity and unknown type. Unavailable must remain unknown. Entries independently carry nullable collection profileAlias and at most 8 rows, each with alias, type, nullable enabled and validation configured/none/unknown. Unavailable entries require unknown scope and no rows. Separate payloadLogging flags enabled and publicKeyConfigured are nullable; unavailable requires both unknown.

GatewayRules contains at most 8 rows, each with alias, nullable enabled and httpFilter, action block/isolate/audit/allow/other/unknown, nullable integer precedence 0..2,147,483,647, and an explicit profileReferences list with its own complete/partial/unavailable state and at most 4 unique aliases. Unavailable lists are empty. A complete empty list means no supplied references; incomplete absence stays unresolved. Aliases are unique within entry/rule namespaces, independently. Every row and every accepted reference survives, sorted in canonical ASCII order without mutation.

There are no dedicated inputs for payloads, public keys, validation expressions, regex, traffic expressions, email or device records. Configured is a supplied presence label, not a successful validator evaluation. HTTP is a supplied flag, never inferred from an expression. Action, precedence, type and logging remain context rather than evidence of enforcement or detection effectiveness.

## Independent identities, entries and rule references

Profile identity is matched, mismatch, confirmed_absent or unknown; collection scope is matched, mismatch or unknown. Each entry compares in exact precedence: profile_unavailable; profile_absent; profile_lookup_unknown; profile_identity_mismatch; entry_scope_mismatch; entry_scope_unknown; entry_disabled; enabled_unknown; validation_unknown; comparable. A known enabled row with trusted identities and configured/none validation yields configured/not_configured. An explicitly disabled entry becomes not_applicable only after the earlier lookup, returned-identity and collection-scope gates are satisfied. A disabled entry under a mismatched profile instead remains unknown with reason profile_identity_mismatch; all raw metadata is retained. Every other unresolved condition remains unknown. Partial coverage and unknown type do not erase otherwise known entry comparisons.

Each rule independently classifies profileMembership as focal_profile when any supplied alias equals the focus, including under partial lists. Complete nonempty lists without focus are other_profiles; complete empty lists are reference_none; incomplete lists without a positive witness are unknown. A rule with several profile aliases counts once in the membership totals.

Association describes only focal reference AND enabled true AND HTTP true. Exact reason precedence is other_profile_references, no_profile_reference, rule_disabled, http_filter_absent, focal_enabled_http, unknown_profile_references, enabled_unknown, http_filter_unknown. A known false component resolves does_not_match even if another component is unknown. Focal_enabled_http yields matches; unresolved components yield unknown. A rule reference does not repair an entry comparison blocked by profile identity.

Gateway presence retains canonical matchingRuleIndexes and unresolvedRuleIndexes. Any positive witness yields observed_match/matching_rule_observations even with partial coverage. No match requires a complete gateway selection and zero unresolved associations, yielding no_match_in_supplied_selection/complete_selection_without_possible_match. Other cases preserve incomplete_selection, unresolved_candidates or incomplete_selection_and_unresolved_candidates. This is absence only in the supplied selection.

The eighteen summary fields retain raw entry enablement and validation partitions, comparable configured/unconfigured rows, gateway rows, four membership partitions and three enabled-HTTP association partitions. Raw counts retain disabled entries and mismatched collections. Score/validationConfiguredSharePercent is comparable configured entries / comparable entries ×100 rounded to two decimals. Confidence/entryComparisonCoverage is exact comparable/all-entry coverage. Empty entries give null coverage; a nonempty unresolved or disabled selection gives zero coverage. No comparable entry gives a null share and complete unscored findings; an explicit known none selection can produce a real zero.

Quality is unavailable only when all four sources are unavailable. Complete requires all four complete, a confirmed-absent profile or matching found profile with known type, matching entry scope with known type/enablement/validation on each row, both logging flags known, and all rule enablement/HTTP/action/precedence fields known with complete reference lists. Other categories are known. All other context is partial. A fully described absent profile can therefore coexist with complete context and a blocked entry score. Full numerical coverage can coexist with partial unrelated metadata. Strict findings reconstruction recomputes every identity, reason, reference membership, canonical index, count, share, coverage and quality value.

## Independent review and provider receipt

Root froze complete literal MCP expectations before analyzer review. The independent connectivity reviewer recalculated the two DLP oracles before reading source, then reviewed the four changed files and verified byte-for-byte preservation of the six legacy files: PASS without blocking findings. Oracle-review SHA-256: `0838e3961b71bf06251aad5b16c73774a0f8ed752ace53649e22661c23eabc6c`; subsequent source-review SHA-256: `4834ccde5601bd89d22c8ed9f829a074fa41e8f1f90803f9b37dbb67ef7c13d5`. This is distinct from the connectivity aggregate-disclosure qualification described below.

Local typecheck and the first full verbose Cloudflare suite passed **295 tests in 27 files**, including **34 new tests** and all 261 prior regressions. A complete handwritten provider fixture has one comparable configured entry, one comparable explicit-none entry and one retained disabled configured entry, giving score 50, coverage 2/3 and complete context. A separate full wrong-profile fixture retains all entry counts, logging and gateway observations without a comparable entry denominator. Tests cover partial positive references, false-component precedence, separate identities, absence/unknown, complete-empty/unavailable, disabled rows, true zero, independent metadata, strict bounds, canonical ordering, immutability and forged findings.

| Provider fixture (8 entries, 8 rules, up to 4 references per rule, 48-character aliases) | UTF-8 bytes |
| --- | ---: |
| Dense normalized input | 4,643 |
| Dense canonical scored envelope | 11,355 |
| Degraded-dense canonical scored envelope | 11,732 |
| Sparse canonical scored envelope | 10,124 |
| Mixed canonical scored envelope | 11,367 |
| Complete unscored outer record | 6,891 |

```text
HUGR_DLP_PROFILE_CONFIGURATION_BOUND {"tool":"cf_dlp_profile_configuration_snapshot","entries":8,"gatewayRules":8,"profileReferencesPerRule":4,"aliasLength":48,"inputBytes":4643,"denseBytes":11355,"degradedDenseBytes":11732,"sparseBytes":10124,"mixedBytes":11367,"unscoredBytes":6891,"providerCalls":0,"providerCallBasis":"source_review_only"}
```

The fixed report clock is 2026-01-01T00:00:00Z. Dense and degraded-dense retain score 50 and coverage 1. Sparse yields score 100 and coverage 1/8; mixed yields score 40 and coverage 5/8. The complete unscored fixture retains all 8 entries, 8 rules and 32 explicit profile aliases. Typecheck log SHA-256: `4f9ea2041079ab32c6a83f010f95afb977ab9b60fd2b20204673fdf8758c5c13`. Full-suite log SHA-256: `60948c80a1baf81b0aa71e1053d05f8b00a2baddce07bcf58f7c3f75ff638cb7`. Verbose reporting captured the marker directly from that full suite, without an extraction rerun.

## Candidate, review and publication scope

The corrected published candidate is [`1111bfca1b390b93af6c88568ea107c5b3c363e1`](https://github.com/gustavomhss/hugr_mcp/commit/1111bfca1b390b93af6c88568ea107c5b3c363e1), tree `ff7e3a595f0ea3e1522341b2158173305fd137cf`, based on main96 `b54d6f2e1f459a30789386e9097757f53c6e622c`, tree `565ef7e237d1c483a6984dd1b2e31213f4ff4d92`. Its tree matches the reviewed local correction commit `aff31aa1c427b6a4a7e1a56f2a7a502c78514469`. All sixteen files from the initial candidate remain byte-identical.

Corrected candidate scope is **17 distinct files**: eleven provider files, five isolated runtime files and one narrowly corrected legacy Sentry test file. The three files in each new provider module retain their reviewed handoff blobs. The shared Cloudflare manifest is intentionally the union of the two independent new exports; its composed blob is `637491b10bac490ae18cbe4c4312ab1f267f79ce`, so it differs from each separate Cloudflare handoff. All 18 original handler/test/schema/type/meta/index files belonging to these three snapshot modules remain byte-for-byte unchanged. The separate Sentry correction changes only a test; product source, dependencies, lockfile, workflows, pending designs and live adapters are unchanged.

The root froze six complete literal scored/unscored expectations before reading the analyzers. Their combined 63,256-byte fixture has SHA-256 `bfb0b52ba6291c55300066a0f474c7cf1014249a3ecdbd711cd463ff8e5c76f0`; the five isolated candidate runtime files have sorted-path/NUL digest `8d23dd83ab177350eebd09252c1039ee9e1a3e29ad028a563ddedf54cdf6ecba`. An independent reviewer recalculated both connectivity oracles, including all 72 relations, before reading that implementation. The reviewer then sent aggregate totals to its implementer before the commit closed; the implementer reports source and provider tests were already written and no oracle file was opened or source/test adjustment made from those totals. That explicit qualification prevents a claim of fully blind separation through commit. These reviews are code-agent reviews, not human GitHub approvals.

### Initial failed gate and preserved correction history

The initial candidate `fb6dfc1d038df6e3a8c92cc1bc19d63771374608`, tree `a493b21bbd4d252a911238c5d09e21dcb15a82d9`, matched the locally tested runtime commit `09ff3a3b2bf632b75e4c2176780ac38b0d060ea6`. Its [Foundation run 48932433884](https://github.com/gustavomhss/hugr_mcp/actions/runs/48932433884), number 253, **failed** on one legacy Sentry ranking assertion. Cloudflare **336/28**, Vercel **570/36**, runtime **182/44**, all nine new measurement markers and the **96 scored + 96 unscored + 3 distinction** installation cases passed. Root and the independent reviewer preserved the failed overall receipt; passing individual jobs did not make that gate green. The actual initial checkout was `65f871ee9bb66571425219ed2a2dd24002a24b67`, with main96 and the initial candidate as ordered parents and the matching initial tree.

The failure came from a global substring search for event counts 245 and 87 in the entire report. At the reproduced clock `2026-12-12T04:49:00.000Z`, the earlier impact section contained duration 387041 minutes, so its 87 substring preceded the correctly sorted CSV rows. Only `packages/sentry/src/tools/tl_deploy_regression_report/handler.test.ts` changed: the test supplies that reproducing clock, reverses the input counts, retains the collision and checks the exact CSV header and both complete ranked rows. This tests sorting, rank/title/count consistency and all row metadata without changing the product.

The original assertion was reproduced as FAIL. The first extractor attempt also failed because a multiline end anchor stopped after the header; correcting the extraction to the complete section produced **1 focused PASS**, with 42 other cases excluded by the name filter. That focused receipt is not a full-suite result. Log SHA-256 values are `f3d2a65470877fcc17f3101369fdabe98396744b122d53adf3934f8981a99f41` (original failure), `759d9b60e1630b37cac5d1c345f162fd6dd62f769ea935c38d41c7ded0d16253` (extractor failure), and `39b47e02fa46cf5d79e5a5c357328d2b6fcdd2d87b7fdfd5156de965bd0304d9` (final focused pass). The test blob changed from `7e78d13feb5cc2e70b9d5becc4a9a36f30ffe0f3` to `6300473fe05096a278e6be89e0e0f99533fecc13`; final file SHA-256 is `a9e2dc465b9fac8723f0e328ea1eb76250ad99989a4f1c988942583673f33758`. Independent correction review passed, with receipt SHA-256 `b1d4909e8a34a4c9abfd64dd8113f392e59be54f998c0c9671ac793acc9832c9`, confirming stronger assertions and unchanged product source.

### Revised candidate and separate final gate

[Corrected candidate Foundation CI 48933439698](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698), number 256, attempt 1, passed **18/18 jobs and 190/190 steps**. Root reviewed all eight critical job logs, confirmed all nine complete measurement markers against the original local receipts, and verified actual checkout `fd10850e0b6821aefd16d6ed211b90c1d54b064e`, ordered parents `b54d6f2e1f459a30789386e9097757f53c6e622c` and `1111bfca1b390b93af6c88568ea107c5b3c363e1`, and matching tree `ff7e3a595f0ea3e1522341b2158173305fd137cf`. Root CI receipt SHA-256: `b27838fea92aa5cd40c429ca0fa0492e59537040221cb408e1ef9367e3e04c6b`. An independent DLP code-agent reviewer also read all 18 complete job logs and conclusions, verified all 17 checkout records, ordered parents and matching tree, compared all nine complete markers and the full 96-tool installation record, and confirmed 190 successful steps with no failed or skipped step: **PASS, no divergence**. Independent audit receipt SHA-256: `5ac6f28fbbc586fdb0c42dbaf08ae5b7c093f5fbba2f9c3a2bacd7fbf5940c6d`. No tests or analyzers were rerun for that audit.

| Corrected candidate job | Verified result |
| --- | --- |
| [Cloudflare](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501035835) | Typecheck and 336 tests / 28 files PASS; both provider boundary markers identical |
| [Vercel](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501035908) | Typecheck and 570 tests / 36 files PASS; provider boundary marker identical |
| [Runtime](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501035816) | Typecheck and 182 tests / 44 files PASS; all six stdio/unscored markers identical |
| [Sentry](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501036013) | Typecheck and 969 tests / 26 files PASS, including the corrected legacy assertion |
| [Standalone production install](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501000873) | 96 registered, 96 scored, 96 unscored plus 3 distinction cases; both text modes, full evidence parity, unrelated working directory, production dependencies only, all 11 excluded live SDK checks PASS |
| [Foundation aggregate](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150502101668) | PASS |

The candidate production registry remained **96 tools**; its isolated fixture exposed exactly **three candidates**. These receipts certify that corrected candidate and its 96-tool installation scope. They do not certify the separate final 99-tool registration or installation.

[PR #50](https://github.com/gustavomhss/hugr_mcp/pull/50) tracks the separate final registration, installation and merge gate. Promotion touches five files, one already in candidate scope, and adds nine documentation/evidence files: **30 distinct files** in the final change. Final registration moves **96 → 99 qualified / 108 imported IDs**, leaving **9 unqualified**, and requires a separate **99 scored + 99 unscored + 3 distinction** installation matrix with the same parity and dependency checks. The 96 prior descriptions retain their exact bytes and order. All 128 unimplemented unique designs, one implemented-but-unqualified design (129 design IDs total) and 23 historical REFACTOR names remain separate and unchanged. The local promotion receipt below is distinct from the final 99-tool CI and merge gate; neither the focused fix nor the 96-tool candidate result certifies that later execution.

## Local official-client receipt

Runtime typecheck and **4 tests in 1 file** passed on their first executions against the isolated fixture. The official client exercised discovery, full scored findings, full unscored findings in JSON and Summary, unsupported-input rejection without input echo, and the production CLI's continued exclusion of all three candidate and three legacy names. Both text modes preserve identical structured findings and both compatible unscored error blocks. No literal oracle was adjusted to pass this run.

Runtime typecheck log SHA-256: `179056d86f20ae0ef2941fc12bd18d64dd7f1dc3a160800655b94ff29b3abe30`. First isolated suite log SHA-256: `3161aa54d41d20ef54a2e3303e39f3a554409d1632b33e9af67703cdbb097ee6`. Provider-call counts are based on pure source review, not network tracing.

| Specified MCP object | UTF-8 bytes |
| --- | ---: |
| Full scored JSON MCP response | 18,678 |
| Scored Summary MCP response | 9,272 |
| Identical scored structured content in both modes | 8,899 |
| Complete unscored canonical outer record, identical in both modes | 4,109 |

These runtime measurements use the complete root-authored cases, independently of the maximum-cardinality provider fixtures above. Summary changes only the duplicate successful text fallback. All structured evidence stays present, and both unscored text blocks stay compatible in both modes.

## Local promotion receipt and final gate

After corrected candidate validation, local promotion typecheck and **18 tests / 2 files** passed on their first executions: 4 batch cases plus 14 unscored-boundary cases. The local 99-tool production registry invokes all three new names and rejects the three legacy names. All six scored/unscored runtime markers remain identical to the original isolated receipts. Typecheck log SHA-256: `179056d86f20ae0ef2941fc12bd18d64dd7f1dc3a160800655b94ff29b3abe30`; suite log SHA-256: `c3bb354d486d158c4806d73ef5db1bc6d3c881a65bab03b8811da63e5ca6236b`. Promotion receipt SHA-256: `303f15a5badfc83d296c8132ded8fc6ec10e90d8205bfa8a85e6bf4ec494d97a`.

This is local promotion evidence for those 18 cases. The separate final 99-tool Foundation CI, complete production-only 99 scored + 99 unscored + 3 distinction installation matrix and merge are tracked in [PR #50](https://github.com/gustavomhss/hugr_mcp/pull/50); neither the 96-tool candidate CI nor these local checks certify that later gate.

## Practical limits

The unchanged **20,000-byte limit covers a canonical scored envelope or the complete unscored outer object**, not the MCP response that duplicates that object in text and structured content. Cardinality limits are enforced before analysis, every accepted observation survives, and oversized publication fails explicitly. The listed fixture sizes are not an exhaustive mathematical maximum, token benchmark, latency comparison or proof of superior operational/model utility.

Input syntax does not establish provenance, authorization, consistent normalization or anonymization. Complete means complete within the supplied selection, without certifying upstream paging, account inventory or retention. These pure analyzers load no credentials, read no files, make no provider calls, preserve no history and perform no probe, rule modification or remediation. Live collection, permission handling, retries, rate limits, paging and upstream cancellation remain outside qualification. Shared runtime admission and cooperative cancellation remain unchanged. MIT, free, standalone, self-hosted use is preserved.
