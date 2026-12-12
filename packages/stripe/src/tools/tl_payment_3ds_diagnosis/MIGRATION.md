# Payment action evidence — bounded offline qualification

The imported catalog ID is `stripe/payment_3ds_diagnosis`. The offline candidate is `stripe_payment_action_evidence_snapshot`, exported as `@hugr/stripe/payment-action-evidence-snapshot`.

It answers: among selected supplied observations labeled `requires_action`, which record present or absent primary action fields, which cannot be compared, and what separate return-URL and card-capability observations are available?

## Preserved source and distinct scope

The original `stripe_payment_3ds_diagnosis` handler fetches a focal PaymentIntent, optionally queries a limited customer-associated intent list and fetches the focal payment method. It reports redirect details, card metadata, selected sibling intents and test-card guidance. Its helper labels any non-null next action as authentication required, independently of the supplied intent status. It also emits client-side execution guidance and suggestions about systematic integration issues. These imported files and their original regressions remain unchanged and unqualified.

The original sibling list contains status, amount, currency and creation time; it does not supply the per-intent next-action or payment-method detail accepted by this offline contract. Additional detailed rows must be separately supplied by the caller. The snapshot does not reconstruct a customer cohort, infer that rows belong to the same customer, query Stripe, handle continuation pages, reproduce authentication, provide test cards or execute an action.

This candidate is distinct from `stripe_payment_attempt_outcome_snapshot`, which summarizes supplied aggregate succeeded/failed/pending/unknown attempt counts. This contract accepts no payment outcome, financial amount or customer-level outcome. It compares bounded field-presence observations and retains their witnesses, without inferring authentication success, payment failure, fraud or cause.

## Strict normalized input

`PaymentActionEvidenceInput` requires `scopeAlias`, integer capture epoch seconds, `selectionState` (`complete`, `partial`, `unavailable`), the exact basis `supplied_payment_action_observations` and zero through 16 rows. Capture time uses the shared range from 1 through 4,102,444,800 seconds. Each row has a unique alias of one through 48 ASCII letters, digits, underscores or hyphens.

Each row requires a normalized status: `requires_action`, `other` or `unknown`. `other` is a caller-declared known status outside this comparison; it is not an assertion of success or failure. Missing status is invalid, while explicit unknown status remains unresolved evidence.

The strict `nextAction` union accepts exactly one of:

| Kind | Additional fields |
| --- | --- |
| `redirect_to_url` | `redirectUrl` and `returnUrl`, each `present`, `absent` or `unknown` |
| `use_stripe_sdk` | `sdkPayload`, with the same presence states |
| `other` | No additional fields; a known action kind outside the modeled comparison |
| `none` | No additional fields; caller explicitly observed no next action |
| `unknown` | No additional fields; caller cannot determine the action kind or existence |

These fields contain presence states only. They do not accept a URL or SDK payload and do not establish validity, usability, provider-requiredness, authenticity or safe handling. An observed empty or malformed underlying object is not examined by this tool. The caller must normalize the observation consistently; the result is only as reliable as that supplied observation.

The strict `paymentMethod` union accepts `card` with a required `threeDsSupported` boolean or null, or `non_card`, `none` or `unknown` without additional fields. False is a known capability observation; null is unknown. A missing method is distinct from unknown method evidence. Capability does not determine the action-field classification.

Unavailable selections must contain no rows. Duplicate aliases, excess rows, invalid categories, missing required fields and unsupported properties at any nesting level are rejected. No raw intent/customer/payment-method IDs, card numbers, names, URLs, client secrets, credentials or action payloads have accepted fields. Alias syntax alone cannot establish anonymization; the caller must remove identifying or sensitive values. Completeness is declared for the supplied selection and does not establish complete account, customer or provider coverage.

## Classification and retained witnesses

`PaymentActionEvidenceFindings` retains the capture context and every accepted row. Rows sort by alias and add `actionEvidence` plus a deterministic reason:

| Supplied status and action | Evidence | Reason |
| --- | --- | --- |
| Known `other` status | `not_applicable` | `status_not_requires_action` |
| Unknown status | `unknown` | `unknown_status` |
| `requires_action`, redirect action | Supplied `redirectUrl` presence | `redirect_url_presence` |
| `requires_action`, SDK action | Supplied `sdkPayload` presence | `sdk_payload_presence` |
| `requires_action`, explicitly no next action | `absent` | `no_next_action` |
| `requires_action`, known other action kind | `unknown` | `unmodeled_action_type` |
| `requires_action`, unknown next action | `unknown` | `unknown_action_type` |

Unknown eligibility remains unknown even when a primary field is observed. All original field observations remain available in that row. A known `requires_action` observation with no next action is retained as an absence observation; it is not rejected or converted into a failed payment.

Return-URL presence remains independent. It does not determine this score and its absence does not imply that a redirect is invalid or that a return URL is universally required. Card capability remains independent even when false or unknown; no challenge or outcome follows from it. No execution instruction is emitted for either redirect or SDK actions.

Counts retain all selected intents, statuses, action-evidence classifications, comparison denominators and payment-method/capability categories. The findings schema reconstructs the classifications, exact counts, canonical row order, coverage and percentage from the retained source observations; fabricated derived values or contradictory source states are rejected.

## Score, coverage and missing evidence

`missingActionMaterialSharePercent` is **absent / (present + absent) primary action evidence among comparable supplied `requires_action` rows × 100**, rounded to two decimals. The canonical decision score equals this descriptive absence share. Unknown action evidence and known other-status rows do not enter the score denominator. The share is null if there are no comparable primary-field observations.

`coverage.actionResolutionFraction` is **comparable action rows / (selected rows minus known other-status rows)**. Unknown status stays in this denominator because eligibility is unresolved. Known unrelated statuses therefore cannot inflate coverage. When the denominator is empty, the fraction is null. The canonical confidence equals this coverage for scored results; it is not calibrated confidence, account coverage, probability, integration correctness or authentication effectiveness.

Partial selection, unresolved action evidence or unknown metadata produces `coverage.state: partial` and a degraded scored envelope. Unknown return-URL or card metadata can make the report partial while primary-action coverage remains one; the zero confidence penalty in that case records that independent distinction. Known false capability does not by itself indicate missing data or cause the score to change.

Without a comparable score denominator, the analyzer returns `not_scored` with `insufficient_evidence` and complete typed findings. Complete-empty, partial-empty and unavailable-empty selections preserve their different states. A selection containing only known other statuses retains those rows with null action coverage; a nonempty all-unknown eligible selection has zero coverage. Neither receives an invented zero score. The runtime adapter uses the existing `hugr/unscored/1` record, compatible first error block and complete structured/JSON evidence in both text modes.

## Verification and measured limits

Provider tests cover independently calculated complete findings, primary-field presence and absence, explicit no-action observations, unmodeled and unknown types, unknown eligibility, exclusion of unrelated statuses from both denominators, independent return-URL and card metadata, partial/empty/unavailable selections, malformed and cross-variant fields, raw-payload rejection, count/ratio/classification tampering, canonical ordering, input immutability and reporting-clock independence.

The exercised bound fixture uses 16 unique 48-character aliases, a 48-character scope, the maximum capture epoch and the largest modeled action shape. At the fixed reporting clock `2026-01-01T00:00:00Z`, its input is **3,852 UTF-8 JSON bytes**, the complete scored envelope is **9,033 bytes**, and the complete unscored outer record is **5,412 bytes**. All rows and nested observations are retained. These are actual measurements of specified fixtures, not an exhaustive mathematical maximum, token counts or a compression claim. The unchanged canonical cap is 20,000 bytes and oversize publication fails explicitly rather than dropping evidence. The zero-provider-call label is supported by source review, not instrumented network tracing.

This pure bounded analysis performs no network, credential lookup, file access, persistence or mutation. Provider permissions, rate limiting, retries, pagination and network cancellation are outside this qualification. The shared runtime owns its existing admission, timeout and cooperative-cancellation behavior; no new guarantee is introduced here.

Provider typecheck and regression tests are candidate prerequisites. Official-client stdio proof, independent review and full Linux Foundation CI precede promotion. Explicit registry/catalog changes, qualification evidence, clean production-only installation and the final green merge are separate gates owned by the qualification workflow. This specification does not qualify the preserved live handler or publish a runtime release.
