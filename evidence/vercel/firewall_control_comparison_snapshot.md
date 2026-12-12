# Firewall control comparison snapshot — qualification evidence

- Existing catalog ID: `vercel/firewall_incident_state`.
- MCP name: `vercel_firewall_control_comparison_snapshot`; scope: `offline_snapshot`; successful contract: `hugr/1`.
- Explicit export: `@hugr/vercel/firewall-control-comparison-snapshot`.
- Local provider commit: `369df8ca0f63a7ee1434a459a3d2a97f9a2f1bb5`; tree `2b7e34eed0e8361dfa21b7230fc70baa19c63cfe`.
- Four-file digest, sorted UTF-8 relative path + NUL + bytes + NUL: `381e4de7773dfbe5fe059fcad39f28a39d39052d62c6992ff038d6e6da25c72a`.

- [Strict input, findings and analyzer](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/vercel/src/tools/tl_firewall_incident_state/snapshot.ts).
- [Provider tests and boundary fixtures](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/vercel/src/tools/tl_firewall_incident_state/snapshot.test.ts).
- [Full migration contract and legacy assessment](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/vercel/src/tools/tl_firewall_incident_state/MIGRATION.md).
- [Complete literal MCP cases](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/runtime/test/firewall-connectivity-dlp-cases.mjs) and [official-client assertions](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/runtime/test/firewall-connectivity-dlp-snapshots.test.ts).

## Operator question and legacy boundary

For one explicitly selected team and project, which requested attack-mode, firewall and managed-ruleset flags agree with the supplied observations, and what independent rule and exception inventory accompanies them?

The preserved live handler infers incident/normalization from an attack-mode flag, can convert missing configuration to false and failed collections to empty lists, filters inactive rules, repeats the active-configuration read and does not verify returned identities. The new bounded analyzer compares caller-selected expectations without choosing a desired policy or inferring an incident phase. `vercel_firewall_incident_state` remains the unqualified legacy name. The six original files retain exact bytes.

## Contract and retained evidence

Every field is required and every object is strict. Context is `scopeAlias`, `teamAlias`, `projectAlias`, integer `capturedAt` and exact basis `supplied_firewall_control_expectations`. Aliases are 1–48 ASCII letters, digits, underscores or hyphens. Known times range from 1 through 4,102,444,800 epoch seconds. All three control expectations explicitly choose enabled, disabled or not_requested; selecting none is valid.

Attack mode and configuration are separate lookups with complete/partial/unavailable states and found/confirmed_absent/unknown outcomes. Each retains both returned team/project aliases. Attack mode retains nullable enabled, enabledAt and disabledAt. Configuration retains nullable configAlias, firewallEnabled, managedRulesetEnabled and updatedAt. An unavailable lookup must be unknown. Every nonfound lookup has null returned identities and null metadata; false is never an absence placeholder. Found observations may contain unknown fields.

Rules and bypasses each carry their own nullable team/project scope and up to eight records. Rules retain alias, nameAlias, conditionAlias, action and active. Bypasses retain alias, targetAlias, action, noteAlias and createdAt. Actions are allow, block, challenge, log, other or unknown. Unavailable collections require empty rows and unknown scope. Row aliases are unique within each independent namespace; repeated metadata aliases and identical aliases across the two collections remain legal. Every active, inactive or unknown-activity rule survives.

Findings preserve all normalized input and sort row aliases in ASCII order. Lookup teamIdentity/projectIdentity are matched, mismatch or unknown for found observations and not_applicable for nonfound observations. Collection scopeIdentity is mismatch if any known component differs, matched only when both components match, otherwise unknown. A known mismatch remains decisive when the other identity is unknown. Raw returned values and wrong-scope collections are retained without attribution to the focal scope.

Every known timestamp adds a signed capture-relative offset, including future values, with range ±4,102,444,799. Future timestamps degrade context without erasing known flag comparisons; no hidden ordering or staleness threshold is imposed. Input has no dedicated fields for raw IPs, CIDRs, executable conditions, addresses, credentials or free-form payloads.

## Comparison, counts, coverage and quality

The three comparisons follow exact reason precedence: not_requested, source_unavailable, lookup_absent, lookup_unknown, team_identity_mismatch, project_identity_mismatch, team_identity_unknown, project_identity_unknown, value_unknown, comparable. Only comparable yields match/mismatch by comparing a known boolean with the explicit enabled/disabled expectation. Not-requested controls retain that state regardless of lookup failure. Attack mode uses only its own lookup; the other controls use separate configuration flags.

The eleven summary fields are requestedControls, comparableControls, matchingControls, differentControls, unknownControls, notRequestedControls, rules, activeRules, inactiveRules, unknownRuleActivity and bypassEntries. Requested plus not-requested equals three; matching plus different equals comparable; unknown equals requested minus comparable. Rule activity counts partition all supplied rule rows, regardless of scope identity.

`deviationSharePercent` and score are different/comparable requested controls ×100 rounded to two decimals. `comparisonCoverage` and confidence are the exact comparable/requested fraction, independent of inventory metadata. No requested controls gives null coverage; a nonempty unresolved selection gives zero. No comparable controls gives a null share and complete unscored findings, never an invented score zero. A genuine matching comparison can yield zero.

Quality is unavailable only when all four sources are unavailable. Complete requires all four sources complete, no unknown requested comparisons, matching collection scopes, and known applicable metadata without future timestamps. A lookup may be confirmed absent with required placeholders, or found with both matching identities and all metadata known. Rule name/condition/activity and bypass target/note/time must be known; action other counts as known. Every other case is partial. This allows complete context with all controls not requested, and numerical coverage one with independent contextual gaps. None of these quantities evaluates filtering effectiveness, risk, attack state or normalization readiness.

## Provider validation and boundary measurements

Local typecheck and the first full verbose Vercel suite passed **570 tests in 36 files**, including **33 new tests** and all 537 previous regressions. The complete handwritten scored fixture retains a matching disabled attack flag, a mismatching firewall flag and unknown managed-ruleset flag: score 50, exact coverage 2/3, raw independent inventory and future timestamps. Its complete unscored counterpart retains all fields when lookup identities block every control. Additional tests cover identity precedence, explicit absence, not-requested states, false/null, canonical order, immutability, future/negative/zero offsets, metadata quality, namespaces, strict input and forged findings.

Boundary fixtures use three controls, eight rules, eight bypass entries, 48-character aliases and clock 2026-01-01T00:00:00Z. Their complete serialized objects measured:

| Provider fixture | UTF-8 bytes |
| --- | ---: |
| Dense normalized input | 4,896 |
| Dense canonical scored envelope | 10,111 |
| Degraded-dense canonical scored envelope | 10,523 |
| Sparse canonical scored envelope | 9,029 |
| Mixed canonical scored envelope | 10,494 |
| Complete unscored outer record | 6,106 |

```text
HUGR_FIREWALL_CONTROL_COMPARISON_BOUND {"tool":"vercel_firewall_control_comparison_snapshot","controls":3,"rules":8,"bypassEntries":8,"aliasLength":48,"inputBytes":4896,"denseBytes":10111,"degradedDenseBytes":10523,"sparseBytes":9029,"mixedBytes":10494,"unscoredBytes":6106,"providerCalls":0,"providerCallBasis":"source_review_only"}
```

Typecheck log SHA-256: `84b67c466a24dfe26014a19a2776ab932fc35015905bdcbc73d78d487f51667d`. Full-suite log SHA-256: `6731f065b490de5acb00ed4920b48032204d407d3aaff57679c628ba412a8fe0`. Both passed on their first actual executions without an assertion change, implementation correction or focused marker-extraction rerun.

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
| Full scored JSON MCP response | 15,382 |
| Scored Summary MCP response | 7,720 |
| Identical scored structured content in both modes | 7,319 |
| Complete unscored canonical outer record, identical in both modes | 2,983 |

These runtime measurements use the complete root-authored cases, independently of the maximum-cardinality provider fixtures above. Summary changes only the duplicate successful text fallback. All structured evidence stays present, and both unscored text blocks stay compatible in both modes.

## Local promotion receipt and final gate

After corrected candidate validation, local promotion typecheck and **18 tests / 2 files** passed on their first executions: 4 batch cases plus 14 unscored-boundary cases. The local 99-tool production registry invokes all three new names and rejects the three legacy names. All six scored/unscored runtime markers remain identical to the original isolated receipts. Typecheck log SHA-256: `179056d86f20ae0ef2941fc12bd18d64dd7f1dc3a160800655b94ff29b3abe30`; suite log SHA-256: `c3bb354d486d158c4806d73ef5db1bc6d3c881a65bab03b8811da63e5ca6236b`. Promotion receipt SHA-256: `303f15a5badfc83d296c8132ded8fc6ec10e90d8205bfa8a85e6bf4ec494d97a`.

This is local promotion evidence for those 18 cases. The separate final 99-tool Foundation CI, complete production-only 99 scored + 99 unscored + 3 distinction installation matrix and merge are tracked in [PR #50](https://github.com/gustavomhss/hugr_mcp/pull/50); neither the 96-tool candidate CI nor these local checks certify that later gate.

## Practical limits

The unchanged **20,000-byte limit covers a canonical scored envelope or the complete unscored outer object**, not the MCP response that duplicates that object in text and structured content. Cardinality limits are enforced before analysis, every accepted observation survives, and oversized publication fails explicitly. The listed fixture sizes are not an exhaustive mathematical maximum, token benchmark, latency comparison or proof of superior operational/model utility.

Input syntax does not establish provenance, authorization, consistent normalization or anonymization. Complete means complete within the supplied selection, without certifying upstream paging, account inventory or retention. These pure analyzers load no credentials, read no files, make no provider calls, preserve no history and perform no probe, rule modification or remediation. Live collection, permission handling, retries, rate limits, paging and upstream cancellation remain outside qualification. Shared runtime admission and cooperative cancellation remain unchanged. MIT, free, standalone, self-hosted use is preserved.
