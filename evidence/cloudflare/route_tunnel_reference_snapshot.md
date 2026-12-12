# cf_route_tunnel_reference_snapshot

## Identity and operator question

- Existing catalog ID: `cloudflare/emergency_network_triage`.
- MCP name: `cf_route_tunnel_reference_snapshot`; package export: `@hugr/cloudflare/route-tunnel-reference-snapshot`.
- Candidate scope: `offline_snapshot`, using `hugr/1` for scored findings and complete `hugr/unscored/1` findings when the denominator is absent.
- Reviewed module: [`packages/cloudflare/src/tools/tl_emergency_network_triage/snapshot.ts`](../../packages/cloudflare/src/tools/tl_emergency_network_triage/snapshot.ts); complete contract: [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_emergency_network_triage/MIGRATION.md).
- Approved pre-implementation contract SHA-256: `8345348b02e6aa2b19a2cb4d5c9536181e18c590182c8353bd8f8292ad05f474`.
- Verified candidate CI binding: head `142a87dcfdabd0ae6e09930b8779767a56ab255e`, tree `7945ce6ac17176af33e4bc0886927138830cae8f`.

Which supplied static-route nexthop aliases literally reference at least one supplied tunnel endpoint after account-scope checks, and what independent tunnel and route configuration accompanies those references?

## Semantics and limits

Let D = presentReferences + notObservedReferences and N = supplied routes. The score is pct(presentReferences, D); numerical confidence/referenceComparisonCoverage is D / N. D = 0 produces complete unscored findings. Empty routes have null coverage; a nonempty entirely unresolved selection has zero coverage. A positive denominator with no present reference is a scored zero.

Each bounded route/tunnel pair retains all matching cloudflare/customer endpoint roles, in that order. A known match wins even when the other endpoint is unknown. A negative pair requires a known nexthop and two known unequal endpoint aliases; otherwise the pair is unresolved. Forward and reverse witnesses preserve the full positive/unknown domain, with negatives recoverable as its complement. Positive primary references survive partial selection; bounded no-match requires complete, scope-matched tunnels and no unresolved pair.

Health-check enabled=false is known configuration. Tunnel kind, prefix alias, priority and weight remain separate observations; known zero counts as known. Signed future capture offsets, unresolved endpoints and unreferenced tunnels remain visible. No effective route, forwarding, failover, reachability, delivery or tunnel-health conclusion is derived.

Bounds: **8 tunnels and 8 routes; 64 raw pairs, with both endpoint roles retained where equal**; aliases are case-sensitive ASCII observation identifiers of 1–48 characters. Inputs are strict caller-supplied normalized observations. Their syntax does not attest authorization, anonymization, provider completeness or provenance. Every accepted raw field and the complete derived findings survive scored and unscored output; strict reconstruction recomputes order, relationships, counts, arithmetic, reasons and quality. No collector, credential access, live probe, expression execution, persistence, operational mutation or automatic remediation is introduced.

The canonical scored object and complete unscored outer record have an unchanged **20,000 UTF-8-byte** limit. Duplicated MCP text/structured transport is a different measurement and can exceed that limit without truncating canonical evidence.

## Frozen source and legacy preservation

The author's isolated pair handoff is `batch46-account-network-handoff.json`, SHA-256 `56cc4655e808afe17b8f7f6e524ee22d1bf86ff9dcd464d8fc484d80520c3eeb`, at commit `3e241f444fff9eb277130db3a565db260868f430` and tree `bb3581b7763c5072a62f00f2c95f38be83296237`. It contains **seven changed paths for the pair**: three files per module (`snapshot.ts`, `snapshot.test.ts`, `MIGRATION.md`) plus the Cloudflare manifest with two additive exports. This module's three frozen files are:

| File | Git blob | SHA-256 |
| --- | --- | --- |
| [`MIGRATION.md`](../../packages/cloudflare/src/tools/tl_emergency_network_triage/MIGRATION.md) | `07ae4b46c66f6124400ae76814eb5421373d697c` | `bb76c239ab3d4372d5728591107d2b7bc0f26bfdd77d5e84e970c3bbfd2223fa` |
| [`snapshot.test.ts`](../../packages/cloudflare/src/tools/tl_emergency_network_triage/snapshot.test.ts) | `67f2b749641866bdfd6fbb0e4fe243443f748a89` | `e839ad342d942580da9cb65e1cbf1afe60a4f069c8b89020570639283b4a5936` |
| [`snapshot.ts`](../../packages/cloudflare/src/tools/tl_emergency_network_triage/snapshot.ts) | `ea8727e61187d37721caf92c3477ac8e58290a7e` | `a04f83be05356f49467d0c175ca72b99c7767e634aa2fe0f239361b557fcb711` |

All **9 legacy files for this module** and **15 for the pair** retain their baseline bytes/blobs. Root's integration receipt preserves all 18 module files across the three handoffs and unions all six exports into the single manifest. The integrated manifest is therefore a deliberate union; per-module source/test/migration files keep their handoff identities. Root records **42 exact legacy files** across this batch. Dependencies, lockfile, workflows and the shared protocol were unchanged by these isolated module handoffs.

## Independent expected findings and review chronology

The batch contains six complete scored/unscored oracle pairs. Four pairs (Account, Network, Campaign and Email) were authored by `/root` directly from approved contracts before reading their analyzers. Two pairs (WAF and Radar) were authored by `/root/account_network46` after its own implementation handoff, without reading the WAF/Radar analyzers, and were then fully recalculated by `/root` before product-source reading. This tool's oracle author is `/root`; the frozen pair SHA-256 is `585fcf30b5925e959bdf317eb0ebe6a7c8afc225f9218eac2f9871841dc45e17`.

The independent review for this tool records **complete expected-findings recalculation and static implementation/test/migration review** by `/root/intel46` in `batch46-account-network-independent-review.json`, SHA-256 `416e446effc806ee5962a76009ee2ea632ad09d3a59bdc3f2e45ea770010691f`. Independent expected-findings recalculation precedes that reviewer's first analyzer read. Implementation sources/tests were frozen before execution against the external runtime oracles. The complete literal contents of the [six scored and six unscored runtime fixtures](../../packages/runtime/test/cloudflare-final-cases.mjs) were frozen before root's source review. The final fixture SHA-256 is `f7510f5ae7f6f5f46d77b7c84a17b1affeae6515d761064aa404b7648c57534d`. The first local runtime gates used SHA-256 `26bdc799c80e09d1cacc6d1d5c4a9b2cfc92e36aab48c323c3ee0c21d87f133b`; afterward, precommit whitespace review removed exactly one terminal LF after the final semicolon. Literal/oracle content remained byte-identical, and no product rerun was needed. `batch46-fixture-whitespace-correction.json` records this formatting-only correction, SHA-256 `9651b04830cbedce95e26b2616fc8bd1a086a1a6668ff9ac6a822255c201c659`. No expected finding was obtained from analyzer output.

Chronology disclosure: after the WAF/Radar implementation commit/handoff and the separate Campaign/Email expected-review receipt had been frozen, an agent inventory response automatically exposed the Account/Network agent's WAF/Radar arithmetic summary to the WAF/Radar author. No own oracle file was opened and no own source or test changed after that access. The later access is recorded explicitly in `batch46-intel-peer-review.json`; it does not claim continued blindness after the inventory response.

## Validation record

Local and candidate CI results below are observed receipts. Final production registration and installation are tracked separately in PR #55.

| Gate | Recorded result | Evidence |
| --- | --- | --- |
| Author's provider typecheck | PASS | First `corepack pnpm --filter @hugr/cloudflare typecheck`, exit 0 |
| Author's full provider suite | PASS | First verbose suite: **475 tests / 32 files**; **32** new cases for this module; the pair adds 64 tests to the 411/30 baseline |
| Legacy and module integrity | PASS (recorded) | Pair handoff plus root integration; 9 module legacy files, 15 pair legacy files, 42 batch legacy files |
| Complete independent expected findings | PASS (recorded) | Frozen contract-derived pair and the independent recalculation receipt above |
| Independent implementation review | PASS (recorded) | /root/intel46; `batch46-account-network-independent-review.json`, SHA-256 `416e446effc806ee5962a76009ee2ea632ad09d3a59bdc3f2e45ea770010691f` |
| Canonical publication sizes | PASS | All five original full-suite size cases below, retaining every accepted observation |
| Root runtime typecheck | PASS | First `corepack pnpm --filter @hugr/mcp-runtime typecheck`, exit 0 |
| Isolated official-client runtime candidate | PASS | First candidate-only verbose run: **4 tests / 1 file**; discovery, complete scored/unscored parity in both text modes, invalid-input non-echo and rejection of candidate/legacy names from the 102-tool production registry |
| Combined provider Linux CI | PASS | **668 tests / 36 files** in [candidate Foundation 49006103504](https://github.com/gustavomhss/hugr_mcp/actions/runs/49006103504), attempt 1; exact candidate head/tree verified |
| Combined runtime Linux CI | PASS | **190 tests / 46 files** in the same candidate run; all 12 scored/unscored batch transport markers and the complete 102-tool unscored record verified |
| Final 108-tool registration and clean installation | Separate gate | [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55) records production promotion, the final CI run and clean-install/discovery/invocation evidence |
| Live provider permissions or effectiveness | N/A | Supplied bounded offline observations only |

The new module tests cover: Both endpoint roles, repeated witnesses, known-positive dominance, two-known-endpoint negatives, null versus known nexthop against complete emptiness, scope precedence, complete/partial/unavailable distinctions, canonical reciprocity, false/zero/null context, signed times, schema tampering and full unscored evidence.

Original provider typecheck log: `/workspace/scratch/fc043a014cd4/batch46-account-network-typecheck-first.log`, SHA-256 `f7e65a88f22f5b0ca4177c582e886f3965495f4f81b7aa5b446b52ec924d6fb4`. Original verbose provider log: `/workspace/scratch/fc043a014cd4/batch46-account-network-suite-first.log`, SHA-256 `7277699a358573b64b910589888df507c4d65ad81d08221cf2ae3b38f79dbcad`. The handoff records first attempts and no rerun to extract markers. The author preserved original logs; independent reviewers used read-only source/receipt checks without executing additional product tests.

Root's first runtime typecheck log is `/workspace/scratch/fc043a014cd4/batch46-runtime-typecheck-first.log`, SHA-256 `707da6ec11835f304c080ce7c44b78d2ee0fa912963d5fec3fdc12ef7133b9ad`. Its first candidate runtime log is `/workspace/scratch/fc043a014cd4/batch46-runtime-candidate-first.log`, SHA-256 `1e51a3715030c81474fcea958b78026371c50ccbac7e64a098b9740fdb3e9753`. These local receipts remain distinct from the candidate CI result and the separate 108-tool production gate recorded below.

## Original boundary marker

Original marker: `HUGR_ROUTE_TUNNEL_REFERENCE_BOUND`. The payload below is copied from the first full provider suite, using the maximum declared row counts and 48-character aliases. UTF-8 serialization sizes are neither token counts, latency measurements nor accuracy benchmarks.

```json
{
  "tool": "cf_route_tunnel_reference_snapshot",
  "tunnels": 8,
  "routes": 8,
  "pairDomain": 64,
  "endpointRoles": 2,
  "aliasLength": 48,
  "inputBytes": 4277,
  "denseBytes": 14044,
  "degradedDenseBytes": 14371,
  "sparseBytes": 9903,
  "mixedBytes": 11998,
  "unscoredBytes": 10528,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

`providerCalls: 0` has the explicit basis `source_review_only`. The modules import strict schemas and pure shared report helpers; no instrumented network trace, provider efficacy or live result is claimed. Dense, degraded, sparse, mixed and fully unscored observations remain complete, including unfavorable size cases.

## Official-client transport measurements

The original `HUGR_CLOUDFLARE_FINAL_STDIO` and `HUGR_CLOUDFLARE_FINAL_UNSCORED` receipts compare the same complete canonical findings through JSON and Summary text modes:

| Measurement | UTF-8 bytes |
| --- | ---: |
| JSON MCP response, including text and structured copies | 13598 |
| Summary MCP response, with complete structured findings | 6872 |
| Canonical scored object | 6488 |
| Complete canonical unscored outer record, equal in both modes | 2729 |

The observed unscored receipt reports `findingsParity: true` and `textModes: 2`. The first error block remains compatible while the structured record carries full findings. Summary mode changes the text representation without removing structured observations. The 20,000-byte publication boundary applies to canonical records, not the duplicated JSON transport row.

## Candidate and promotion decision

The reviewed candidate retained **102 production-qualified tools**, with these six additions available only through isolated tests and their original live names rejected. Candidate Foundation passed all **18 jobs and 190 steps** on attempt 1, including the combined Cloudflare suite (**668/36**), runtime (**190/46**), Vercel (**607/37**) and Sentry (**969/26**). Its clean production installation invoked 102 scored and 102 unscored cases plus three distinction cases in both modes, with exact registry/evidence parity, an unrelated working directory, production dependencies only and 11 excluded live SDK clients.

The actual checkout `9488b1275daa5599f6dfabb07bb9082cff6ecbef` has ordered parents `e69c8946ef7f0b7e2bc69723da71470ffd1435c2` and `142a87dcfdabd0ae6e09930b8779767a56ab255e`, with the reviewed tree `7945ce6ac17176af33e4bc0886927138830cae8f`. Root checked eight complete critical job logs and all 18 batch measurement markers; root CI receipt SHA-256: `8a40c3eeffc9787f3a4df0b0989182af976d0a9488056a9b24430878ebace9cd`. The separate independent audit checks all 18 job logs and 17 checkout records before promotion.

Promotion adds the reviewed catalog entries, explicit factory registration, scored/unscored installation cases and production-discovery assertions. The **108-tool final registry, production installation, final CI and merge** are recorded separately in [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55). This qualification does not approve the preserved live collector, public distribution or pending designs.
