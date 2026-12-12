# Sandbox command creation age — offline qualification

- Catalog ID: `vercel/sandbox_incident_inspector`.
- Explicit MCP name: `vercel_sandbox_command_age_snapshot`.
- Scope: `offline_snapshot`; the preserved live handler remains unqualified.
- Analyzer and findings contract: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/dc7f6afe1d94bd313002418ff094606ff978e080/packages/vercel/src/tools/tl_sandbox_incident_inspector/snapshot.ts).
- Complete operator contract: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/dc7f6afe1d94bd313002418ff094606ff978e080/packages/vercel/src/tools/tl_sandbox_incident_inspector/MIGRATION.md).
- Local provider candidate (local commit): `c991be8cf2d85eabcb990f07f245b607148af4ff`.

## Operator question and bounded input

Which supplied command observations satisfy reported running AND creation age above an explicit threshold, and which supplied sandbox lookup identities support their context? Creation age is a descriptive timestamp difference and is not execution duration, a hang diagnosis or a reason to terminate a command.

The strict input requires `scopeAlias`, integer epoch `capturedAt`, fixed basis `supplied_sandbox_command_age`, explicit integer `ageThresholdSeconds` from 1 through 86,400, up to six sandbox lookup observations and up to twelve command observations. Each collection declares complete, partial or unavailable; unavailable sources must be empty. Complete concerns the caller's supplied selection, not a full fleet or verified API traversal.

Sandbox rows retain unique requested alias, found/confirmed-absent/unknown outcome, returned alias, independent lifecycle label and nullable creation timestamp. Found results require returned identity; nonfound results require null identity/time and unknown status. Commands retain unique alias, explicit known/none/unknown sandbox reference, normalized lifecycle status, nullable creation epoch and nullable signed 32-bit exit code. Aliases have 1–48 ASCII letters, digits, underscores or hyphens; known epochs range from 1 through 4,102,444,800. Every field is required, with strict objects and no coercion or default threshold.

No dedicated field accepts command text, arguments, stdout, stderr, raw provider identifiers, URLs, credentials or personal data. Alias syntax cannot establish anonymization, source provenance or consistent authorization. A failed, denied, omitted or unavailable lookup cannot become confirmed absence.

## Predicate arithmetic and independent context

Each command keeps its signed creation offset relative to capture time. A known nonfuture creation time yields age `capturedAt - createdAt`, including a known zero. Future observations retain a positive offset with null age and unknown age comparison. A missing creation time remains a distinct missing state. Exact threshold equality is within threshold; only a strictly greater known age exceeds it.

Reported running is known true. Pending, completed, failed and canceled are known non-running. Other and unknown remain unknown. The three-valued AND respects known false components: non-running with a missing or future time is false; unknown status with a known within-threshold age is also false. Running with an old known age is true. The remaining unresolved combinations retain separate age/status reasons. Exit codes, sandbox status and identity context cannot supply a missing lifecycle component.

Sandbox context joins by requested alias and independently compares returned identity. None, unknown reference, omitted lookup, unavailable source, unknown lookup, confirmed absence and identity mismatch remain distinct. Forward and reverse indexes refer to the sorted supplied rows, even for unsuccessful identity resolution; unused lookup rows remain visible. Sandbox resolution does not gate the command predicate or denominator. The share therefore describes supplied command observations, not a verified-fleet rate.

Score is **commands with reported running and creation age above threshold / determinate supplied predicates × 100**, rounded to two decimals. Confidence is the exact **determinate predicates / all supplied commands** fraction. Empty command selections have null coverage; nonempty wholly unknown predicates have zero. A measured all-false selection can score zero, while a missing denominator produces a full unscored record.

The literal scored MCP fixture retains eight commands and five sandbox lookups. Two predicates are true, three false and three unresolved: **score 40 and confidence 5/8**. False cases include exact threshold equality, completed status with future time, and unknown status with a known age below threshold. Two commands share identity-matched sandbox context; other rows preserve identity mismatch, omitted/absent/unknown lookup and explicit none/unknown references. One unused sandbox retains a future creation timestamp.

The unscored MCP case retains all eight commands and five lookup rows while every predicate becomes unknown. Known old ages with unknown status, running with missing time, future timestamps, independent exit codes and all lookup witnesses remain visible. Neither known sandbox identity nor exit code substitutes for the missing status/age evidence.

Source quality includes metadata and context, independently of predicate coverage. Unknown lifecycle class, missing/future creation time, null exit code or unresolved sandbox context degrades command quality. Sandbox quality includes found identity matches, known status and known nonfuture creation time; unused mismatches, unknown outcomes and future observations also degrade it. Required placeholders on a confirmed-absent lookup are not extra defects. Full predicate confidence can coexist with partial metadata. The strict findings schema reconstructs ordering, identities, arithmetic, witnesses, counts, quality and score.

The preserved handler silently converts command-list failure into an empty list, accepts returned sandbox detail identity without validation, applies wall-clock ages and a fixed hanging label, and recommends termination or deletion without the new evidence distinctions. Those live behaviors remain unchanged and unqualified.

## Candidate identity and validation

The published candidate is [`dc7f6afe1d94bd313002418ff094606ff978e080`](https://github.com/gustavomhss/hugr_mcp/commit/dc7f6afe1d94bd313002418ff094606ff978e080), based on `1429ce899184b48ae2d4e06f89d90017f9fbc9ff`. Its tree `be5d8983968754e4f919f918210baf218b7180ad` matches the reviewed local candidate `04ea9b2c10c4fc05d96e89668f3eda2f730867f3` (local commit). Actual CI checkout merge `424a250237026c171ec12b7208f9b910467af84a` has the base and published candidate as ordered parents and the same tree.

[Candidate Foundation CI 48913348612](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612): **PASS, 18/18 jobs, attempt 1**. The root independently read the completed run metadata, all eighteen job conclusions, critical logs and the checkout Git object, verifying the head, ordered parents and exact reviewed tree. The [aggregate gate](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150435039912) reports PLAN, CORE, WORKSPACE and STANDALONE all successful.

| Gate | Recorded candidate result | Evidence boundary |
| --- | --- | --- |
| Frozen local dependencies and provider typecheck | PASS | Corepack pnpm 10.32.1; dependency versions and lockfile unchanged |
| Full local Vercel suite | **472 tests / 33 files PASS** | 25 new snapshot tests; preserved original regressions |
| [Provider CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434079960) | **472 tests / 33 files PASS**, typecheck PASS | Actual candidate checkout, including specified byte receipts |
| Local official-client candidate tests | **4/4 PASS**, runtime typecheck PASS | Complete literal findings, both text modes, unscored evidence, strict rejection and production quarantine |
| [Runtime CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434079949) | **162 tests / 39 files PASS**, typecheck PASS | Official SDK discovery/output-schema validation and actual subprocess transport |
| [Candidate production-only installation](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434039783) | **83 scored + 83 unscored + 3 distinction cases PASS** | Both text modes, complete evidence parity, unrelated CWD, production dependencies only, 11 excluded live SDK clients |
| [Candidate inventory](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434039801) | **83 qualified / 108 imported IDs**, 13 catalog tests PASS | The three new names remain isolated candidates at this stage |
| Independent provider and candidate runtime review | PASS | Review receipts retained in [PR #40](https://github.com/gustavomhss/hugr_mcp/pull/40) |
| Live provider integration and authorization | N/A | Caller-supplied offline observations only |
| Comparable live baseline, token, latency and model-utility benchmark | NOT_RUN | Byte serialization measurements establish none of these comparisons |

The published literal MCP fixture is [authorization-incident-sandbox-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/dc7f6afe1d94bd313002418ff094606ff978e080/packages/runtime/test/authorization-incident-sandbox-cases.mjs), SHA-256 `e4d6fcf93c04da6ce20a4a315ca2f1dc1167e77aba6f105bc7e40a79e9a71cc2`. Its literal expected data were authored in local commit `202dbe7bc8434b2ff46a96da44076c0a512bc805` before the root read analyzer derivations. The fixture does not calculate expected findings by invoking those analyzers. Source reviews and provider/runtime receipts are bound to the candidate content above.

Original live bodies, schemas, metadata, types, indexes, tests, dependencies, lockfile, shared protocol, runtime foundation and workflows remain preserved. The offline adapter opts into `hugr/unscored/1`: `isError: true`, the unchanged first text block `{"error":"insufficient_evidence"}`, complete typed structured evidence and a matching second JSON text block. JSON and Summary retain identical unscored evidence. Invalid input remains `invalid_arguments`, without input echo or invented findings. Runtime admission, timeout and cooperative cancellation behavior are unchanged.

The candidate installation proves the existing **83-tool** registry and isolated candidate compatibility. Promotion to **86 qualified / 108 imported IDs**, leaving **22 unqualified**, requires a separate exact-content final Foundation gate and **86 scored + 86 unscored + 3 distinction cases** in production-only installation. [PR #40](https://github.com/gustavomhss/hugr_mcp/pull/40) is the durable record for that later registration, final gate and merge/hygiene receipt. Those later results are not claimed by this candidate receipt.

## Serialization measurements

The local official-client candidate tests measured these bytes for the case described above. The [candidate runtime CI receipt](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434079949) matches these local values. All nine provider/runtime measurement markers were confirmed identical to their local receipts.

| Official MCP client result | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 18,218 |
| Summary MCP response | 9,079 |
| Identical scored structured content | 8,680 |
| Identical complete unscored structured content in both modes | 4,074 |

All unscored receipts report `findingsParity: true` and `textModes: 2`. Full MCP bytes include duplicate text and structured representations. The unchanged **20,000-byte limit applies to the canonical envelope or complete outer unscored object**, not to the full duplicated MCP response. Sentry's full response in this batch is 20,460 bytes while its canonical structured envelope is 9,788 bytes; neither text mode trims findings.

| Specified provider fixture | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality supplied input | 3,869 |
| Scored envelope with sparse references | 12,366 |
| Scored envelope with dense identity mismatches | 12,337 |
| Scored envelope with mixed predicates | 12,293 |
| Complete unscored outer record with known old times | 7,639 |
| Complete unscored outer record with unknown status and time | 7,531 |

`HUGR_SANDBOX_COMMAND_AGE_BOUND` measures six sandbox lookups and twelve commands with 48-character aliases at report time `2026-01-01T00:00:00Z`. Dense lookups retain every reverse witness despite identity mismatch. Mixed and unscored cases preserve all rows, independent exit codes and context, without trimming evidence.

## Scope decision and limits

No command hang, execution duration, orphaned sandbox, quota/resource usage, security incident, operational impact or cleanup eligibility is established. No provider calls, credential lookup, file access, persistence, sandbox execution, command generation, network probing, termination, deletion or remediation is performed.

The measurements above exercise specified bounded fixtures; they are not exhaustive mathematical maxima, token savings, model-utility comparisons or latency benchmarks. The canonical cap remains unchanged and excess fails explicitly. Provider-call absence is established by source review only; a `providerCalls: 0` marker with `source_review_only` is not instrumented network tracing. Live permissions, pagination, retries, rate limiting, network timeout and provider cancellation remain outside this qualification.

MIT, free, standalone and self-hosted operation is preserved. No dependency is introduced. See [PR #40](https://github.com/gustavomhss/hugr_mcp/pull/40) for the separate final registration and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This record does not claim a public runtime release or qualification of the preserved live handler.
