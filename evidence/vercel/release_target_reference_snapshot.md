# Release-target references — offline qualification

- Catalog ID: `vercel/canary_rollback_context`.
- Explicit MCP name: `vercel_release_target_reference_snapshot`.
- Scope: `offline_snapshot`; the preserved original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/61bc078604029a831922ed3486ad7cfdf186b93e/packages/vercel/src/tools/tl_canary_rollback_context/snapshot.ts).
- Full operator contract and preservation boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/61bc078604029a831922ed3486ad7cfdf186b93e/packages/vercel/src/tools/tl_canary_rollback_context/MIGRATION.md).
- Local provider candidate (local commit): `c4c48f162ae25f0245bd2e4d4e962d7537f6d57f`.

## Operator question and bounds

Which supplied stage and alias target references have supporting deployment identities, which have explicit reference gaps or returned-identity mismatches, and which remain unknown? Separately, does the supplied current-stage reference identify an observed stage, and what traffic value was actually supplied for it?

The strict input accepts scope and project aliases, capture time, the fixed basis `supplied_release_target_references`, nullable release-enabled and update-time metadata, a current-stage reference and three independently stateful collections. There are at most six stage rows, six alias rows and twelve deployment lookup observations. Aliases use 1–48 ASCII letters, digits, underscores or hyphens; known timestamps use shared integer epoch seconds from 1 through 4,102,444,800. Collections are complete, partial or unavailable; unavailable collections must be empty without erasing release metadata.

References are known with an alias, explicitly none, or unknown. Stages retain target reference, independently nullable traffic from zero through 100 and a normalized status. Alias observations retain target reference and nullable creation time. Deployment observations retain requested alias, found/confirmed-absent/unknown outcome, returned alias, normalized lifecycle status and creation time. A found lookup requires a returned alias; non-found outcomes require null returned identity, unknown status and null creation time. These mandatory placeholders on confirmed absence are not additional metadata defects.

Stage aliases, alias-record labels and deployment requests occupy separate namespaces. Identity is unique within each source family, while multiple selected references can share a deployment. Completeness describes the supplied selection, not verified project inventory or a guarantee that every referenced deployment was queried.

## Evidence and decision semantics

A known target joins only to a deployment's exact requested alias. The returned identity is then compared with the requested target, never used as an alternative lookup key. Explicit absent targets, confirmed-absent requested deployments and mismatched returned identities are `gap_or_mismatch`; matched returned identities are `supported`; unknown references, unknown lookup outcomes and omitted lookup observations remain `unknown`. Missing lookups do not become absent under complete collections.

Every stage and alias row counts once. The score is gap-or-mismatch references divided by determinate stage plus alias references, multiplied by 100 and rounded to two decimals. Confidence is determinate references divided by all selected stage plus alias rows. Findings retain the family-specific and total counts. Shared targets do not deduplicate those rows, and current-stage resolution never adds a scored reference. These are reference-evidence fractions, not failure rates, production routing, stability or rollback readiness.

Current-stage resolution uses only the stage namespace. An exact stage match preserves its actual supplied traffic, including known zero or null. A known stage omitted from a complete configuration becomes `not_in_supplied_configuration`; a partial omission is `observation_not_supplied`; unavailable stage evidence is `source_unavailable`. Explicit no-stage and unknown-stage references remain separate. Every nonmatching result retains null traffic. An alias with the same spelling, a target deployment or release-enabled false cannot manufacture a stage observation.

All source rows remain in canonical order, with forward deployment indexes and complete reverse stage/alias index arrays. Unused deployments retain their returned identities, lifecycle categories and creation timestamps. Identity support is independent of lifecycle status, including ready, building or error. Traffic values are never summed as if the supplied stages necessarily formed a simultaneous traffic partition. Known timestamps before or after capture do not establish freshness, stability or chronology.

Incomplete sources, unknown target references, unresolved current stage and unknown release, traffic, status or timestamp metadata degrade overall quality. Unknown metadata in unused deployments also remains relevant to quality but does not change reference coverage. Full confidence may coexist with partial quality and a zero confidence penalty. The strict findings schema reconstructs source consistency, ordering, exact joins, both witness directions, current-stage traffic, counts, quality and ratios.

The handwritten scored MCP case has three stage and three alias references. Two references share a supported deployment, one stage has a returned-identity mismatch, one alias has an explicitly absent target, one stage target is unknown and one alias lookup is missing. Two gaps among four determinate references yield score 50 and confidence 4/6. The known current stage is absent from the supplied complete stage configuration, so its separate result has null traffic. An unused deployment with unknown metadata remains retained.

The handwritten unscored case preserves one stage and two alias rows with unknown or missing target evidence, plus all three unused deployment observations. The current stage is independently `stage_observed` at index zero with traffic zero. Nonempty unresolved selections have zero coverage and null share; empty primary selections have null coverage. Complete-empty, partial-empty and unavailable collection states remain distinct, with no invented zero score or erased context.

The adapter opts into `hugr/unscored/1`: `isError: true`, the exact compatible first text block `{"error":"insufficient_evidence"}`, and complete typed findings in structured content plus the matching second JSON text block. JSON and Summary preserve identical unscored evidence. Invalid input remains `invalid_arguments`, without echoing input or manufacturing findings. The unchanged 20,000-byte canonical boundary fails explicitly rather than dropping rows or witnesses. Existing runtime admission, timeout and cooperative cancellation apply without an additional guarantee.

## Candidate validation and independent review

The published candidate is [`61bc078604029a831922ed3486ad7cfdf186b93e`](https://github.com/gustavomhss/hugr_mcp/commit/61bc078604029a831922ed3486ad7cfdf186b93e), based on `3b9fbc8b4fd4e7a2ec7f983cb5fac7a8479e0bb0`. Tree `53236faa9805bba48cf7978a70301155874e5cc4` matches locally reviewed candidate `7906982dcc360924192617458bee4a90ec450f54`. The verified CI checkout merge is `978017b40b9ea05f7899b2fdd5fbe46c192b7a03`, whose ordered parents are the base and published candidate and whose tree matches exactly.

[Candidate Foundation CI 48892252529](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529): **PASS, 18/18 jobs, attempt 1**, on Ubuntu **26.04** with Node **22.23.5**. The root independently verified the completed run, exact checkout merge, parents, tree and actual job logs.

- [Vercel job 150361726175](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726175): typecheck and **447/447 tests across 32 files PASS**. The provider bound markers match the local measurements below; original regressions remain intact.
- [Runtime job 150361726229](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726229): typecheck and **154/154 tests across 37 files PASS**. Official-client candidate tests exercise discovery, complete handwritten expected findings, JSON/Summary parity, full unscored retention, invalid-input rejection and production quarantine. Discovery activates the SDK output-schema validation.
- [Clean production-install job 150361552039](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361552039): **77 scored + 77 unscored fixtures + 3 distinctions PASS**, both text modes, findings parity, production dependencies only, unrelated working directory and 11 excluded live SDK clients. This is the previous 77-tool production baseline, not registration proof for the three additions.
- [Inventory job 150361551714](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361551714): **77 qualified out of 108 imported IDs**, with **13 tests PASS** in the candidate checkout.
- [Aggregate gate 150363067560](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150363067560): plan, core, workspace and standalone results all succeeded.

| Gate | Recorded result | Evidence and boundary |
| --- | --- | --- |
| Frozen dependencies and provider typecheck | PASS locally and in Linux CI | Corepack pnpm 10.32.1, unchanged frozen lockfile, provider candidate linked above |
| Original regressions and deterministic analysis | PASS locally and in Linux CI | 447 tests across 32 files; original live bodies and tests retained |
| Scoped live provider integration | N/A | Offline caller-supplied normalized evidence only; no provider or sandbox calls |
| Canonical findings and complete object-size limits | PASS locally and in Linux CI | Strict findings reconstruction, canonical preparation and measured fixtures below |
| Official SDK candidate transport | PASS | [Runtime job 150361726229](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726229), actual stdio with both text modes and complete literal findings |
| Independent review and data-handling limits | PASS | Provider and manual root cases reviewed by an independent Stripe implementer, separate from this provider's implementer; no blocking finding remained |
| Comparative latency/token/utility benchmark | NOT_RUN | Serialization receipts do not establish a comparable live baseline or model-quality improvement |

The root also reviewed all three analyzers and migration contracts and verified preservation through exact diff scopes and export-only manifest changes. Independent reviews covered the root candidate adapters and complete literal cases. The shared fixture file SHA-256 is `c9b71d0c08848b77506f93f4d6eb3ae624b98b4a710e6cee933235acde0bd2bd`. Original handlers, schemas, metadata, types, indexes, regression tests, dependency versions, lockfile and workflow remain unchanged by the candidate.

The candidate's production registry and clean-install receipt cover **77** tools. [PR #38](https://github.com/gustavomhss/hugr_mcp/pull/38) is the durable record for the separate catalog/registry promotion and final exact-head production-install gate covering **80** tools. Candidate proof does not substitute for that later registration gate.

## Serialization measurements

The source fixtures are [issuing-release-bgp-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/61bc078604029a831922ed3486ad7cfdf186b93e/packages/runtime/test/issuing-release-bgp-cases.mjs), with complete handwritten expected findings and no analyzer-generated oracle. Full MCP response bytes include text/structured duplication, while structured bytes measure one canonical record.

| Official MCP client measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 15,796 |
| Summary MCP response | 8,018 |
| Identical scored structured content | 7,568 |
| Identical unscored structured content in both modes | 2,057 |

The actual [runtime CI receipts](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726229) report `findingsParity: true` and `textModes: 2`. The client used the checked-in synthetic observations through actual stdio; no live provider access is implied.

| Provider fixture measurement | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality supplied input | 5,085 |
| Complete scored envelope with one determinate reference and unused lookups | 12,378 |
| Complete scored envelope with twelve determinate references | 12,357 |
| Complete unscored outer record | 7,325 |

The fixtures use six stages, six aliases and twelve deployments, 48-character aliases and scope/project labels, extreme accepted timestamps, fractional traffic and fixed reporting time `2026-01-01T00:00:00Z`. Both scored variants and the unscored record preserve all 24 rows and every reverse witness. `HUGR_RELEASE_TARGET_REFERENCE_BOUND` records the complete measurements with a source-review-only provider-call basis.

These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count, latency benchmark or agent-utility comparison. The 20,000-byte canonical cap is unchanged, and oversize publication fails without trimming. Source review establishes zero provider calls; the `source_review_only` label is not instrumented network tracing. No superiority claim follows from serialized size.

## Scope decision and limits

The legacy handler selects the newest custom alias as production, derives a supposed stable deployment from an earlier READY production-filtered entry and substitutes zero traffic when the current stage is not found. It then provides abort and alias-reassignment instructions. The offline contract does not endorse those heuristics, nominate a stable deployment or emit an operational action. Original collection, selection logic, schema and tests remain preserved and unqualified.

This is distinct from canary check evidence, release-flag comparisons and Edge Config fingerprints: it audits explicit references and returned identities. No real domains, URLs, provider identifiers, commit details, user information, deployment payloads or credentials have accepted dedicated fields. No production routing, deployment health, application impact, traffic share, rollback target or readiness conclusion follows from these supplied identity observations.

This is read-only local analysis of caller-supplied normalized evidence. It introduces no SDK or new dependency and performs no provider request, credential lookup, file read, account discovery, persistence, command execution or remediation. MIT, free, standalone and self-hosted operation is preserved. Alias syntax and declared completeness cannot establish anonymization, authorization, stable alias meanings or provenance. Live paging, denied access, retries, rate limits, network timeouts and provider cancellation remain outside this qualification.

Consult [PR #38](https://github.com/gustavomhss/hugr_mcp/pull/38) for the exact final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate record does not claim that candidate CI validated the later registration head or a public runtime release.
