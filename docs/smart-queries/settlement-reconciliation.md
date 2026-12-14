# Settlement reconciliation

Two invoices each bill 100 cents. The first receives two captures of 60 and 30. The second receives 110. The shop collected 200 cents, yet the first invoice is short by 10 and the second is over by 10.

The [synthetic example](../../packages/runtime/examples/settlement-reconciliation.json) returns `observed` for `settlement_reconciliation`. Under `result.metrics.differences.capture`, the two mismatches have a signed sum of 0 and an absolute sum of 20. The ledger independently agrees with the captures. Deduct 6 in fees, 10 in refunds and 5 in disputes to reach 179 net. Of that amount 150 is available and 29 is still pending within its deadline.

## Prepare one local snapshot

Use version 1 and bind the three roles to distinct local source aliases as in the example. The host supplies normalized records from authorized exports. This query makes zero provider calls. Keep customer details, secrets and native identifiers out of the file. Supply stable aliases for identities and links. Link a charge to its actual invoice and a posting to its originating capture, including through a refund or dispute record where needed. Matching solely by amount or timestamp cannot establish these links.

Every source has `account`, `currency` (three lowercase letters), `live` (boolean), `from`, `asOf`, `coverage` and `rows`. Use one account alias, mode, currency and inclusive Unix-second interval throughout. Every row repeats the three scope fields and has a unique `id` within its source. Aliases begin with a letter and allow up to 64 ASCII letters, digits, underscores and hyphens. Use integer minor units with absolute value at most 10¹² per amount.

| Role | Limit | Required row evidence beyond identity and scope |
| --- | ---: | --- |
| `invoices` | 64 | `issuedAt`, `status` (`closed` or `open`), independent `quotedMinor` and final `billedMinor` on the same tax and discount basis. Closed means collection is final for this cohort. |
| `charges` | 128 | `invoiceId`, `capturedAt`, positive `capturedMinor`, expected total `feeMinor`, finalized `refundedMinor` and `disputedMinor`. Deductions are nonnegative and refunded and disputed principal cannot overlap. |
| `ledger` | 512 | `chargeId`, `kind` (`capture`, `refund` or `dispute`), signed `amountMinor`, signed `feeMinor`, reported `netMinor`, `postedAt`, agreed `dueAt` and observed `availableAt` or null for confirmed pending. |

For a Stripe-shaped export use successful captured amounts and confirmed adjustment records. Obtain actual capture and availability timestamps from dated evidence. A charge creation timestamp or estimated future availability cannot establish either event. Obtain quotes, expected fees and deadlines independently of the ledger. Ledger capture principal is positive. Refund and dispute principal are negative. A positive posting fee is a debit and a negative fee is a credit. Include each movement once, even if it appears in several exports. Distinct IDs are assumed to represent distinct movements.

Use `complete` only for all pages of the same closed cohort and its full linked history through the cutoff. Mark incomplete evidence as `partial`, `truncated`, `denied`, `timeout`, `rate_limited`, `failed` or `stale`. Mark unsupported cases partial, including unresolved captures, ambiguous deductions, reversals outside this model or unknown availability. Null availability means known pending.

## Read the answer

`result.outcome` is `observed` if any amount comparison fails or a posting misses its availability deadline. With complete aligned evidence and zero discrepancies it is `not_observed`. Each difference reports a count, signed sum and sum of absolute values in minor units.

| Difference | Comparison at each key |
| --- | --- |
| `pricing` | Final billed minus quoted, per invoice |
| `capture` | Sum of captures minus billed, per invoice |
| `gross` | Sum of ledger capture amounts minus captured, per charge |
| `fees`, `refunds`, `disputes` | Ledger deduction minus expected deduction, per charge, with refund and dispute principal expressed as positive deductions |
| `postingNet` | Reported net minus (signed principal minus fee), per posting |

The ledger net is the sum of reported posting nets and equals available plus pending. Expected net starts from captures and deducts charge-side fees, refunds and disputes once. To recover ledger net, add the signed gross difference, subtract the three signed deduction differences and add the signed posting-net difference. A posting available after its deadline is `late`. A pending posting past its deadline at the cutoff is `overdue`. Equality is on time. These checks cover ledger availability only. Bank deposits, exchange rates, recognized revenue and future settlement remain outside scope.

Any gap makes the result `inconclusive` and suppresses amounts for the whole cohort. Examples include empty or incomplete sources, duplicate IDs, unmatched links, missing captures or gross postings, mixed scopes, open invoices, invalid signs and inconsistent chronology. Invoice issue must precede or coincide with capture, which must precede or coincide with posting. Deadline and observed availability must be at or after posting. Observed events must fall within the interval. Malformed records and excessive arrays fail schema validation.

Anomalies reference zero-based invoice, charge and posting positions. `childRows` names charge positions for a capture comparison or ledger positions for a charge comparison. Gap `relatedRow` identifies the first duplicate occurrence or the parent for a chronology conflict. Samples retain up to 16 anomalies and 16 gaps, with up to eight children each. `omittedAnomalies`, `omittedGaps` and `omittedChildren` disclose truncation. Metrics use all admitted rows.
