# cf_account_actor_reference_snapshot

## Identity and operator question

- Existing catalog ID: `cloudflare/account_security_investigation`.
- MCP name: `cf_account_actor_reference_snapshot`; package export: `@hugr/cloudflare/account-actor-reference-snapshot`.
- Candidate scope: `offline_snapshot`, using `hugr/1` for scored findings and complete `hugr/unscored/1` findings when the denominator is absent.
- Reviewed module: [`packages/cloudflare/src/tools/tl_account_security_investigation/snapshot.ts`](../../packages/cloudflare/src/tools/tl_account_security_investigation/snapshot.ts); complete contract: [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_account_security_investigation/MIGRATION.md).
- Approved pre-implementation contract SHA-256: `ff52bd583205eaf9c8eb4b5208ea58c8509ecadad4ca1829585ac1d98a9fe6eb`.
- Verified candidate CI binding: head `142a87dcfdabd0ae6e09930b8779767a56ab255e`, tree `7945ce6ac17176af33e4bc0886927138830cae8f`.

Which explicit actor aliases on supplied audit rows occur in the supplied member or token inventory for the same account, and what independent action, timing, status and configured two-factor observations accompany those references?

## Semantics and limits

Let D = presentReferences + notObservedReferences and N = supplied auditEvents. The score is pct(presentReferences, D); numerical confidence/referenceComparisonCoverage is D / N. Other actors remain not_applicable and still count in the coverage denominator. With D = 0 the complete findings are unscored; an empty audit selection has null coverage, while a nonempty selection with no determinate reference has zero coverage. A nonzero D with no present reference is a scored zero.

Actor kind selects the member or token namespace. Exact nonnull actor aliases retain every matching inventory row and every reciprocal event index; duplicate actor values under distinct observation aliases are valid. Raw witnesses survive collection scope errors. Primary comparison admits a positive witness under partial selection, but bounded no-match requires the selected inventory to be complete, scope-matched and free of unknown join aliases. No unique authenticated attribution, authorization or compromise conclusion follows.

The requested audit interval is closed, including equal endpoints. Signed capture offsets, inside/outside/unknown time labels, action results, inventory status and true/false/null configured two-factor values remain independent of the reference comparison. Unused inventory gaps can make quality partial despite full numerical coverage. Complete, partial and unavailable selections remain distinct.

Bounds: **8 audit rows, 8 member rows and 8 token rows; raw audit/member and audit/token domains each at most 64 pairs**; aliases are case-sensitive ASCII observation identifiers of 1–48 characters. Inputs are strict caller-supplied normalized observations. Their syntax does not attest authorization, anonymization, provider completeness or provenance. Every accepted raw field and the complete derived findings survive scored and unscored output; strict reconstruction recomputes order, relationships, counts, arithmetic, reasons and quality. No collector, credential access, live probe, expression execution, persistence, operational mutation or automatic remediation is introduced.

The canonical scored object and complete unscored outer record have an unchanged **20,000 UTF-8-byte** limit. Duplicated MCP text/structured transport is a different measurement and can exceed that limit without truncating canonical evidence.

## Frozen source and legacy preservation

The author's isolated pair handoff is `batch46-account-network-handoff.json`, SHA-256 `56cc4655e808afe17b8f7f6e524ee22d1bf86ff9dcd464d8fc484d80520c3eeb`, at commit `3e241f444fff9eb277130db3a565db260868f430` and tree `bb3581b7763c5072a62f00f2c95f38be83296237`. It contains **seven changed paths for the pair**: three files per module (`snapshot.ts`, `snapshot.test.ts`, `MIGRATION.md`) plus the Cloudflare manifest with two additive exports. This module's three frozen files are:

| File | Git blob | SHA-256 |
| --- | --- | --- |
| [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_account_security_investigation/MIGRATION.md) | `716a7b32f75a96c797a5625e5b79341494d0644c` | `32b5482cebe85a15a397288a6a3c9f82873c770bc6ed9fa4f7254377a7056f78` |
| [`snapshot.test.ts`](../../packages/cloudflare/src/tools/tl_account_security_investigation/snapshot.test.ts) | `ed2c967f1b6547976aae6a2c9d4bbdecdcf91c39` | `51adfbaf1c44ff580cc99d74ce7bd0b5614798b1b7ff2a527f2587a373c18e47` |
| [`snapshot.ts`](../../packages/cloudflare/src/tools/tl_account_security_investigation/snapshot.ts) | `b1ff444eab45d3f90669f30bda8b5f16b808eb4b` | `ba5766f433b029b10e3f0dd5622c7efd84eeb087133a3fdaf46384adf75f9a7e` |

All **6 legacy files for this module** and **15 for the pair** retain their baseline bytes/blobs. Root's integration receipt preserves all 18 module files across the three handoffs and unions all six exports into the single manifest. The integrated manifest is therefore a deliberate union; per-module source/test/migration files keep their handoff identities. Root records **42 exact legacy files** across this batch. Dependencies, lockfile, workflows and the shared protocol were unchanged by these isolated module handoffs.

## Independent expected findings and review chronology

The batch contains six complete scored/unscored oracle pairs. Four pairs (Account, Network, Campaign and Email) were authored by `/root` directly from approved contracts before reading their analyzers. Two pairs (WAF and Radar) were authored by `/root/account_network46` after its own implementation handoff, without reading the WAF/Radar analyzers, and were then fully recalculated by `/root` before product-source reading. This tool's oracle author is `/root`; the frozen pair SHA-256 is `fa42adf89378b9610ecd2ca1b880fc6dfd6e5602f919725e981f3ffa11530810`.

The independent review for this tool records **complete expected-findings recalculation and static implementation/test/migration review** by `/root/intel46` in `batch46-account-network-independent-review.json`, SHA-256 `416e446effc806ee5962a76009ee2ea632ad09d3a59bdc3f2e45ea770010691f`. Independent expected-findings recalculation precedes that reviewer's first analyzer read. Implementation sources/tests were frozen before execution against the external runtime oracles. The complete literal contents of the [six scored and six unscored runtime fixtures](../../packages/runtime/test/cloudflare-final-cases.mjs) were frozen before root's source review. The final fixture SHA-256 is `f7510f5ae7f6f5f46d77b7c84a17b1affeae6515d761064aa404b7648c57534d`. The first local runtime gates used SHA-256 `26bdc799c80e09d1cacc6d1d5c4a9b2cfc92e36aab48c323c3ee0c21d87f133b`; afterward, precommit whitespace review removed exactly one terminal LF after the final semicolon. Literal/oracle content remained byte-identical, and no product rerun was needed. `batch46-fixture-whitespace-correction.json` records this formatting-only correction, SHA-256 `9651b04830cbedce95e26b2616fc8bd1a086a1a6668ff9ac6a822255c201c659`. No expected finding was obtained from analyzer output.

Chronology disclosure: after the WAF/Radar implementation commit/handoff and the separate Campaign/Email expected-review receipt had been frozen, an agent inventory response automatically exposed the Account/Network agent's WAF/Radar arithmetic summary to the WAF/Radar author. No own oracle file was opened and no own source or test changed after that access. The later access is recorded explicitly in `batch46-intel-peer-review.json`; it does not claim continued blindness after the inventory response.

## Validation record

Local and candidate CI results below are observed receipts. Final production registration and installation are tracked separately in PR #55.

| Gate | Recorded result | Evidence |
| --- | --- | --- |
| Author's provider typecheck | PASS | First `corepack pnpm --filter @hugr/cloudflare typecheck`, exit 0 |
| Author's full provider suite | PASS | First verbose suite: **475 tests / 32 files**; **32** new cases for this module; the pair adds 64 tests to the 411/30 baseline |
| Legacy and module integrity | PASS (recorded) | Pair handoff plus root integration; 6 module legacy files, 15 pair legacy files, 42 batch legacy files |
| Complete independent expected findings | PASS (recorded) | Frozen contract-derived pair and the independent recalculation receipt above |
| Independent implementation review | PASS (recorded) | /root/intel46; `batch46-account-network-independent-review.json`, SHA-256 `416e446effc806ee5962a76009ee2ea632ad09d3a59bdc3f2e45ea770010691f` |
| Canonical publication sizes | PASS | All five original full-suite size cases below, retaining every accepted observation |
| Root runtime typecheck | PASS | First `corepack pnpm --filter @hugr/mcp-runtime typecheck`, exit 0 |
| Isolated official-client runtime candidate | PASS | First candidate-only verbose run: **4 tests / 1 file**; discovery, complete scored/unscored parity in both text modes, invalid-input non-echo and rejection of candidate/legacy names from the 102-tool production registry |
| Combined provider Linux CI | PASS | **668 tests / 36 files** in [candidate Foundation 49006103504](https://github.com/gustavomhss/hugr_mcp/actions/runs/49006103504), attempt 1; exact candidate head/tree verified |
| Combined runtime Linux CI | PASS | **190 tests / 46 files** in the same candidate run; all 12 scored/unscored batch transport markers and the complete 102-tool unscored record verified |
| Final 108-tool registration and clean installation | Separate gate | [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55) records production promotion, the final CI run and clean-install/discovery/invocation evidence |
| Live provider permissions or effectiveness | N/A | Supplied bounded offline observations only |

The new module tests cover: Namespace and case separation, duplicate actor witnesses, every precedence branch, bounded negatives and partial positives, unavailable invariants, independent action/status/two-factor/time context, closed interval endpoints, future timestamps, false/null distinctions, canonical ordering, reciprocal indexes, tamper rejection and full unscored evidence.

Original provider typecheck log: `/workspace/scratch/fc043a014cd4/batch46-account-network-typecheck-first.log`, SHA-256 `f7e65a88f22f5b0ca4177c582e886f3965495f4f81b7aa5b446b52ec924d6fb4`. Original verbose provider log: `/workspace/scratch/fc043a014cd4/batch46-account-network-suite-first.log`, SHA-256 `7277699a358573b64b910589888df507c4d65ad81d08221cf2ae3b38f79dbcad`. The handoff records first attempts and no rerun to extract markers. The author preserved original logs; independent reviewers used read-only source/receipt checks without executing additional product tests.

Root's first runtime typecheck log is `/workspace/scratch/fc043a014cd4/batch46-runtime-typecheck-first.log`, SHA-256 `707da6ec11835f304c080ce7c44b78d2ee0fa912963d5fec3fdc12ef7133b9ad`. Its first candidate runtime log is `/workspace/scratch/fc043a014cd4/batch46-runtime-candidate-first.log`, SHA-256 `1e51a3715030c81474fcea958b78026371c50ccbac7e64a098b9740fdb3e9753`. These local receipts remain distinct from the candidate CI result and the separate 108-tool production gate recorded below.

## Original boundary marker

Original marker: `HUGR_ACCOUNT_ACTOR_REFERENCE_BOUND`. The payload below is copied from the first full provider suite, using the maximum declared row counts and 48-character aliases. UTF-8 serialization sizes are neither token counts, latency measurements nor accuracy benchmarks.

```json
{
  "tool": "cf_account_actor_reference_snapshot",
  "audits": 8,
  "members": 8,
  "tokens": 8,
  "memberPairDomain": 64,
  "tokenPairDomain": 64,
  "aliasLength": 48,
  "inputBytes": 5111,
  "denseBytes": 11734,
  "degradedDenseBytes": 12048,
  "sparseBytes": 11599,
  "mixedBytes": 11871,
  "unscoredBytes": 8006,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

`providerCalls: 0` has the explicit basis `source_review_only`. The modules import strict schemas and pure shared report helpers; no instrumented network trace, provider efficacy or live result is claimed. Dense, degraded, sparse, mixed and fully unscored observations remain complete, including unfavorable size cases.

## Official-client transport measurements

The original `HUGR_CLOUDFLARE_FINAL_STDIO` and `HUGR_CLOUDFLARE_FINAL_UNSCORED` receipts compare the same complete canonical findings through JSON and Summary text modes:

| Measurement | UTF-8 bytes |
| --- | ---: |
| JSON MCP response, including text and structured copies | 16158 |
| Summary MCP response, with complete structured findings | 8052 |
| Canonical scored object | 7679 |
| Complete canonical unscored outer record, equal in both modes | 3702 |

The observed unscored receipt reports `findingsParity: true` and `textModes: 2`. The first error block remains compatible while the structured record carries full findings. Summary mode changes the text representation without removing structured observations. The 20,000-byte publication boundary applies to canonical records, not the duplicated JSON transport row.

## Candidate and promotion decision

The reviewed candidate retained **102 production-qualified tools**, with these six additions available only through isolated tests and their original live names rejected. Candidate Foundation passed all **18 jobs and 190 steps** on attempt 1, including the combined Cloudflare suite (**668/36**), runtime (**190/46**), Vercel (**607/37**) and Sentry (**969/26**). Its clean production installation invoked 102 scored and 102 unscored cases plus three distinction cases in both modes, with exact registry/evidence parity, an unrelated working directory, production dependencies only and 11 excluded live SDK clients.

The actual checkout `9488b1275daa5599f6dfabb07bb9082cff6ecbef` has ordered parents `e69c8946ef7f0b7e2bc69723da71470ffd1435c2` and `142a87dcfdabd0ae6e09930b8779767a56ab255e`, with the reviewed tree `7945ce6ac17176af33e4bc0886927138830cae8f`. Root checked eight complete critical job logs and all 18 batch measurement markers; root CI receipt SHA-256: `8a40c3eeffc9787f3a4df0b0989182af976d0a9488056a9b24430878ebace9cd`. The separate independent audit checks all 18 job logs and 17 checkout records before promotion.

Promotion adds the reviewed catalog entries, explicit factory registration, scored/unscored installation cases and production-discovery assertions. The **108-tool final registry, production installation, final CI and merge** are recorded separately in [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55). This qualification does not approve the preserved live collector, public distribution or pending designs.
