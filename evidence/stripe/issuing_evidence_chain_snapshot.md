# Issuing evidence chains — offline qualification

- Catalog ID: `stripe/transaction_dispute_evidence_chain`.
- Explicit MCP name: `stripe_issuing_evidence_chain_snapshot`.
- Scope: `offline_snapshot`; the preserved original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/61bc078604029a831922ed3486ad7cfdf186b93e/packages/stripe/src/tools/tl_transaction_dispute_evidence_chain/snapshot.ts).
- Full operator contract and preservation boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/61bc078604029a831922ed3486ad7cfdf186b93e/packages/stripe/src/tools/tl_transaction_dispute_evidence_chain/MIGRATION.md).
- Local provider candidate (local commit): `683c1babec2c86a4cac0369036673b4361542367`.

## Operator question and bounds

For selected supplied Issuing disputes, which explicit dispute-to-transaction and transaction-to-authorization references have matching lookup identities, which contain an observed reference gap or identity mismatch, and which remain unknown?

The strict normalized input accepts scope and capture time, the fixed basis `supplied_issuing_evidence_chain`, independent complete/partial/unavailable states, and at most eight selected disputes, eight transaction lookup observations and eight authorization lookup observations. It has no transaction-first entry or dispute-list query. Aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Capture and known creation timestamps use shared integer epoch seconds from 1 through 4,102,444,800.

Disputes have a unique alias, a transaction reference and nullable creation time. References are known with an alias, explicitly none, or unknown. Lookup identities are unique by requested alias within their own transaction or authorization namespace. Identical spelling across namespaces is allowed without implying a relationship. A found transaction carries a returned alias, authorization reference and nullable creation time; a found authorization carries a returned alias, nullable creation time and nullable boolean approval observation. Confirmed-absent and unknown lookup variants carry only their requested alias and result, without an allegedly observed returned identity or metadata. Unavailable collections must be empty while independently available collections remain intact.

## Evidence and decision semantics

Joins use exact requested identities. A found response is supported only when its returned identity equals the requested reference. A missing lookup remains unknown even under a complete declared collection. Explicit `none` references and confirmed-absent lookup results are known reference gaps, distinct from unknown observations and source unavailability.

Only an identity-matched transaction supplies the selected dispute's second reference. A mismatched transaction's authorization reference and timestamps stay in the retained lookup row, but cannot complete that dispute's chain or supply its cross-object timestamp deltas. Similarly, a mismatched authorization retains its own creation time and approval observation without supplying the chain's transaction-minus-authorization delta.

A chain is `gap_or_mismatch` when either link has an explicit gap or mismatch, `supported` when both links are supported, and otherwise `unknown`. A known first-link gap determines the chain even though the blocked second link remains visibly unknown. Score is gap-or-mismatch chains divided by supported plus gap-or-mismatch chains, multiplied by 100 and rounded to two decimals. Confidence is determinable chains divided by selected disputes. Each selected dispute counts once, even when several share a transaction or authorization. These are descriptive reference-evidence fractions, not financial risk, fraud probability, settlement, authorization success or legal outcome.

Every supplied row remains in canonical alias order. Disputes retain both link states/reasons and independent creation offsets. Known creation offsets are creation minus capture, including positive future offsets. Cross-object deltas are dispute minus identity-matched transaction creation and matched transaction minus matched authorization creation; independently unknown endpoints leave only their affected delta null. Chronology and approval observations never change the link classification or denominator.

Transaction rows retain every requesting dispute alias. Authorization rows retain both all supplied found transactions referencing the authorization request, including unused or mismatched records, and only those disputes that actually reached the request through a matched transaction. An unused lookup is one that no selected dispute requested. It can still carry raw references from other supplied records. Unknown timestamps, approval observations or references, including unused records, and incomplete source states degrade evidence quality without changing the chain denominator. Full chain confidence can coexist with metadata degradation and a zero confidence penalty. Findings validation reconstructs all source consistency, classifications, deltas, counts, reverse witnesses, ordering, quality and percentages.

The handwritten scored MCP fixture has two supported disputes sharing a transaction/authorization, one mismatched transaction with an untraversed decoy authorization, one explicitly absent authorization reference and one missing transaction lookup. Two gaps among four determinable chains yield score 50; four determinable among five selected yield confidence 0.8. Independent unused lookup metadata and false/null approval observations remain visible.

The handwritten unscored fixture has two unresolved disputes, one missing lookup and one unknown reference. All four transaction lookups and all three authorization lookups remain, including their timestamps, true/false/null approval observations and raw reverse references. The existing known mismatch in an unused lookup does not become a selected-chain gap. Nonempty unresolved selections have zero resolution coverage; empty selections have null coverage. Neither gets an invented zero score. Complete-empty, partial-empty and unavailable collections retain their distinct states.

The adapter opts into `hugr/unscored/1`: `isError: true`, the exact compatible first text block `{"error":"insufficient_evidence"}`, and complete typed findings in structured content plus the matching second JSON text block. JSON and Summary preserve identical unscored evidence. Invalid input remains `invalid_arguments`, without echoing input or manufacturing findings. The unchanged 20,000-byte canonical boundary fails explicitly rather than dropping rows or witnesses. Existing runtime admission, timeout and cooperative cancellation apply without an additional guarantee.

## Candidate validation and independent review

The published candidate is [`61bc078604029a831922ed3486ad7cfdf186b93e`](https://github.com/gustavomhss/hugr_mcp/commit/61bc078604029a831922ed3486ad7cfdf186b93e), based on `3b9fbc8b4fd4e7a2ec7f983cb5fac7a8479e0bb0`. Tree `53236faa9805bba48cf7978a70301155874e5cc4` matches locally reviewed candidate `7906982dcc360924192617458bee4a90ec450f54`. The verified CI checkout merge is `978017b40b9ea05f7899b2fdd5fbe46c192b7a03`, whose ordered parents are the base and published candidate and whose tree matches exactly.

[Candidate Foundation CI 48892252529](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529): **PASS, 18/18 jobs, attempt 1**, on Ubuntu **26.04** with Node **22.23.5**. The root independently verified the completed run, exact checkout merge, parents, tree and actual job logs.

- [Stripe job 150361726198](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726198): typecheck and **503/503 tests across 28 files PASS**. The provider bound markers match the local measurements below; original regressions remain intact.
- [Runtime job 150361726229](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726229): typecheck and **154/154 tests across 37 files PASS**. Official-client candidate tests exercise discovery, complete handwritten expected findings, JSON/Summary parity, full unscored retention, invalid-input rejection and production quarantine. Discovery activates the SDK output-schema validation.
- [Clean production-install job 150361552039](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361552039): **77 scored + 77 unscored fixtures + 3 distinctions PASS**, both text modes, findings parity, production dependencies only, unrelated working directory and 11 excluded live SDK clients. This is the previous 77-tool production baseline, not registration proof for the three additions.
- [Inventory job 150361551714](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361551714): **77 qualified out of 108 imported IDs**, with **13 tests PASS** in the candidate checkout.
- [Aggregate gate 150363067560](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150363067560): plan, core, workspace and standalone results all succeeded.

| Gate | Recorded result | Evidence and boundary |
| --- | --- | --- |
| Frozen dependencies and provider typecheck | PASS locally and in Linux CI | Corepack pnpm 10.32.1, unchanged frozen lockfile, provider candidate linked above |
| Original regressions and deterministic analysis | PASS locally and in Linux CI | 503 tests across 28 files, including 29 new snapshot tests; original live bodies and tests retained |
| Scoped live provider integration | N/A | Offline caller-supplied normalized evidence only; no provider or sandbox calls |
| Canonical findings and complete object-size limits | PASS locally and in Linux CI | Strict findings reconstruction, canonical preparation and measured fixtures below |
| Official SDK candidate transport | PASS | [Runtime job 150361726229](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726229), actual stdio with both text modes and complete literal findings |
| Independent review and data-handling limits | PASS | Provider and manual root cases reviewed by an independent Cloudflare implementer, separate from this provider's implementer; no blocking finding remained |
| Comparative latency/token/utility benchmark | NOT_RUN | Serialization receipts do not establish a comparable live baseline or model-quality improvement |

The root also reviewed all three analyzers and migration contracts and verified preservation through exact diff scopes and export-only manifest changes. Independent reviews covered the root candidate adapters and complete literal cases. The shared fixture file SHA-256 is `c9b71d0c08848b77506f93f4d6eb3ae624b98b4a710e6cee933235acde0bd2bd`. Original handlers, schemas, metadata, types, indexes, regression tests, dependency versions, lockfile and workflow remain unchanged by the candidate.

The candidate's production registry and clean-install receipt cover **77** tools. [PR #38](https://github.com/gustavomhss/hugr_mcp/pull/38) is the durable record for the separate catalog/registry promotion and final exact-head production-install gate covering **80** tools. Candidate proof does not substitute for that later registration gate.

## Serialization measurements

The source fixtures are [issuing-release-bgp-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/61bc078604029a831922ed3486ad7cfdf186b93e/packages/runtime/test/issuing-release-bgp-cases.mjs), with complete handwritten expected findings and no analyzer-generated oracle. Full MCP response bytes include text/structured duplication, while structured bytes measure one canonical record.

| Official MCP client measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 17,108 |
| Summary MCP response | 8,535 |
| Identical scored structured content | 8,142 |
| Identical unscored structured content in both modes | 3,033 |

The actual [runtime CI receipts](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726229) report `findingsParity: true` and `textModes: 2`. The client used the checked-in synthetic observations through actual stdio; no live provider access is implied.

| Provider fixture measurement | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality supplied input | 5,301 |
| Complete scored envelope with separate references | 15,408 |
| Complete scored envelope with dense witnesses and authorization mismatches | 15,553 |
| Complete unscored outer record | 10,722 |

The fixtures use eight disputes, eight transaction lookups and eight authorization lookups, 48-character aliases and scope, extreme accepted timestamps and fixed reporting time `2026-01-01T00:00:00Z`. The dense case retains all eight dispute witnesses and all eight raw transaction witnesses on the shared lookup. The unscored case retains all 24 rows and independent lookup metadata. `HUGR_ISSUING_EVIDENCE_CHAIN_BOUND` records these full-object sizes with `source_review_only` call basis.

These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count, latency benchmark or agent-utility comparison. The 20,000-byte canonical cap is unchanged, and oversize publication fails without trimming. Source review establishes zero provider calls; the `source_review_only` label is not instrumented network tracing. No superiority claim follows from serialized size.

## Scope decision and limits

The original live handler supports dispute-first and transaction-first entry, keeps only the newest of up to ten returned disputes, ignores the list's `has_more` in that choice and turns a failed dispute-list lookup into the same null dispute record later labeled `no_dispute_found`. It requires an authorization response before reporting, compares financial amounts, labels a transaction creation event as settlement and emits outcome guidance. This offline qualification preserves the original handler and regressions without endorsing those inferences or repairing the collector.

This candidate is distinct from aggregate dispute-amount reconciliation and payment-attempt-outcome tools. Its supported value is a bounded two-link reference audit. It accepts no financial amounts, merchant or cardholder information, dispute evidence text, card data or credentials as dedicated fields. No conclusion is made about payment settlement, fraud, liability, evidence quality, dispute victory or financial loss. Approval observations describe only the supplied field and are not a legal or financial outcome.

This is read-only local analysis of caller-supplied normalized evidence. It introduces no SDK or new dependency and performs no provider request, credential lookup, file read, account discovery, persistence, command execution or remediation. MIT, free, standalone and self-hosted operation is preserved. Alias syntax and declared completeness cannot establish anonymization, authorization, stable alias meanings or provenance. Live paging, denied access, retries, rate limits, network timeouts and provider cancellation remain outside this qualification.

Consult [PR #38](https://github.com/gustavomhss/hugr_mcp/pull/38) for the exact final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate record does not claim that candidate CI validated the later registration head or a public runtime release.
