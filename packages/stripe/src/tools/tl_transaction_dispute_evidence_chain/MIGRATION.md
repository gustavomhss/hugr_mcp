# Issuing evidence chain — bounded offline qualification

The imported catalog ID is `stripe/transaction_dispute_evidence_chain`. The offline candidate is `stripe_issuing_evidence_chain_snapshot`, exported as `@hugr/stripe/issuing-evidence-chain-snapshot` with `IssuingEvidenceChainInput`, `IssuingEvidenceChainFindings` and `assessIssuingEvidenceChain`.

It answers: for these selected supplied disputes, which explicit dispute-to-transaction and transaction-to-authorization references are supported by matching lookup identities, which contain an observed reference gap or identity mismatch, and which remain unknown?

## Preserved source and narrower scope

The original live handler supports dispute-first and transaction-first entry. In transaction-first mode, it fetches up to ten disputes, keeps the newest returned dispute and ignores the list's `has_more` field. A failed dispute-list lookup leaves the same null dispute record as an empty result, which becomes `no_dispute_found`. It requires an authorization response before producing the report, compares dispute and authorization amounts, labels the transaction creation event as settlement, and emits financial and dispute-outcome hints. The imported handler, schema, meta, types, index and original regression tests remain unchanged and unqualified.

This snapshot accepts only caller-selected dispute observations and separately supplied transaction and authorization lookup observations. It does not list disputes, select the latest one, retrieve missing objects, compare amounts, infer settlement or evaluate legal evidence. It is distinct from the existing aggregate dispute-amount reconciliation and payment-attempt-outcome snapshots: its value is a bounded two-link reference audit with explicit query identity, failed traversal and complete reverse witnesses.

The contract is a local normalized evidence contract, not a claim about the current Stripe API's nullability or response shapes. The caller must normalize actual observations consistently. No official API schema, missing live collector capability or account-wide coverage is established by this analyzer.

## Strict input and source distinctions

`IssuingEvidenceChainInput` requires `scopeAlias`, `capturedAt`, the exact basis `supplied_issuing_evidence_chain`, three independent source states (`disputesState`, `transactionsState`, `authorizationsState`) and three arrays. Each array contains zero through eight rows. Source states are `complete`, `partial` or `unavailable`; an unavailable collection must be empty, without forcing the other collections to be empty.

Capture and creation timestamps use shared integer epoch seconds from 1 through 4,102,444,800. Unknown creation timestamps are explicit null. Aliases contain one through 48 ASCII letters, digits, underscores or hyphens. Dispute aliases are unique within the dispute collection; requested aliases are unique within each lookup collection. The three object namespaces are independent: identical spelling across them does not create a link. Different requests may report the same returned alias; their separate observations remain intact.

Every reference is a strict discriminated union:

| State | Accepted fields and meaning |
| --- | --- |
| `known` | `state` and `alias`; the caller observed this reference label |
| `none` | `state` only; the caller explicitly observed no reference |
| `unknown` | `state` only; the reference is not known |

A dispute requires `alias`, `transaction` reference and nullable `createdAt`. A transaction lookup requires `requestedAlias` and one of the following results. An authorization lookup has the same result states but its found metadata differs.

| Result | Transaction fields beyond request/result | Authorization fields beyond request/result |
| --- | --- | --- |
| `found` | `returnedAlias`, `authorization` reference, nullable `createdAt` | `returnedAlias`, nullable `createdAt`, nullable boolean `approved` |
| `confirmed_absent` | None | None |
| `unknown` | None | None |

Only a found result may carry a returned identity or observed object metadata. Confirmed absence is an explicit supplied lookup observation, not a conclusion from collection completeness. Missing lookup rows are always unknown, even when their collection is complete. Partial-empty, unavailable-empty and complete-empty collections retain their distinct states. An empty selected-dispute collection says nothing about other disputes or the available unused lookup records.

All objects are strict. Unsupported fields, cross-variant properties, duplicate selected/request identities, missing fields, invalid timestamps and over-limit arrays are rejected. There are no dedicated fields for raw provider IDs, card or customer details, merchant data, financial amounts, currency, evidence text, credentials or URLs. Alias syntax cannot establish anonymization or provenance; supplying safe aliases is the caller's responsibility.

## Exact joins and chain classification

Each selected dispute contributes two link results. Every link has `state`, `reason` and nullable `requestedAlias`.

| Observation | Link state | Reason |
| --- | --- | --- |
| Explicitly no reference | `gap_or_mismatch` | `reference_none` |
| Unknown reference | `unknown` | `reference_unknown` |
| Known reference without a lookup row | `unknown` | `lookup_missing` |
| Matching request with unknown lookup result | `unknown` | `lookup_unknown` |
| Matching request explicitly reports absence | `gap_or_mismatch` | `confirmed_absent` |
| Found lookup returns a different alias | `gap_or_mismatch` | `identity_mismatch` |
| Found lookup returns the requested alias | `supported` | `matched` |
| Transaction was not identity-matched, so its authorization reference cannot be traversed | `unknown` | `transaction_not_matched` |

The first link is keyed only by the dispute's known transaction reference and the transaction lookup's `requestedAlias`. A returned alias is evidence to compare, never an alternate lookup key. Only an identity-matched transaction may supply the second reference. In particular, a transaction identity mismatch does not allow following the mismatched record's authorization or attributing its timestamp to the selected dispute's chain. The raw reference and metadata remain preserved in the lookup row.

The second link uses the matched transaction's authorization reference and the authorization lookup's requested/returned identity comparison. An authorization identity mismatch remains a known gap while its creation time is excluded from the chain's cross-object timestamp delta. An `approved: false` observation does not create a link gap; a true observation does not establish settlement or any dispute outcome.

The chain is `gap_or_mismatch` if either link has an explicit gap or mismatch; otherwise it is `supported` only when both links are supported. Every other chain is `unknown`. A known first-link gap therefore determines a chain while its blocked second link remains visibly unknown. No guessed reference, collapsed failure state or timestamp heuristic completes a chain.

## Full retained findings and time observations

Findings retain the capture context and every accepted row, ordered by ASCII alias. Disputes additionally retain both link results, `classification`, `createdOffsetSeconds`, `disputeMinusTransactionSeconds` and `transactionMinusAuthorizationSeconds`.

`createdOffsetSeconds` is creation time minus capture time. Positive values after capture and negative values before capture are preserved; no age or freshness policy is imposed. The two cross-object deltas are dispute creation minus matched transaction creation, and matched transaction creation minus matched authorization creation. Missing timestamps or nonmatched endpoints produce null for that delta, while independent timestamps and other computable deltas remain available. Chronology does not affect reference classification.

Every lookup row retains `createdOffsetSeconds`, which is null for a non-found result or unknown creation time. Transactions add `requestedByDisputes`: all selected disputes whose known first reference requested that lookup, including requests with a mismatched response. Authorizations add two reverse witnesses:

- `referencedByTransactions` includes every supplied found transaction whose known authorization reference names this request. This includes unused and identity-mismatched transaction records.
- `requestedByDisputes` includes only disputes that reached this authorization request through an identity-matched transaction. A mismatched transaction's reference cannot populate this array.

These are sorted complete witness lists, not capped summaries. An unused lookup is one with an empty `requestedByDisputes` array. An authorization can therefore be unused for the selected chains while still retaining raw references from untraversed transactions. All unused records and their timestamps, references and approval observations remain in scored and unscored findings.

Counts explicitly retain selected disputes, both lookup totals, supported/gap/unknown chains, determinable chains, supported/gap/unknown results for each link and unused lookup totals. The strict findings schema reconstructs the source input and recomputes every link, timestamp delta, count, witness, row order, coverage value and score share. Fabricated classifications, inconsistent source states, forged traversal, reordered arrays and altered reverse witnesses are rejected.

## Score and evidence quality

`gapOrMismatchSharePercent` is **gap-or-mismatch chains / (supported + gap-or-mismatch chains) × 100**, rounded to two decimal places. The canonical decision score equals this descriptive reference-gap share. Unknown chains are excluded from its denominator; lookup counts, timestamps, approvals and unused rows never increase that denominator.

`coverage.chainResolutionFraction` is **determinable chains / selected disputes** and equals canonical confidence for scored results. An empty selection has null coverage; a nonempty all-unknown selection has zero coverage. This is a supplied-evidence resolution fraction, not calibrated probability, account coverage, financial risk or confidence in any provider outcome.

Evidence quality is partial if any collection is partial/unavailable, either link has an unknown result, or supplied metadata remains unknown. This includes unknown creation timestamps, unknown references and unknown approval observations in unused rows. Unknown fields do not change a known link's result or the chain denominator. Consequently, a fully determinable set can have confidence one with partial evidence quality and a zero confidence penalty. A blocked unknown second link after a known first-link gap remains partial while that chain still belongs to the determinable denominator.

If no chain is determinable, the analyzer returns `not_scored`, `insufficient_evidence` and the same complete typed findings. The runtime adapter can retain these findings in the existing `hugr/unscored/1` outer record and both text modes. No invented zero score or dropped lookup evidence is permitted. An empty complete selection can be unscored with complete evidence quality, independently of the existence of unused known lookup rows.

## Verification and publication boundary

The focused tests use independently hand-calculated full scored and unscored findings. They exercise shared objects, independent namespaces, requested versus returned identity, blocked traversal and decoy authorization rows, explicit gaps alongside unknown links, missing versus absent/unknown lookups, unused records, independent false/null approvals, partial and unavailable collections, signed timestamp extremes, strict variant and sensitive-field rejection, exact reconstruction, canonical order, input immutability and generation-clock independence.

The bound test uses all three collections at eight rows, aliases and scope at 48 characters, extreme timestamps, sparse and dense reference witnesses, and a nonempty unscored case retaining all lookup metadata. At the fixed reporting clock `2026-01-01T00:00:00Z`, the exercised input is **5,301 UTF-8 JSON bytes**, the complete scored envelope with separate references is **15,408 bytes**, the dense-witness scored envelope with authorization identity mismatches is **15,553 bytes**, and the complete unscored outer record is **10,722 bytes**. All 24 supplied rows and every witness are retained under the unchanged 20,000-byte cap. The test emits `HUGR_ISSUING_EVIDENCE_CHAIN_BOUND`. These are measurements of specified fixtures, not an exhaustive mathematical maximum or token-count measurement. No evidence trimming or output cap increase is introduced.

Local candidate verification on base `3b9fbc8b4fd4e7a2ec7f983cb5fac7a8479e0bb0` used corepack pnpm 10.32.1 with the unchanged frozen lockfile. Provider typecheck passed, and the complete Stripe suite passed **503 tests across 28 files**, including **29 new snapshot tests**. The full suite emitted the bound receipt above. The initial focused command could not start because the new worktree lacked installed dependencies; a frozen offline installation reused the local cache, after which the focused tests and the single complete provider run passed. No dependency version, imported source body or original regression test changed.

This pure analyzer performs no provider calls, credential lookup, file access, persistence or remediation. The provider-call assertion is based on source review, not an instrumented network trace. Pagination, provider permissions, retries, rate limits, network failures and cancellation are outside this offline contract. The shared runtime's existing admission and result boundary remain separate responsibilities.

Provider typecheck and the complete Stripe regression suite are candidate prerequisites. Official-client MCP proof, independent review, Linux candidate CI, explicit catalog/registry promotion, clean production-only installation and final exact-head CI are separate gates. This document does not qualify the preserved live handler, promote the candidate automatically or claim a public runtime release.
