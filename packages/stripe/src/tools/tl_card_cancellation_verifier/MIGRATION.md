# Card authorization evidence — bounded offline qualification

The preserved catalog ID is `stripe/card_cancellation_verifier`. The offline candidate is `stripe_card_authorization_evidence_snapshot`, exported as `@hugr/stripe/card-authorization-evidence-snapshot`. Its public API is `TOOL`, `CardAuthorizationEvidenceInput`, `CardAuthorizationEvidenceFindings` and `assessCardAuthorizationEvidence(raw, now)`.

## Operator question and preserved source

What current identity and status evidence was supplied for one explicitly designated card, which selected authorizations explicitly reference that card, which record pending or known nonpending status, and which observations remain unresolved?

The legacy handler retrieves a cardholder card list, a focal card detail, pending authorizations and recent authorization history. It derives `CLEARED` solely from the current card label `canceled` plus a zero-length pending array, and labels nonempty pending arrays as risk. It counts all returned pending-list records without inspecting each row's card reference or status, ignores the lists' `has_more` values and sums amount fields without currency separation. The card creation timestamp is available, but no cancellation timestamp is collected. The current label and creation time therefore do not establish historical blocking or post-cancellation authorization activity. Original handler, schema, metadata, types, index and regression tests remain unchanged and unqualified.

This candidate accepts one normalized card observation and an explicit selection of distinct authorization observations. It does not query a cardholder cohort, list history, select recent rows, concatenate pending/recent sources, deduplicate contradictory observations or repair the live collector. The supported value is exact focal-card attribution with independent status, metadata and bounded pending-presence evidence. This differs from aggregate payment-attempt outcomes and the Issuing dispute-to-transaction-to-authorization reference chain: this contract does not assess payment outcomes or trace disputes.

## Strict input and limits

Every input field is required. The context contains `scopeAlias`, `capturedAt`, exact basis `supplied_card_authorization_evidence`, `focalCardAlias`, `cardState`, `card`, `authorizationsState` and up to 16 `authorizations`. Source states are `complete`, `partial` or `unavailable`. Completeness is a caller declaration about this supplied selection, not verified account or card history, provider availability, paging completion or provenance.

All aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Authorization aliases must be unique within their selection. Card aliases and authorization aliases have independent namespaces: a matching authorization label is not itself a card reference. Known timestamps use shared integer epoch seconds from 1 through 4,102,444,800. Unknown creation timestamps are explicit null.

The card observation is a strict discriminated union:

| `result` | Additional fields |
| --- | --- |
| `found` | `returnedAlias`, `status`, nullable `createdAt` |
| `confirmed_absent` | None |
| `unknown` | None |

A found card status is `active`, `inactive`, `canceled`, `other` or `unknown`. Non-found results cannot carry an allegedly observed returned identity, status or creation time. An unavailable card source requires the unknown result without metadata. Confirmed absence is an explicit supplied lookup result; it is not inferred from a missing row. Its derived unknown-status/null-time placeholders are not additional metadata defects.

Each authorization requires `alias`, `cardRef`, `status`, nullable `createdAt` and nullable boolean `approved`. `cardRef` is exactly `{state: "known", alias}`, `{state: "none"}` or `{state: "unknown"}`. Explicitly absent references differ from unobserved membership. The authorization status is `pending`, `closed`, `reversed`, `other` or `unknown`. An unavailable authorization source must have an empty selection while independently supplied card metadata remains retained.

`other` means an observed status label different from the explicitly named labels in this normalized contract. These are local analytical categories, not a claim about all values or semantics of the current Stripe API. In particular, closed, reversed, other and approved do not establish financial settlement, successful authorization execution, loss or clearance. An approved value of false is known metadata, not missing data.

Unsupported properties, cross-variant fields, duplicate identities, excess cardinality, invalid timestamps, omitted fields and inconsistent unavailable states are rejected. No dedicated fields accept amounts, currencies, merchant/cardholder data, card numbers, last four digits, real provider IDs, cancellation reasons, raw payloads, URLs or credentials. Alias syntax cannot prove anonymization or correct provenance; callers must normalize authorized observations safely.

## Independent membership and status dimensions

The focal identity is the requested `focalCardAlias`. Authorizations join only through their explicit `cardRef`; the returned card identity is never an alternative focal key. The card observation resolves to matched, identity mismatch, confirmed absence or unknown. Only a matched found card supplies `cardEvidence.focalStatus` and its creation offset. Mismatched card metadata stays intact in `card` without being attributed to the focal card.

A mismatched, absent or unknown card observation does not block or reassign separately supplied authorization references. The analyzer preserves these independent observations without inventing a consistency, existence or historical-access conclusion.

Every authorization retains three separate derived dimensions:

| Dimension | Values and interpretation |
| --- | --- |
| `membership` | `focal_card`, `other_card`, `reference_none` or `unknown`, from the explicit card reference |
| `statusClass` | `pending`, `not_pending` or `unknown`; closed/reversed/other are known labels different from pending |
| `comparison` | Focal membership uses statusClass; unknown membership stays unknown; other-card and absent references are not applicable |

Each row also retains a precise reason, signed creation offset and `couldBeFocalPending`. This last flag is the conjunction of two compatible dimensions: membership must be focal or unknown, and status must be pending or unknown. A known other-card reference with unknown status cannot be focal pending. An unknown card reference with a known nonpending status cannot be pending, but still does not confirm membership. Therefore, it remains unknown for the selected focal-card comparison and its coverage denominator.

`cardEvidence.authorizationIndexes` retains every exact focal reference in the sorted authorization array, regardless of the current card lookup result or the authorization's status. It does not imply that the card exists now or that an authorization succeeded.

## Pending presence and denominators

`pendingPresence` describes a bounded question about the supplied selection and retains every positive and unresolved witness index:

| Evidence | State |
| --- | --- |
| Any authorization explicitly references the focal card and has known pending status | `observed_pending` |
| No positive; selection complete; no unresolved row jointly compatible with focal membership and pending status | `no_pending_in_supplied_set` |
| No positive and incomplete selection or at least one unresolved compatible row | `unknown` |

Positive evidence survives partial selection and unrelated unknown records. A negative requires both completeness and joint compatibility checks; partial or unavailable empty selections cannot establish it. The reasons distinguish missing selection coverage, unresolved pending candidates, both gaps, known positives and a bounded negative. `unresolvedIndexes` excludes already-known positives but is retained even when the aggregate state is positive.

A complete empty selection can report no pending row in that supplied set while remaining unscored. A complete selection containing only unknown-membership/nonpending rows can also exclude pending status without confirming any focal membership. These are bounded observations, never a global absence of pending authorizations, compliance clearance or cancellation proof.

The score and `pendingSharePercent` are **pending focal observations / (pending + known nonpending focal observations) × 100**, rounded to two decimal places. Unknown comparison rows and not-applicable rows do not enter the score denominator. There is no score if no focal row has a known status.

Confidence and `coverage.authorizationResolutionFraction` are **comparable focal observations / (all selected observations minus known other-card and explicitly absent card references)**. Unknown membership remains in this denominator even when its status is known nonpending. Thus known unrelated rows cannot inflate coverage, and known nonpending status cannot substitute for a missing identity relationship. An empty eligible denominator has null coverage; a nonempty unresolved eligible population has zero coverage.

Counts retain selected rows, all four membership categories, all three independent status categories, focal pending/nonpending/unknown statuses, unknown/not-applicable comparisons, both denominators and unresolved pending candidates. Pending-presence classification and card metadata never add a scored row. A partial selection with only known focal nonpending rows may have a scored zero and full reference coverage while pendingPresence remains unknown because additional records may be omitted.

## Metadata quality and full retained findings

All accepted card metadata, source states and authorization rows remain. Authorizations sort by ASCII alias; witness indexes refer to this canonical order. `createdOffsetSeconds` is creation time minus capture time. Every authorization keeps its own offset, including excluded and unknown-membership rows. Card offsets are attributed only after a matched identity. Positive future offsets and negative offsets are descriptive arithmetic, not freshness, order-of-events or validity judgments. Card creation is never treated as cancellation time.

Partial/unavailable sources, unresolved or mismatched current card identity, and unknown metadata keep overall quality partial. This includes unknown references, statuses, timestamps and approval flags on excluded authorizations. A confirmed-absent card is a known observation and does not independently degrade quality. Current canceled status, approved values, times and source completeness do not alter a known focal authorization comparison. Full numerical confidence can coexist with independent metadata degradation and a zero confidence penalty.

The strict findings schema reconstructs input and recomputes every dimension, reason, compatibility flag, offset, card attribution, witness, count, coverage value and percentage. Fabricated returned-card attribution, forged negative presence, inflated denominators, reordered arrays and unknown fields are rejected.

When no comparable focal authorization exists, the analyzer returns `not_scored`, `insufficient_evidence` and complete typed findings. A bounded negative presence result can still be known while membership prevents a score. Card metadata, known statuses, true/false/null approval observations, excluded rows and source distinctions remain intact. The existing runtime adapter can publish these findings through `hugr/unscored/1`, retaining the compatible first error block and identical full evidence in both text modes. No invented zero score or discarded contextual evidence is permitted.

## Verification and publication boundary

Handwritten scored and unscored oracles retain every field and witness. Cases cover unknown membership with known nonpending status, other-card membership with unknown status, every compatible unresolved combination, exclusion from coverage, mismatched/absent/unavailable card observations, current canceled metadata without historical inference, metadata degradation in excluded rows, all empty source states, pending-presence distinctions, native normalized categories, signed timestamp extremes, strict fields and bounds, output reconstruction, deterministic order and reporting-clock independence.

The bound fixtures use 16 authorization rows with 48-character aliases and scope/focal labels, known extreme timestamps, dense shared focal witnesses and a mixed-membership selection. At the fixed reporting clock `2026-01-01T00:00:00Z`, their UTF-8 JSON measurements are:

| Complete measured object | Bytes |
| --- | ---: |
| Supplied dense input | 3,717 |
| Canonical scored envelope with 16 focal pending witnesses | 12,002 |
| Canonical scored envelope with mixed membership and status | 11,756 |
| Full unscored outer record with 16 unresolved focal-status observations | 7,392 |

Both scored envelopes and the complete unscored outer record retain every row and witness under the unchanged 20,000-byte cap. `HUGR_CARD_AUTHORIZATION_EVIDENCE_BOUND` records the measured fixtures and source-review basis. No row is trimmed and no cap is raised; these fixtures do not establish an exhaustive mathematical maximum or token count.

Local candidate verification on base `f3803b6c70341c8e9d87c77520fabd97218d401a` used corepack pnpm 10.32.1 and an offline frozen installation without dependency or lockfile changes. Provider typecheck passed. The complete Stripe suite passed **533 tests across 29 files**, including **30 new snapshot cases**, and emitted the bound receipt above. The full provider suite ran once after source and tests stabilized. Original handler, schema, metadata, types, index and regression tests remain byte-for-byte identical to the base.

The analyzer imports only Zod and shared snapshot primitives. It performs no provider request, credential lookup, file read, account discovery, persistence, cancellation, retry, clearance action or remediation. The absence of provider calls is established by source review, not an instrumented network trace. Live permission checks, pagination, provider rate limits, retries and network cancellation remain outside this offline contract. Shared runtime admission and cancellation behavior are unchanged.

Provider typecheck and the complete Stripe suite precede root-owned official-client proof, independent review and Linux candidate CI. Explicit catalog/registry promotion, a clean production-only installation and final exact-head CI are separate gates. This specification does not qualify the preserved live handler or claim a public runtime release.
