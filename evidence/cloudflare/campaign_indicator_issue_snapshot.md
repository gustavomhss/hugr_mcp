# cf_campaign_indicator_issue_snapshot

## Identity and operator question

- Existing catalog ID: `cloudflare/campaign_ioc_investigation`.
- MCP name: `cf_campaign_indicator_issue_snapshot`; package export: `@hugr/cloudflare/campaign-indicator-issue-snapshot`.
- Candidate scope: `offline_snapshot`, using `hugr/1` for scored findings and complete `hugr/unscored/1` findings when the denominator is absent.
- Reviewed module: [`packages/cloudflare/src/tools/tl_campaign_ioc_investigation/snapshot.ts`](../../packages/cloudflare/src/tools/tl_campaign_ioc_investigation/snapshot.ts); complete contract: [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_campaign_ioc_investigation/MIGRATION.md).
- Approved pre-implementation contract SHA-256: `e1e8ca05733374b14bbb29be2802c16f2c6e6d3f86b6e5a79355dfffc895c98a`.
- Verified candidate CI binding: head `142a87dcfdabd0ae6e09930b8779767a56ab255e`, tree `7945ce6ac17176af33e4bc0886927138830cae8f`.

Which supplied indicator rows explicitly reference the selected dataset/event pair, and which of those rows have literal typed references in the supplied account issue observations?

## Semantics and limits

Let D = matchedIndicators + unmatchedIndicators and P = campaignReferencedIndicators + campaignUnknownIndicators. The score is pct(matchedIndicators, D); numerical confidence/associationCoverage is D / P, excluding raw definitely nonmember rows even when scope blocks their primary classification. Zero D produces full unscored findings. P = 0 produces null coverage; a nonzero P with no determinate association produces zero coverage. The units are indicator rows, including distinct rows with the same typed value.

Campaign membership uses an exact dataset/event tuple and each indicator's own reference-list state. A positive tuple remains explicit under partial reference selection; an omitted tuple is nonmember only under complete supplied references. Domain and address aliases select separate typed issue references. Explicit confirmed absence makes a raw pair false even when the indicator value is null; other unsupported or unknown combinations remain unresolved. The full raw true/unknown relation and its reciprocal indexes survive wrong scope and campaign exclusion.

A positive issue witness survives partial selection; a negative requires complete supplied issues and no unresolved pair. Independent severity/resolution labels and signed ages remain visible. Their nested counts are complete in findings.summary; decision.counts contains only the scalar summary fields required by hugr/1. Neither issue count nor severity substitutes for an indicator-row denominator. No exposure, attribution, ownership or compromise conclusion is asserted.

Bounds: **8 indicators, 4 dataset/event tuples per indicator, and 8 issues; complete raw pair domain at most 64**; aliases are case-sensitive ASCII observation identifiers of 1–48 characters. Inputs are strict caller-supplied normalized observations. Their syntax does not attest authorization, anonymization, provider completeness or provenance. Every accepted raw field and the complete derived findings survive scored and unscored output; strict reconstruction recomputes order, relationships, counts, arithmetic, reasons and quality. No collector, credential access, live probe, expression execution, persistence, operational mutation or automatic remediation is introduced.

The canonical scored object and complete unscored outer record have an unchanged **20,000 UTF-8-byte** limit. Duplicated MCP text/structured transport is a different measurement and can exceed that limit without truncating canonical evidence.

## Frozen source and legacy preservation

The author's isolated pair handoff is `batch46-intel-handoff.json`, SHA-256 `e9c0c33e36a9aa543e02111af2f4a3849b83cc8bd1642860f1c1b456ec2a2c4c`, at commit `c5e4d4a0b3309653008ca5f695f2a6e9d702c07a` and tree `0a7f3d810b38c4cfca11a5d5cb45a54ef29f060b`. It contains **seven changed paths for the pair**: three files per module (`snapshot.ts`, `snapshot.test.ts`, `MIGRATION.md`) plus the Cloudflare manifest with two additive exports. This module's three frozen files are:

| File | Git blob | SHA-256 |
| --- | --- | --- |
| [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_campaign_ioc_investigation/MIGRATION.md) | `b2da3f971ef8a43f28c8263913bdcd8842a5946d` | `25535537677ec5cc8eaf2b52f0341788bdb547f64a58f30281ac25e2919119a4` |
| [`snapshot.test.ts`](../../packages/cloudflare/src/tools/tl_campaign_ioc_investigation/snapshot.test.ts) | `3c4e057e371a04e08304a23c31052211bb0fd130` | `130aa9022ded04a2070546d3785036c2ed6684eba8c7accd02f0460db85989a7` |
| [`snapshot.ts`](../../packages/cloudflare/src/tools/tl_campaign_ioc_investigation/snapshot.ts) | `bd82719cf85b1205550c1146c9ff879dc8939a40` | `c60315892bb9c16a4161dae5b53b2b42ecaff24d46bdccc681e4732e577a3d32` |

All **9 legacy files for this module** and **15 for the pair** retain their baseline bytes/blobs. Root's integration receipt preserves all 18 module files across the three handoffs and unions all six exports into the single manifest. The integrated manifest is therefore a deliberate union; per-module source/test/migration files keep their handoff identities. Root records **42 exact legacy files** across this batch. Dependencies, lockfile, workflows and the shared protocol were unchanged by these isolated module handoffs.

## Independent expected findings and review chronology

The batch contains six complete scored/unscored oracle pairs. Four pairs (Account, Network, Campaign and Email) were authored by `/root` directly from approved contracts before reading their analyzers. Two pairs (WAF and Radar) were authored by `/root/account_network46` after its own implementation handoff, without reading the WAF/Radar analyzers, and were then fully recalculated by `/root` before product-source reading. This tool's oracle author is `/root`; the frozen pair SHA-256 is `aa900962072c98da70755d354e1ecf985b8c054906d133ef556fad418e688a9c`.

The independent review for this tool records **complete expected-findings recalculation and static implementation/test/migration review** by `/root/waf_landscape46` in `batch46-intel-peer-review.json`, SHA-256 `c5f50efafec56d955228d0cd59700dfe1bf1489035e861074aa444c40a6f93e3`. Independent expected-findings recalculation precedes that reviewer's first analyzer read. Implementation sources/tests were frozen before execution against the external runtime oracles. The complete literal contents of the [six scored and six unscored runtime fixtures](../../packages/runtime/test/cloudflare-final-cases.mjs) were frozen before root's source review. The final fixture SHA-256 is `f7510f5ae7f6f5f46d77b7c84a17b1affeae6515d761064aa404b7648c57534d`. The first local runtime gates used SHA-256 `26bdc799c80e09d1cacc6d1d5c4a9b2cfc92e36aab48c323c3ee0c21d87f133b`; afterward, precommit whitespace review removed exactly one terminal LF after the final semicolon. Literal/oracle content remained byte-identical, and no product rerun was needed. `batch46-fixture-whitespace-correction.json` records this formatting-only correction, SHA-256 `9651b04830cbedce95e26b2616fc8bd1a086a1a6668ff9ac6a822255c201c659`. No expected finding was obtained from analyzer output.

Chronology disclosure: after the WAF/Radar implementation commit/handoff and the separate Campaign/Email expected-review receipt had been frozen, an agent inventory response automatically exposed the Account/Network agent's WAF/Radar arithmetic summary to the WAF/Radar author. No own oracle file was opened and no own source or test changed after that access. The later access is recorded explicitly in `batch46-intel-peer-review.json`; it does not claim continued blindness after the inventory response.

## Validation record

Local and candidate CI results below are observed receipts. Final production registration and installation are tracked separately in PR #55.

| Gate | Recorded result | Evidence |
| --- | --- | --- |
| Author's provider typecheck | PASS | First `corepack pnpm --filter @hugr/cloudflare typecheck`, exit 0 |
| Author's full provider suite | PASS | First verbose suite: **501 tests / 32 files**; **40** new cases for this module; the pair adds 90 tests to the 411/30 baseline |
| Legacy and module integrity | PASS (recorded) | Pair handoff plus root integration; 9 module legacy files, 15 pair legacy files, 42 batch legacy files |
| Complete independent expected findings | PASS (recorded) | Frozen contract-derived pair and the independent recalculation receipt above |
| Independent implementation review | PASS (recorded) | /root/waf_landscape46; `batch46-intel-peer-review.json`, SHA-256 `c5f50efafec56d955228d0cd59700dfe1bf1489035e861074aa444c40a6f93e3` |
| Canonical publication sizes | PASS | All five original full-suite size cases below, retaining every accepted observation |
| Root runtime typecheck | PASS | First `corepack pnpm --filter @hugr/mcp-runtime typecheck`, exit 0 |
| Isolated official-client runtime candidate | PASS | First candidate-only verbose run: **4 tests / 1 file**; discovery, complete scored/unscored parity in both text modes, invalid-input non-echo and rejection of candidate/legacy names from the 102-tool production registry |
| Combined provider Linux CI | PASS | **668 tests / 36 files** in [candidate Foundation 49006103504](https://github.com/gustavomhss/hugr_mcp/actions/runs/49006103504), attempt 1; exact candidate head/tree verified |
| Combined runtime Linux CI | PASS | **190 tests / 46 files** in the same candidate run; all 12 scored/unscored batch transport markers and the complete 102-tool unscored record verified |
| Final 108-tool registration and clean installation | Separate gate | [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55) records production promotion, the final CI run and clean-install/discovery/invocation evidence |
| Live provider permissions or effectiveness | N/A | Supplied bounded offline observations only |

The new module tests cover: Exact tuple membership and per-indicator completeness, every association precedence branch, typed equality/inequality/absence/unknown pairs, reciprocal and complementary relationships, partial positive evidence, complete empty selection, duplicate values under distinct rows, source scope, signed times, strict tampering and all unscored observations.

Original provider typecheck log: `/workspace/scratch/fc043a014cd4/batch46-intel-typecheck.log`, SHA-256 `92f9aaf8a257f74414585b1648dafb10e2c5212a03cdb43033ef5bb1fe09329b`. Original verbose provider log: `/workspace/scratch/fc043a014cd4/batch46-intel-provider-suite.log`, SHA-256 `10f3aff12d512d3a8e92147b57279a0bdc0d63b5f097599320e204b779d63d79`. The handoff records first attempts and no rerun to extract markers. The author preserved original logs; independent reviewers used read-only source/receipt checks without executing additional product tests.

Root's first runtime typecheck log is `/workspace/scratch/fc043a014cd4/batch46-runtime-typecheck-first.log`, SHA-256 `707da6ec11835f304c080ce7c44b78d2ee0fa912963d5fec3fdc12ef7133b9ad`. Its first candidate runtime log is `/workspace/scratch/fc043a014cd4/batch46-runtime-candidate-first.log`, SHA-256 `1e51a3715030c81474fcea958b78026371c50ccbac7e64a098b9740fdb3e9753`. These local receipts remain distinct from the candidate CI result and the separate 108-tool production gate recorded below.

## Original boundary marker

Original marker: `HUGR_CAMPAIGN_INDICATOR_ISSUE_BOUND`. The payload below is copied from the first full provider suite, using the maximum declared row counts and 48-character aliases. UTF-8 serialization sizes are neither token counts, latency measurements nor accuracy benchmarks.

```json
{
  "tool": "cf_campaign_indicator_issue_snapshot",
  "indicators": 8,
  "eventReferencesPerIndicator": 4,
  "issues": 8,
  "pairDomain": 64,
  "aliasLength": 48,
  "inputBytes": 8968,
  "denseBytes": 15696,
  "degradedDenseBytes": 15984,
  "sparseBytes": 15540,
  "mixedBytes": 15786,
  "unscoredBytes": 12429,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

`providerCalls: 0` has the explicit basis `source_review_only`. The modules import strict schemas and pure shared report helpers; no instrumented network trace, provider efficacy or live result is claimed. Dense, degraded, sparse, mixed and fully unscored observations remain complete, including unfavorable size cases.

## Official-client transport measurements

The original `HUGR_CLOUDFLARE_FINAL_STDIO` and `HUGR_CLOUDFLARE_FINAL_UNSCORED` receipts compare the same complete canonical findings through JSON and Summary text modes:

| Measurement | UTF-8 bytes |
| --- | ---: |
| JSON MCP response, including text and structured copies | 15554 |
| Summary MCP response, with complete structured findings | 7767 |
| Canonical scored object | 7384 |
| Complete canonical unscored outer record, equal in both modes | 3914 |

The observed unscored receipt reports `findingsParity: true` and `textModes: 2`. The first error block remains compatible while the structured record carries full findings. Summary mode changes the text representation without removing structured observations. The 20,000-byte publication boundary applies to canonical records, not the duplicated JSON transport row.

## Candidate and promotion decision

The reviewed candidate retained **102 production-qualified tools**, with these six additions available only through isolated tests and their original live names rejected. Candidate Foundation passed all **18 jobs and 190 steps** on attempt 1, including the combined Cloudflare suite (**668/36**), runtime (**190/46**), Vercel (**607/37**) and Sentry (**969/26**). Its clean production installation invoked 102 scored and 102 unscored cases plus three distinction cases in both modes, with exact registry/evidence parity, an unrelated working directory, production dependencies only and 11 excluded live SDK clients.

The actual checkout `9488b1275daa5599f6dfabb07bb9082cff6ecbef` has ordered parents `e69c8946ef7f0b7e2bc69723da71470ffd1435c2` and `142a87dcfdabd0ae6e09930b8779767a56ab255e`, with the reviewed tree `7945ce6ac17176af33e4bc0886927138830cae8f`. Root checked eight complete critical job logs and all 18 batch measurement markers; root CI receipt SHA-256: `8a40c3eeffc9787f3a4df0b0989182af976d0a9488056a9b24430878ebace9cd`. The separate independent audit checks all 18 job logs and 17 checkout records before promotion.

Promotion adds the reviewed catalog entries, explicit factory registration, scored/unscored installation cases and production-discovery assertions. The **108-tool final registry, production installation, final CI and merge** are recorded separately in [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55). This qualification does not approve the preserved live collector, public distribution or pending designs.
