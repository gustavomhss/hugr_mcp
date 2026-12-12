# cf_radar_period_comparison_snapshot

## Identity and operator question

- Existing catalog ID: `cloudflare/weekly_threat_landscape`.
- MCP name: `cf_radar_period_comparison_snapshot`; package export: `@hugr/cloudflare/radar-period-comparison-snapshot`.
- Candidate scope: `offline_snapshot`, using `hugr/1` for scored findings and complete `hugr/unscored/1` findings when the denominator is absent.
- Reviewed module: [`packages/cloudflare/src/tools/tl_weekly_threat_landscape/snapshot.ts`](../../packages/cloudflare/src/tools/tl_weekly_threat_landscape/snapshot.ts); complete contract: [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_weekly_threat_landscape/MIGRATION.md).
- Approved pre-implementation contract SHA-256: `f1aba9fa5406a6e22d39d6d3add9a8ba33cb0743a8c7dd7d804ee243da56eaac`.
- Verified candidate CI binding: head `142a87dcfdabd0ae6e09930b8779767a56ab255e`, tree `7945ce6ac17176af33e4bc0886927138830cae8f`.

How did supplied normalized category percentages change between two explicitly selected periods after matching series, dimension, filter, underlying unit and source-window identities, and what independent BGP/outage chronology was supplied?

## Semantics and limits

A comparable category has both observations, all five identities matched, percentage normalization on both sources and known values. deltaMicrounits = current - previous exactly; deltaPercentagePoints = deltaMicrounits / 1,000,000. The score is pct(increasedCategories, comparableCategories); numerical confidence/categoryComparisonCoverage is comparableCategories / supplied category-union size. It counts comparable category pairs equally without pooling L3/L7 traffic. Prior zero is valid, and missing categories never become zero. Zero denominator preserves complete unscored findings.

One or two distinct selected dimensions retain their separate series. Microunit percentage values are bounded to 100,000,000; nonpercentage values up to 1,000,000,000,000 remain raw evidence and unscored. Partial source selections can still support supplied pairs. Missing-side category unions retain every canonical category and exact source indexes. All 31 reason branches preserve source availability, known identity disagreement, unknown metadata, normalization and value precedence.

Requested period duration and gaps are explicit; no fixed week is invented. Source-window duration and capture offsets remain signed, including reversed reported windows. Each event independently retains raw family, source scope, signed duration, reversed or unknown chronology, and start classification in half-open previous/current/gap/outside intervals. No category percentages are summed into volume, no relative growth is computed, and no threat intensity, outage cause or causal association is asserted.

Bounds: **2 series, 4 category observations per period, at most 8 category-union rows per series (16 overall), and 6 independent context events**; aliases are case-sensitive ASCII observation identifiers of 1–48 characters. Inputs are strict caller-supplied normalized observations. Their syntax does not attest authorization, anonymization, provider completeness or provenance. Every accepted raw field and the complete derived findings survive scored and unscored output; strict reconstruction recomputes order, relationships, counts, arithmetic, reasons and quality. No collector, credential access, live probe, expression execution, persistence, operational mutation or automatic remediation is introduced.

The canonical scored object and complete unscored outer record have an unchanged **20,000 UTF-8-byte** limit. Duplicated MCP text/structured transport is a different measurement and can exceed that limit without truncating canonical evidence.

## Frozen source and legacy preservation

The author's isolated pair handoff is `batch46-waf-landscape-handoff.json`, SHA-256 `08a9dae9e7e2d58c104d6b8ae72b6297fe2df5a0321046e86d533ebd3a9fadde`, at commit `6553dde0fe266ebcd5e4ed685186436a8aab4059` and tree `43b5c3d3a6a0b291573f012f4a73cbeb52ee2de9`. It contains **seven changed paths for the pair**: three files per module (`snapshot.ts`, `snapshot.test.ts`, `MIGRATION.md`) plus the Cloudflare manifest with two additive exports. This module's three frozen files are:

| File | Git blob | SHA-256 |
| --- | --- | --- |
| [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_weekly_threat_landscape/MIGRATION.md) | `37b40086ae699ec1359aec8abac05948126ea169` | `5e557a5110a06d078e6539644625e9f939b2e8032d5509916a9086823473e0ee` |
| [`snapshot.test.ts`](../../packages/cloudflare/src/tools/tl_weekly_threat_landscape/snapshot.test.ts) | `80473036579dcf0eedee246801b77ba3ad72ee52` | `7b7acf79add8b8ca4891e956ee3d415a4d70a5a0cf80f1fb8bee0eb772e05110` |
| [`snapshot.ts`](../../packages/cloudflare/src/tools/tl_weekly_threat_landscape/snapshot.ts) | `d8a329e39004975692fb686391ee636b8b17b0e2` | `c1d6a87667d08f2fc095665a39e41a486923c4e7e756c60068b1627495799e71` |

All **6 legacy files for this module** and **12 for the pair** retain their baseline bytes/blobs. Root's integration receipt preserves all 18 module files across the three handoffs and unions all six exports into the single manifest. The integrated manifest is therefore a deliberate union; per-module source/test/migration files keep their handoff identities. Root records **42 exact legacy files** across this batch. Dependencies, lockfile, workflows and the shared protocol were unchanged by these isolated module handoffs.

## Independent expected findings and review chronology

The batch contains six complete scored/unscored oracle pairs. Four pairs (Account, Network, Campaign and Email) were authored by `/root` directly from approved contracts before reading their analyzers. Two pairs (WAF and Radar) were authored by `/root/account_network46` after its own implementation handoff, without reading the WAF/Radar analyzers, and were then fully recalculated by `/root` before product-source reading. This tool's oracle author is `/root/account_network46`; the frozen pair SHA-256 is `7603e4f918002e39a2e04ae27790041ce345e5eb25c4e0305679920f17e8e187`.

The independent review for this tool records **complete expected-findings recalculation before product-source reading** by `/root` in `batch46-waf-landscape-root-oracle-review.json`, SHA-256 `f303b824cdc5be2e02c2271169e353cb53cd87d0f7e99d0f92303885f5d06d69`. Independent expected-findings recalculation precedes that reviewer's first analyzer read. Implementation sources/tests were frozen before execution against the external runtime oracles. The complete literal contents of the [six scored and six unscored runtime fixtures](../../packages/runtime/test/cloudflare-final-cases.mjs) were frozen before root's source review. The final fixture SHA-256 is `f7510f5ae7f6f5f46d77b7c84a17b1affeae6515d761064aa404b7648c57534d`. The first local runtime gates used SHA-256 `26bdc799c80e09d1cacc6d1d5c4a9b2cfc92e36aab48c323c3ee0c21d87f133b`; afterward, precommit whitespace review removed exactly one terminal LF after the final semicolon. Literal/oracle content remained byte-identical, and no product rerun was needed. `batch46-fixture-whitespace-correction.json` records this formatting-only correction, SHA-256 `9651b04830cbedce95e26b2616fc8bd1a086a1a6668ff9ac6a822255c201c659`. No expected finding was obtained from analyzer output.

Chronology disclosure: after the WAF/Radar implementation commit/handoff and the separate Campaign/Email expected-review receipt had been frozen, an agent inventory response automatically exposed the Account/Network agent's WAF/Radar arithmetic summary to the WAF/Radar author. No own oracle file was opened and no own source or test changed after that access. The later access is recorded explicitly in `batch46-intel-peer-review.json`; it does not claim continued blindness after the inventory response.

## Validation record

Local and candidate CI results below are observed receipts. Final production registration and installation are tracked separately in PR #55.

| Gate | Recorded result | Evidence |
| --- | --- | --- |
| Author's provider typecheck | PASS | First `corepack pnpm --filter @hugr/cloudflare typecheck`, exit 0 |
| Author's full provider suite | PASS | First verbose suite: **514 tests / 32 files**; **62** new cases for this module; the pair adds 103 tests to the 411/30 baseline |
| Legacy and module integrity | PASS (recorded) | Pair handoff plus root integration; 6 module legacy files, 12 pair legacy files, 42 batch legacy files |
| Complete independent expected findings | PASS (recorded) | Frozen contract-derived pair and the independent recalculation receipt above |
| Independent implementation review | PASS (recorded) | /root/account_network46; `batch46-waf-landscape-independent-review.json`, SHA-256 `c7130814f022c565118cad4f7b0c020d6acaef7926d91fd94abdc281f053c671`; separate from root's full oracle recalculation |
| Canonical publication sizes | PASS | All five original full-suite size cases below, retaining every accepted observation |
| Root runtime typecheck | PASS | First `corepack pnpm --filter @hugr/mcp-runtime typecheck`, exit 0 |
| Isolated official-client runtime candidate | PASS | First candidate-only verbose run: **4 tests / 1 file**; discovery, complete scored/unscored parity in both text modes, invalid-input non-echo and rejection of candidate/legacy names from the 102-tool production registry |
| Combined provider Linux CI | PASS | **668 tests / 36 files** in [candidate Foundation 49006103504](https://github.com/gustavomhss/hugr_mcp/actions/runs/49006103504), attempt 1; exact candidate head/tree verified |
| Combined runtime Linux CI | PASS | **190 tests / 46 files** in the same candidate run; all 12 scored/unscored batch transport markers and the complete 102-tool unscored record verified |
| Final 108-tool registration and clean installation | Separate gate | [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55) records production promotion, the final CI run and clean-install/discovery/invocation evidence |
| Live provider permissions or effectiveness | N/A | Supplied bounded offline observations only |

The new module tests cover: Complete handwritten scored/unscored findings, all 31 reasons, exact millionth-point positive/negative/zero deltas, prior zero, nonpercentage values, explicit mismatched/unknown/reversed windows, unequal durations and gaps, missing-side unions, event boundaries and chronology, independent quality, strict tampering and complete serialization bounds.

Original provider typecheck log: `/workspace/scratch/fc043a014cd4/batch46-waf-landscape-logs/typecheck.first.log`, SHA-256 `09fdad31eb3e30bdf007551d029e2d988a78a1bac675815704a2229820e82084`. Original verbose provider log: `/workspace/scratch/fc043a014cd4/batch46-waf-landscape-logs/suite.first.log`, SHA-256 `272f09bee32594c806e8af0dffb9870287a6855b485006de6675571ffabb34ed`. The handoff records first attempts and no rerun to extract markers. The author preserved original logs; independent reviewers used read-only source/receipt checks without executing additional product tests.

Root's first runtime typecheck log is `/workspace/scratch/fc043a014cd4/batch46-runtime-typecheck-first.log`, SHA-256 `707da6ec11835f304c080ce7c44b78d2ee0fa912963d5fec3fdc12ef7133b9ad`. Its first candidate runtime log is `/workspace/scratch/fc043a014cd4/batch46-runtime-candidate-first.log`, SHA-256 `1e51a3715030c81474fcea958b78026371c50ccbac7e64a098b9740fdb3e9753`. These local receipts remain distinct from the candidate CI result and the separate 108-tool production gate recorded below.

## Original boundary marker

Original marker: `HUGR_RADAR_PERIOD_COMPARISON_BOUND`. The payload below is copied from the first full provider suite, using the maximum declared row counts and 48-character aliases. UTF-8 serialization sizes are neither token counts, latency measurements nor accuracy benchmarks.

```json
{
  "tool": "cf_radar_period_comparison_snapshot",
  "series": 2,
  "categoriesPerPeriod": 4,
  "categoryUnionDomain": 16,
  "events": 6,
  "aliasLength": 48,
  "inputBytes": 4440,
  "denseBytes": 13941,
  "degradedDenseBytes": 14324,
  "sparseBytes": 11532,
  "mixedBytes": 15969,
  "unscoredBytes": 11608,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

`providerCalls: 0` has the explicit basis `source_review_only`. The modules import strict schemas and pure shared report helpers; no instrumented network trace, provider efficacy or live result is claimed. Dense, degraded, sparse, mixed and fully unscored observations remain complete, including unfavorable size cases.

## Official-client transport measurements

The original `HUGR_CLOUDFLARE_FINAL_STDIO` and `HUGR_CLOUDFLARE_FINAL_UNSCORED` receipts compare the same complete canonical findings through JSON and Summary text modes:

| Measurement | UTF-8 bytes |
| --- | ---: |
| JSON MCP response, including text and structured copies | 24940 |
| Summary MCP response, with complete structured findings | 12222 |
| Canonical scored object | 11842 |
| Complete canonical unscored outer record, equal in both modes | 7321 |

The observed unscored receipt reports `findingsParity: true` and `textModes: 2`. The first error block remains compatible while the structured record carries full findings. Summary mode changes the text representation without removing structured observations. The 20,000-byte publication boundary applies to canonical records, not the duplicated JSON transport row.

## Candidate and promotion decision

The reviewed candidate retained **102 production-qualified tools**, with these six additions available only through isolated tests and their original live names rejected. Candidate Foundation passed all **18 jobs and 190 steps** on attempt 1, including the combined Cloudflare suite (**668/36**), runtime (**190/46**), Vercel (**607/37**) and Sentry (**969/26**). Its clean production installation invoked 102 scored and 102 unscored cases plus three distinction cases in both modes, with exact registry/evidence parity, an unrelated working directory, production dependencies only and 11 excluded live SDK clients.

The actual checkout `9488b1275daa5599f6dfabb07bb9082cff6ecbef` has ordered parents `e69c8946ef7f0b7e2bc69723da71470ffd1435c2` and `142a87dcfdabd0ae6e09930b8779767a56ab255e`, with the reviewed tree `7945ce6ac17176af33e4bc0886927138830cae8f`. Root checked eight complete critical job logs and all 18 batch measurement markers; root CI receipt SHA-256: `8a40c3eeffc9787f3a4df0b0989182af976d0a9488056a9b24430878ebace9cd`. The separate independent audit checks all 18 job logs and 17 checkout records before promotion.

Promotion adds the reviewed catalog entries, explicit factory registration, scored/unscored installation cases and production-discovery assertions. The **108-tool final registry, production installation, final CI and merge** are recorded separately in [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55). This qualification does not approve the preserved live collector, public distribution or pending designs.
