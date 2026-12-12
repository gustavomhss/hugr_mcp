# Incident/rule associations — offline qualification

- Catalog ID: `sentry/incident_triage`.
- Explicit MCP name: `sentry_incident_rule_association_snapshot`.
- Scope: `offline_snapshot`; the preserved live handler remains unqualified.
- Analyzer and findings contract: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/dc7f6afe1d94bd313002418ff094606ff978e080/packages/sentry/src/tools/tl_incident_triage/snapshot.ts).
- Strict schemas: [snapshot.schemas.ts](https://github.com/gustavomhss/hugr_mcp/blob/dc7f6afe1d94bd313002418ff094606ff978e080/packages/sentry/src/tools/tl_incident_triage/snapshot.schemas.ts).
- Complete operator contract: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/dc7f6afe1d94bd313002418ff094606ff978e080/packages/sentry/src/tools/tl_incident_triage/MIGRATION.md).
- Local provider candidate (local commit): `29fc195a3454be13b51cbd215cb68ce7239a0502`.

## Operator question and bounded input

For explicitly selected incident aliases, which supplied incident-to-alert-rule chains have independently matched identities, which have explicit association gaps, and which remain unresolved? Keep selected-chain witnesses separate from raw rule references observed on unused or mismatched incident lookups.

The strict input accepts `scopeAlias`, `capturedAt`, literal basis `supplied_incident_rule_associations`, up to six selected incident aliases, six incident lookups and six rule lookups. Each source declares complete, partial or unavailable; unavailable collections must be empty. Source completeness does not establish an account-wide inventory or the absence of an omitted lookup. Aliases are 1–48 ASCII letters, digits, underscores or hyphens. Known times use shared integer epochs from 1 through 4,102,444,800.

Incident lookups retain requested alias, found/confirmed-absent/unknown outcome, returned alias, normalized status, nullable started/detected times and an explicit known/none/unknown rule reference. Rule lookups retain requested/returned identity, outcome, normalized status, nullable aggregate alias, nullable integer time window from zero through 525,600 minutes, and nullable finite threshold from −1,000,000,000 through 1,000,000,000. Found outcomes require returned identity. Nonfound outcomes require null/unknown metadata and cannot carry a returned object's context. Every object is strict, every field required, and source keys are unique within their own namespace.

No dedicated fields accept raw organization/incident/rule identifiers, titles, aggregate expressions, project/user details, URLs, payloads or credentials. An alias cannot prove authorization, anonymization or provenance. Failed, denied, omitted or unavailable lookups must not be normalized to confirmed absence.

## Evidence and decision semantics

Each selected incident joins only a lookup with its requested alias. A found incident advances to its explicit rule reference only when its returned identity matches. A found referenced rule must then independently match its own requested identity. Returned aliases never redirect selection to another row, and equal text across namespaces does not establish a reference. Explicit focus is honored for resolved, other and unknown statuses; no active-list filter runs.

The classifications are matched rule, confirmed-absent rule, confirmed-absent incident, explicit no-rule reference, or unresolved chain. Missing, unavailable, unknown and identity-mismatched outcomes retain their distinct resolution reasons. Each selection retains requested-lookup indexes even for unsuccessful lookups. Incident `rawRuleIndex` and rule `rawIncidentIndexes` retain all supplied raw references, including those from a mismatched or unused incident. They do not complete a selected chain. All rows and forward/reverse witnesses are sorted and retained.

Score is **confirmed-absent incidents plus confirmed-absent referenced rules plus explicit no-rule references / determinate selected chains × 100**, rounded to two decimals. Confidence is **determinate chains / all selected incident aliases**, without rounding. Metadata, raw references and unused records do not add a denominator. An empty selection has null coverage; a nonempty all-unresolved selection has zero coverage. Explicit association gaps do not establish rule error, deletion or an operational failure.

The literal scored MCP case retains six selections, six incident lookups and six rule lookups. One chain reaches a matched rule, one reaches a confirmed-absent rule, one has a confirmed-absent incident and one has an explicit no-rule reference. A mismatched incident and an omitted lookup remain unresolved. Three gaps among four determinate chains yield **score 75 and confidence 4/6**. A known rule referenced by the mismatched incident remains raw evidence, without attribution to that selected incident. Four distinct rule rows have raw incident witnesses; only two rule lookups are reached by selected chains.

In the complete unscored MCP case, all six selections become unresolved through a rule identity mismatch, an unknown rule, an unknown incident, an unknown rule reference, the existing incident mismatch and the omitted lookup. All twelve lookup observations survive, including the raw references, known statuses, zero window/threshold, negative threshold and unused metadata. A raw reference cannot rescue the missing selected-chain identity.

Signed started/detected offsets are retained separately relative to capture time, including future and inverted observations; they do not establish active duration, latency or valid chronology. Incomplete sources, unresolved selections, unknown outcomes, found identity mismatches or unknown found metadata degrade quality even on unused rows. Schema-required null/unknown fields on confirmed absence are not additional defects. Full chain confidence can coexist with degraded independent metadata. The findings schema reconstructs every source field, identity check, chain, raw reference, index, offset, count and percentage.

The original handler's active-list gate, unchecked incident and rule identities, noncritical-to-warning coercion, wall-clock duration and status-based threshold-breach explanation remain preserved and unqualified.

## Candidate identity and validation

The published candidate is [`dc7f6afe1d94bd313002418ff094606ff978e080`](https://github.com/gustavomhss/hugr_mcp/commit/dc7f6afe1d94bd313002418ff094606ff978e080), based on `1429ce899184b48ae2d4e06f89d90017f9fbc9ff`. Its tree `be5d8983968754e4f919f918210baf218b7180ad` matches the reviewed local candidate `04ea9b2c10c4fc05d96e89668f3eda2f730867f3` (local commit). Actual CI checkout merge `424a250237026c171ec12b7208f9b910467af84a` has the base and published candidate as ordered parents and the same tree.

[Candidate Foundation CI 48913348612](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612): **PASS, 18/18 jobs, attempt 1**. The root independently read the completed run metadata, all eighteen job conclusions, critical logs and the checkout Git object, verifying the head, ordered parents and exact reviewed tree. The [aggregate gate](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150435039912) reports PLAN, CORE, WORKSPACE and STANDALONE all successful.

| Gate | Recorded candidate result | Evidence boundary |
| --- | --- | --- |
| Frozen local dependencies and provider typecheck | PASS | Corepack pnpm 10.32.1; dependency versions and lockfile unchanged |
| Full local Sentry suite | **898 tests / 24 files PASS** | 70 new snapshot tests; preserved original regressions |
| [Provider CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434079988) | **898 tests / 24 files PASS**, typecheck PASS | Actual candidate checkout, including specified byte receipts |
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
| Full JSON MCP response | 20,460 |
| Summary MCP response | 10,225 |
| Identical scored structured content | 9,788 |
| Identical complete unscored structured content in both modes | 4,441 |

All unscored receipts report `findingsParity: true` and `textModes: 2`. Full MCP bytes include duplicate text and structured representations. The unchanged **20,000-byte limit applies to the canonical envelope or complete outer unscored object**, not to the full duplicated MCP response. Sentry's full response in this batch is 20,460 bytes while its canonical structured envelope is 9,788 bytes; neither text mode trims findings.

| Specified provider fixture | UTF-8 bytes |
| --- | ---: |
| Dense supplied input | 4,142 |
| Dense scored envelope | 11,864 |
| Mixed scored envelope with identity mismatches | 11,919 |
| Complete unscored outer record | 6,555 |

`HUGR_INCIDENT_RULE_ASSOCIATION_BOUND` measures six selections, six incident lookups and six rule lookups with 48-character aliases at report time `2026-01-01T00:00:00Z`. The dense case keeps all six selected and raw references to one rule. The unscored case retains all twelve lookups and all raw references after every incident's returned identity becomes mismatched.

## Scope decision and limits

No active-incident duration, severity escalation, threshold breach, rule correctness, deletion, incident cause, customer impact or service-health conclusion is established. No APIs, SDKs, credential access, provider discovery, file reads, persistence, publishing, escalation, commands or remediation are used.

The measurements above exercise specified bounded fixtures; they are not exhaustive mathematical maxima, token savings, model-utility comparisons or latency benchmarks. The canonical cap remains unchanged and excess fails explicitly. Provider-call absence is established by source review only; a `providerCalls: 0` marker with `source_review_only` is not instrumented network tracing. Live permissions, pagination, retries, rate limiting, network timeout and provider cancellation remain outside this qualification.

MIT, free, standalone and self-hosted operation is preserved. No dependency is introduced. See [PR #40](https://github.com/gustavomhss/hugr_mcp/pull/40) for the separate final registration and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This record does not claim a public runtime release or qualification of the preserved live handler.
