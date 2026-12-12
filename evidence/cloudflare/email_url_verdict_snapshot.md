# cf_email_url_verdict_snapshot

## Identity and operator question

- Existing catalog ID: `cloudflare/threat_triage`.
- MCP name: `cf_email_url_verdict_snapshot`; package export: `@hugr/cloudflare/email-url-verdict-snapshot`.
- Candidate scope: `offline_snapshot`, using `hugr/1` for scored findings and complete `hugr/unscored/1` findings when the denominator is absent.
- Reviewed module: [`packages/cloudflare/src/tools/tl_threat_triage/snapshot.ts`](../../packages/cloudflare/src/tools/tl_threat_triage/snapshot.ts); complete contract: [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_threat_triage/MIGRATION.md).
- Approved pre-implementation contract SHA-256: `cbe3428a7cb01e1489de12a7a42f394f6da25a1149957c5196bca81a366afb7c`.
- Verified candidate CI binding: head `142a87dcfdabd0ae6e09930b8779767a56ab255e`, tree `7945ce6ac17176af33e4bc0886927138830cae8f`.

Which URL references in supplied email findings resolve to identity-matched observations from caller-selected existing scans, and which observations supply a usable malicious flag?

## Semantics and limits

Let N = detectionRows and D = maliciousVerdicts + nonMaliciousVerdicts. The score is pct(maliciousVerdicts, D); numerical confidence/verdictCoverage is D / N. Reference resolution coverage is (matchedReferences + absentReferences) / N. Repeated URL references in distinct findings remain separate score units. D = 0 preserves complete unscored findings; empty rows have null coverage. Known false flags with a positive denominator produce a scored zero.

A known URL selects only the exact requested focal-account/URL tuple. Message, detection collection and returned-scan identities are checked separately. Missing lookups stay unknown under complete selection. Explicit scan absence remains distinct from omission. hasVerdicts=false supplies no usable verdict, including a retained conflicting malicious=true flag; null availability also cannot be replaced by a nonnull flag or an email label. A reported false scanner flag is retained as not_malicious without a safety conclusion.

Raw message disposition, finding labels, every unused or mismatched scan, reciprocal references, scan ages and signed scan-minus-message offsets survive scope blocks. The analyzer selects among observations already supplied by the caller and makes no newest-scan claim. Source quality can be partial at full verdict coverage. No scan is started, and no email severity, containment, bypass, scanner-accuracy or incident conclusion is inferred.

Bounds: **8 detection rows and 8 selected account/URL scan lookups; every repeated reference and unused lookup retained**; aliases are case-sensitive ASCII observation identifiers of 1–48 characters. Inputs are strict caller-supplied normalized observations. Their syntax does not attest authorization, anonymization, provider completeness or provenance. Every accepted raw field and the complete derived findings survive scored and unscored output; strict reconstruction recomputes order, relationships, counts, arithmetic, reasons and quality. No collector, credential access, live probe, expression execution, persistence, operational mutation or automatic remediation is introduced.

The canonical scored object and complete unscored outer record have an unchanged **20,000 UTF-8-byte** limit. Duplicated MCP text/structured transport is a different measurement and can exceed that limit without truncating canonical evidence.

## Frozen source and legacy preservation

The author's isolated pair handoff is `batch46-intel-handoff.json`, SHA-256 `e9c0c33e36a9aa543e02111af2f4a3849b83cc8bd1642860f1c1b456ec2a2c4c`, at commit `c5e4d4a0b3309653008ca5f695f2a6e9d702c07a` and tree `0a7f3d810b38c4cfca11a5d5cb45a54ef29f060b`. It contains **seven changed paths for the pair**: three files per module (`snapshot.ts`, `snapshot.test.ts`, `MIGRATION.md`) plus the Cloudflare manifest with two additive exports. This module's three frozen files are:

| File | Git blob | SHA-256 |
| --- | --- | --- |
| [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_threat_triage/MIGRATION.md) | `14c9b6ab76323a621c82f407c9cd0ea28640190d` | `83e85b284944b5ed06b5c321f55d8007d2e45222b6942abd04a027f98deb22fc` |
| [`snapshot.test.ts`](../../packages/cloudflare/src/tools/tl_threat_triage/snapshot.test.ts) | `922a77a7d617b824ccb2f73127c95a24953024ec` | `4fa7a2845e4e1e5ad6a9a9833f662dfb264e22093c74bb25d7b55a060c44b6d7` |
| [`snapshot.ts`](../../packages/cloudflare/src/tools/tl_threat_triage/snapshot.ts) | `1ae5657a6bfe833ddf3f51b4a97865769653e4a9` | `38f5de79e7225b367024c20bdac2688813e239516e0a50a7ef0f12245d9bb566` |

All **6 legacy files for this module** and **15 for the pair** retain their baseline bytes/blobs. Root's integration receipt preserves all 18 module files across the three handoffs and unions all six exports into the single manifest. The integrated manifest is therefore a deliberate union; per-module source/test/migration files keep their handoff identities. Root records **42 exact legacy files** across this batch. Dependencies, lockfile, workflows and the shared protocol were unchanged by these isolated module handoffs.

## Independent expected findings and review chronology

The batch contains six complete scored/unscored oracle pairs. Four pairs (Account, Network, Campaign and Email) were authored by `/root` directly from approved contracts before reading their analyzers. Two pairs (WAF and Radar) were authored by `/root/account_network46` after its own implementation handoff, without reading the WAF/Radar analyzers, and were then fully recalculated by `/root` before product-source reading. This tool's oracle author is `/root`; the frozen pair SHA-256 is `d2951502841aba7736d3714a441cf1171ec64b16d231468be9301c37b82ebe51`.

The independent review for this tool records **complete expected-findings recalculation and static implementation/test/migration review** by `/root/waf_landscape46` in `batch46-intel-peer-review.json`, SHA-256 `c5f50efafec56d955228d0cd59700dfe1bf1489035e861074aa444c40a6f93e3`. Independent expected-findings recalculation precedes that reviewer's first analyzer read. Implementation sources/tests were frozen before execution against the external runtime oracles. The complete literal contents of the [six scored and six unscored runtime fixtures](../../packages/runtime/test/cloudflare-final-cases.mjs) were frozen before root's source review. The final fixture SHA-256 is `f7510f5ae7f6f5f46d77b7c84a17b1affeae6515d761064aa404b7648c57534d`. The first local runtime gates used SHA-256 `26bdc799c80e09d1cacc6d1d5c4a9b2cfc92e36aab48c323c3ee0c21d87f133b`; afterward, precommit whitespace review removed exactly one terminal LF after the final semicolon. Literal/oracle content remained byte-identical, and no product rerun was needed. `batch46-fixture-whitespace-correction.json` records this formatting-only correction, SHA-256 `9651b04830cbedce95e26b2616fc8bd1a086a1a6668ff9ac6a822255c201c659`. No expected finding was obtained from analyzer output.

Chronology disclosure: after the WAF/Radar implementation commit/handoff and the separate Campaign/Email expected-review receipt had been frozen, an agent inventory response automatically exposed the Account/Network agent's WAF/Radar arithmetic summary to the WAF/Radar author. No own oracle file was opened and no own source or test changed after that access. The later access is recorded explicitly in `batch46-intel-peer-review.json`; it does not claim continued blindness after the inventory response.

## Validation record

Local and candidate CI results below are observed receipts. Final production registration and installation are tracked separately in PR #55.

| Gate | Recorded result | Evidence |
| --- | --- | --- |
| Author's provider typecheck | PASS | First `corepack pnpm --filter @hugr/cloudflare typecheck`, exit 0 |
| Author's full provider suite | PASS | First verbose suite: **501 tests / 32 files**; **50** new cases for this module; the pair adds 90 tests to the 411/30 baseline |
| Legacy and module integrity | PASS (recorded) | Pair handoff plus root integration; 6 module legacy files, 15 pair legacy files, 42 batch legacy files |
| Complete independent expected findings | PASS (recorded) | Frozen contract-derived pair and the independent recalculation receipt above |
| Independent implementation review | PASS (recorded) | /root/waf_landscape46; `batch46-intel-peer-review.json`, SHA-256 `c5f50efafec56d955228d0cd59700dfe1bf1489035e861074aa444c40a6f93e3` |
| Canonical publication sizes | PASS | All five original full-suite size cases below, retaining every accepted observation |
| Root runtime typecheck | PASS | First `corepack pnpm --filter @hugr/mcp-runtime typecheck`, exit 0 |
| Isolated official-client runtime candidate | PASS | First candidate-only verbose run: **4 tests / 1 file**; discovery, complete scored/unscored parity in both text modes, invalid-input non-echo and rejection of candidate/legacy names from the 102-tool production registry |
| Combined provider Linux CI | PASS | **668 tests / 36 files** in [candidate Foundation 49006103504](https://github.com/gustavomhss/hugr_mcp/actions/runs/49006103504), attempt 1; exact candidate head/tree verified |
| Combined runtime Linux CI | PASS | **190 tests / 46 files** in the same candidate run; all 12 scored/unscored batch transport markers and the complete 102-tool unscored record verified |
| Final 108-tool registration and clean installation | Separate gate | [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55) records production promotion, the final CI run and clean-install/discovery/invocation evidence |
| Live provider permissions or effectiveness | N/A | Supplied bounded offline observations only |

The new module tests cover: Every reference and verdict precedence branch, all nine availability/malicious flag combinations, explicit absence versus omission, requested versus returned identities, repeated URL rows, raw unused flags, independent email labels, partial known flags, signed chronology, strict invariants and findings tampering, and complete unscored parity.

Original provider typecheck log: `/workspace/scratch/fc043a014cd4/batch46-intel-typecheck.log`, SHA-256 `92f9aaf8a257f74414585b1648dafb10e2c5212a03cdb43033ef5bb1fe09329b`. Original verbose provider log: `/workspace/scratch/fc043a014cd4/batch46-intel-provider-suite.log`, SHA-256 `10f3aff12d512d3a8e92147b57279a0bdc0d63b5f097599320e204b779d63d79`. The handoff records first attempts and no rerun to extract markers. The author preserved original logs; independent reviewers used read-only source/receipt checks without executing additional product tests.

Root's first runtime typecheck log is `/workspace/scratch/fc043a014cd4/batch46-runtime-typecheck-first.log`, SHA-256 `707da6ec11835f304c080ce7c44b78d2ee0fa912963d5fec3fdc12ef7133b9ad`. Its first candidate runtime log is `/workspace/scratch/fc043a014cd4/batch46-runtime-candidate-first.log`, SHA-256 `1e51a3715030c81474fcea958b78026371c50ccbac7e64a098b9740fdb3e9753`. These local receipts remain distinct from the candidate CI result and the separate 108-tool production gate recorded below.

## Original boundary marker

Original marker: `HUGR_EMAIL_URL_VERDICT_BOUND`. The payload below is copied from the first full provider suite, using the maximum declared row counts and 48-character aliases. UTF-8 serialization sizes are neither token counts, latency measurements nor accuracy benchmarks.

```json
{
  "tool": "cf_email_url_verdict_snapshot",
  "detections": 8,
  "scanLookups": 8,
  "aliasLength": 48,
  "inputBytes": 5898,
  "denseBytes": 12540,
  "degradedDenseBytes": 12850,
  "sparseBytes": 9109,
  "mixedBytes": 12821,
  "unscoredBytes": 9187,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

`providerCalls: 0` has the explicit basis `source_review_only`. The modules import strict schemas and pure shared report helpers; no instrumented network trace, provider efficacy or live result is claimed. Dense, degraded, sparse, mixed and fully unscored observations remain complete, including unfavorable size cases.

## Official-client transport measurements

The original `HUGR_CLOUDFLARE_FINAL_STDIO` and `HUGR_CLOUDFLARE_FINAL_UNSCORED` receipts compare the same complete canonical findings through JSON and Summary text modes:

| Measurement | UTF-8 bytes |
| --- | ---: |
| JSON MCP response, including text and structured copies | 18620 |
| Summary MCP response, with complete structured findings | 9229 |
| Canonical scored object | 8837 |
| Complete canonical unscored outer record, equal in both modes | 5216 |

The observed unscored receipt reports `findingsParity: true` and `textModes: 2`. The first error block remains compatible while the structured record carries full findings. Summary mode changes the text representation without removing structured observations. The 20,000-byte publication boundary applies to canonical records, not the duplicated JSON transport row.

## Candidate and promotion decision

The reviewed candidate retained **102 production-qualified tools**, with these six additions available only through isolated tests and their original live names rejected. Candidate Foundation passed all **18 jobs and 190 steps** on attempt 1, including the combined Cloudflare suite (**668/36**), runtime (**190/46**), Vercel (**607/37**) and Sentry (**969/26**). Its clean production installation invoked 102 scored and 102 unscored cases plus three distinction cases in both modes, with exact registry/evidence parity, an unrelated working directory, production dependencies only and 11 excluded live SDK clients.

The actual checkout `9488b1275daa5599f6dfabb07bb9082cff6ecbef` has ordered parents `e69c8946ef7f0b7e2bc69723da71470ffd1435c2` and `142a87dcfdabd0ae6e09930b8779767a56ab255e`, with the reviewed tree `7945ce6ac17176af33e4bc0886927138830cae8f`. Root checked eight complete critical job logs and all 18 batch measurement markers; root CI receipt SHA-256: `8a40c3eeffc9787f3a4df0b0989182af976d0a9488056a9b24430878ebace9cd`. The separate independent audit checks all 18 job logs and 17 checkout records before promotion.

Promotion adds the reviewed catalog entries, explicit factory registration, scored/unscored installation cases and production-discovery assertions. The **108-tool final registry, production installation, final CI and merge** are recorded separately in [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55). This qualification does not approve the preserved live collector, public distribution or pending designs.
