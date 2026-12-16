# Stripe read-only decisions

See [host options, queries and synthetic responses](./stripe.examples.mjs). Use a restricted key with read access only to the linked resources for each selection. The key and optional Stripe-Account header determine account scope. Use the platform key without that header for connected account capabilities. Use non-sensitive aliases (letter first, 1–16 letters, digits, hyphens or underscores). Set `live` to the expected Stripe mode wherever specified. Account aliases are host labels. Native object IDs stay with the host. Generated labels use a category letter and the first 15 hexadecimal digits of SHA-256 of the source ID or requirement key. These stable labels are pseudonyms.

All times are Unix seconds. Startup time is the logical observation time across sequential reads. Stripe does not provide an atomic snapshot. Use a stable observation window. A failed request, missing page, duplicate ID, invalid identity, excess rows or exceeding 32 calls aborts collection except for the partial results documented for individual entitlement lookups and current refund status. Completeness refers only to the declared selection. The following fixed query fields are published by the host.

- **stripe/account_capability_inspector** (automatic history or supplied baseline). For a static baseline, supply connected account `id`, fixed `account` alias and `baselineAt`. Each of 1–6 selected capabilities needs its native ID, alias and complete prior `previousDue` field names and `previousDeadline` (nullable) for this same account. [Retrieve capability](https://docs.stripe.com/api/capabilities/retrieve) supplies current requirements.currently_due and current_deadline. Up to five due keys per capability per observation. A disappearing key cannot prove resolution.
- **stripe/cancellation_spike_analysis** (direct under a fixed-price assumption). Supply `account`, fixed `plan` alias and recurring `price`. Only set `fixedLifetimePrice: true` for an unmigrated single-item cohort. [List subscriptions](https://docs.stripe.com/api/subscriptions/list) with this price and status all covers up to 128 rows outside test clocks. [Subscription](https://docs.stripe.com/api/subscriptions/object) start_date and ended_at bound membership. Canceled counts as cancellation and incomplete_expired as expiration. Scheduled requests do not terminate membership. Use the independent price history option below for migrations.
- **stripe/entitlement_rollout_verifier** (direct for a selected cohort). Supply `account`, `plan`, `price`, `product`, `featureId`, fixed `feature` alias and 1–14 customer ID/alias pairs. Fixed `asOf` equals startup. Verify the [price](https://docs.stripe.com/api/prices/retrieve) and required [product feature](https://docs.stripe.com/api/product-feature/list), then [active subscriptions](https://docs.stripe.com/api/subscriptions/list) for that price and each customer (64 single-item subscriptions total). Only eligible customers trigger [active entitlement reads](https://docs.stripe.com/api/entitlements/active-entitlement/list). Product features and entitlements are limited to 100 each per list. A missing attachment aborts. Once eligibility is complete, an individual timeout, rate limit or upstream failure invalidates that customer's entire lookup, including any pages already read. That customer remains eligible with unknown entitlement. The result is partial and only comparable recipients contribute to the absence percentage. Denied access, malformed responses, exhausted read budgets or incomplete eligibility still abort collection. This checks current product mapping, independent of billing-cycle rollout delays.
- **stripe/ops_charge_refund_resolver** (approval reconciliation). To check Stripe alone, see [current refund status](#current-refund-status). To reconcile against company approvals, supply `account`, native charge `id`, `charge` alias (fixed query `chargeId`), effective single `capturedAt` and complete independent approval history in `requests` (up to 16 changes, minor currency units) through startup, the fixed `asOf`. [Retrieve charge](https://docs.stripe.com/api/charges/retrieve) supplies captured amount and currency. [List refunds](https://docs.stripe.com/api/refunds/list) supplies up to 32 current [refund states](https://docs.stripe.com/api/refunds/object). Succeeded counts as confirmed. Open `requires_action` refunds appear separately in `requiresActionRows`, `requiresActionIds` and `requiresActionMinor`. The decision and uncovered balance remain unknown until those refunds resolve. For example, with 400 approved, 300 succeeded and 100 requiring action, the confirmed total is 300, ordinary pending is zero and `uncoveredMinor` is null. Null and unfamiliar statuses remain unknown. State timestamps represent observation time.
- **stripe/payment_failure_triage** (direct by PaymentIntent, optionally grouped by commercial order). Supply `orders` with 1–15 PaymentIntent ID/alias pairs. Fixed `cutoff` equals startup. Each [PaymentIntent](https://docs.stripe.com/api/payment_intents/retrieve) defines one intent row and its creation time. To group multiple intents for one purchase, see [commercial order links](#commercial-order-links). [List charges](https://docs.stripe.com/api/charges/list) by intent supplies up to 64 attempts total, ordered by charge creation with current status. Attempts without a Charge and external orders are outside this selection. Successful authorization does not establish capture.

## Four questions with fixed scope

Use the following host `options` with `bindScope: true` and call the selected tool with `{}`. The [synthetic tasks](./stripe.tasks.mjs) show each complete query and expected answer. Replace the example identifiers and mode with your own. The longer configurations above still work.

| Tool | Example host options | Interpretation |
| --- | --- | --- |
| `stripe_requirement_deadlines` | `{"mode":"current_due","id":"acct_A","capabilities":"requested"}` | One complete capability list, up to six requested. Groups shared due keys by earliest known deadline. An unknown deadline on a due item yields partial coverage. No history is needed. `baselineAt` is null and changes are unconfirmed. Use [history](#unattended-history-and-evidence) to compare dates. |
| `stripe_cancellation_cohorts` | `{"account":"shop","live":false,"price":"price_A","fixedLifetimePrice":true,"rolling":{"duration":604800,"minimumPopulation":2,"thresholdBps":500}}` | Compares two consecutive seven-day windows ending just before startup. The host chooses the duration, minimum starting population per window and required increase (here five percentage points). The fixed lifetime price assumption remains essential. |
| `stripe_entitlement_gaps` | `{"account":"shop","live":false,"price":"price_A","product":"from_price","featureId":"feat_A","customers":"cus_A"}` | Authorizes reading the product linked to this price and checks its feature attachment and the customer's matching active subscriptions. An ineligible customer yields no entitlement lookup. The same mode accepts ID/alias pairs or explicit `"active_for_price"`. No application access test. |
| `stripe_order_recovery` | `{"live":false,"paymentIntent":"pi_A"}` | One PaymentIntent, using the intent's creation second through startup. Creation must precede startup because the creation window excludes its end. Pending charges and same-second first successes and failures leave recovery inconclusive. |

## Prioritizing requirements, cancellation checks and refunds

- `stripe_requirement_deadlines.workload` groups current links by capability deadline. A shared key enters `additionalRequirements` once, at its earliest known date. Later or same-date repeats count as `reusedLinks`. Negative seconds mean the date has passed at capture. Check `undatedCapabilities` for keys that could be due sooner and `undatedOnly` for work with no known date. Incomplete current lists can hide further work. A shared key does not establish that one submission satisfies every capability.
- `stripe_cancellation_cohorts.sensitivity` holds starting populations fixed. With 2 of 100 cancellations at baseline and a 100 basis point threshold, 3 of 100 now meets it by one cancellation. `recentNeeded` is null for an unreachable threshold. `bothStarts` counts overlapping members. Check whether the increase would still qualify if every recent-only member had stayed. This is a sensitivity check, subject to survivor selection. Small or incomplete cohorts omit it.
- `stripe_refund_reconciliation.exposure` holds confirmed amounts fixed and adds pending amounts, then those requiring action. `remainingCaptureMinor` uses the second scenario. Against known approvals, `fewestToExceedApproval` lists one smallest set of unresolved refunds whose confirmation would put the total over approval, largest amounts first with ties by alias. An empty array means confirmed amounts already exceed approval. Null means there is no such set or approval is unknown. Incomplete or inconsistent refund totals withhold exposure. These scenarios neither predict settlement nor authorize a retry.

## Reading retry and entitlement evidence

With complete attempt coverage, `stripe_order_recovery` adds `retryReview`. Check `unit` first. The unit is a commercial order only when the independent mapping is complete and consistent. Otherwise it is a PaymentIntent. For each recovery, `firstFailureAt`, `firstSuccessAt` and `elapsedSeconds` compare the first observed failed and successful attempts. Stripe timestamps reflect charge creation with the current status. They cannot date a status transition or settlement. Pending attempts and tied first outcomes do not establish recovery.

When the same purchase failed under intent A and succeeded under B, the commercial recovery lists A in `failedOnlyIntents`. Verify the purchase before treating A as a separate unpaid order. `repeatedSuccesses` lists units with more than one distinct successful attempt after deduplicating evidence. Multiple successes warrant checking the payment ledger. They do not establish duplicate billing. The entire review is absent for conflicted, unlinked or incomplete attempt coverage.

For `stripe_entitlement_gaps`, examine `absenceBounds` before extrapolating the comparable rate. If one of three eligible customers has a confirmed gap, one has access recorded in Stripe and one lookup times out, the comparable rate is 50%. The full eligible rate is between 33⅓% and 66⅔%. Minimum counts assume that every unresolved lookup would return present and maxima assume absent. These are logical bounds, independent of any sampling assumption. Active subscription counts can exceed recipient counts. `recheckBySubscriptionCount` ranks unresolved recipients by the number of subscription records one lookup could clarify, with ties by alias. Percentages are null for zero eligible recipients. The bounds are absent when eligibility itself is unknown.

For card mix, dispute lead times, balance and price migration, see the [fixed-question analyses](tasks/stripe.md#interpreting-the-additional-evidence).

## Current refund status

To see how much Stripe reports as successful and pending for one [charge](https://docs.stripe.com/api/charges/object), select the existing refund tool with `mode: "refunds_only"`. This mode has no approval ledger or historical cutoff. The host needs a restricted key with read access to the charge and [its refunds](https://docs.stripe.com/api/refunds/list). Replace the example ID and set `live` to the expected account mode.

```json
{
  "version": 1,
  "bindScope": true,
  "sources": [{
    "id": "stripe/ops_charge_refund_resolver",
    "options": { "mode": "refunds_only", "id": "ch_demo", "live": false }
  }]
}
```

Use [the provider launcher](README.md#run-a-scoped-session) and call `stripe_refund_reconciliation` with `{}`. A charge must be successful and captured. To start from a PaymentIntent, replace `id` with `paymentIntent` and follow the [single captured charge rules](#single-captured-charge-by-paymentintent). Native IDs stay in the host. Each refund row has a stable pseudonym and amount in the currency's minor units.

- Read `coverage` first. For `complete`, `confirmedMinor` sums succeeded refunds and `pendingMinor` sums pending refunds. An empty list gives two zeros only if the charge does not report a refund. Failed, canceled and action-required rows stay separate. Check `requiresActionIds` for [refunds requiring another step](https://docs.stripe.com/api/refunds/object). A succeeded status cannot establish receipt at the bank.
- After the last page, the collector checks the [charge refund fields](https://docs.stripe.com/api/charges/object) when present. The reported refunded amount must lie between confirmed refunds and the amount including unresolved refunds, within the capture. A fully refunded charge must have enough matching rows to cover the capture. If these checks fail, current status reports `coverage: "inconsistent"` with observed rows, null totals and no exposure. The source records `chargeConflict: true`. Approval reconciliation rejects the inconsistent observation. Check whether the records changed between reads.
- For `partial` or `inconsistent`, both final totals are null. The observed subtotals cover only the rows shown. Unknown statuses produce `unknownIds`. If confirmed, pending and `requires_action` amounts together exceed the capture, coverage is `inconsistent`. Refunds requiring action stay separate from both subtotals. There is no automatic retry.
- If another page remains after 32 rows or the request budget is reached, `interruption` records the limit. A timeout, rate limit or upstream failure after at least one validated page can also return partial evidence. A failed first page, denied access, invalid or duplicate rows and malformed pagination abort collection. The overall batch deadline still applies. Partial answers can be stored for replay and remain partial.
- To compare against approvals, omit the mode and provide the full reconciliation inputs described above. The current mode never substitutes charge creation for capture time or guesses the amount approved.

From the repository root with checkout dependencies, run a complete demonstration with synthetic data and no provider credentials.

```sh
node packages/runtime/test/refund-status-smoke.mjs
```

The demonstration starts the stdio server from a temporary directory, follows two refund pages and checks a USD 10.00 capture with USD 3.50 confirmed, USD 2.00 pending and one failed refund of USD 4.50. It also verifies that the client cannot switch the charge.

### Charge and refund identifiers

Order recovery and both modes of `stripe/ops_charge_refund_resolver` accept charge IDs beginning with `ch_` or `py_`. Both refund modes accept refund IDs beginning with `re_` or `pyr_`. The charge selected by the host must still match every returned refund exactly. The connection fixes account scope, and collection continues to check mode, currency, capture and timestamps. Native identifiers, including pagination cursors, remain with the host; answers retain the same stable pseudonyms and minor-unit amounts.

Primary references reviewed on 2026-12-13:

- [Stripe Support identifies both charge prefixes](https://support.stripe.com/questions/getting-started-with-stripe-through-a-third-party-platform). The [Transfer example](https://docs.stripe.com/api/transfers/object) contains a `py_` destination payment, and the [Transfer Reversal example](https://docs.stripe.com/api/transfer_reversals/object) contains a `pyr_` destination payment refund.
- In the official Go SDK at commit `0b99f5010377c2b8e029ef7ef05fede4dbee4e05`, [Transfer.DestinationPayment](https://github.com/stripe/stripe-go/blob/0b99f5010377c2b8e029ef7ef05fede4dbee4e05/transfer.go) has type `*Charge` (file blob `626b6a255f0dbd738ada7e2277713cfea8b0a45a`), and [TransferReversal.DestinationPaymentRefund](https://github.com/stripe/stripe-go/blob/0b99f5010377c2b8e029ef7ef05fede4dbee4e05/transferreversal.go) has type `*Refund` (file blob `acc43ae43f1abc3f1cc7446def5e9b4d960f2d45`).

The focused [identifier regressions](./refund-identifiers.test.mjs) use synthetic responses for direct selection, PaymentIntent resolution, pagination, both answer contracts, scope refusals and encrypted replay without provider reads. They establish support for these documented identifier forms, not live qualification of an account or payment method.

## Unattended history and evidence

For **stripe/account_capability_inspector**, enable host history and use [automatic collection options](./stripe.history.examples.mjs). Specify `automatic: true`, `account`, `id` and `capabilities` as ID/alias pairs. Omit the manual baseline fields. The first successful collection seeds the store and omits the tool. Subsequent sessions compare today's observation with the most recent retained observation for the same connection, account, capabilities and aliases. Changing the order of capability selections preserves continuity. Expiry or a new scope requires a fresh seed. Only capability aliases, complete coverage markers, hashed requirement keys and deadlines are saved in the value. The two dates establish no continuity between reads.

Alternatively, use the same ID/alias pairs without `automatic` and import `previousCapture` via the host evidence file. Its `at` must precede startup and its `rows` must cover each selected alias exactly once. Each row contains only `alias`, `previousDue` and `previousDeadline`. For example, the evidence file's options for the sample account could be

```json
{"previousCapture":{"at":1699999900,"rows":[{"alias":"cards","previousDue":["company.tax_id"],"previousDeadline":1700000200}]}}
```

For **stripe/ops_charge_refund_resolver**, evidence fields are `requests` and `capturedAt`. Keep the charge selector and account in static host options. Refresh either or both fields through the host evidence file before each collection. Supply the entire request ledger for that single charge, including withdrawals and declines, from your approval system. The effective capture time must come from an independent capture record. A file refresh replaces each imported field in full. Stripe charge creation time, refund status and prior observations cannot establish those independent facts.

## Discover a bounded set instead of maintaining IDs

The alternatives below are opt-in host `options`. Use the explicit lists above for narrower access. Native IDs are replaced in answers by the stable labels described above. Empty order or subscriber cohorts produce empty results. Oversize selections fail as a whole. No truncation or automatic fallback occurs.

### One customer's payment attempts

For `stripe/payment_failure_triage`, replace `orders` with one customer and a fixed creation window. Example with synthetic IDs and Unix seconds

```json
{"live":false,"customer":"cus_A","windowStart":1699999900,"windowEnd":1700000000}
```

The host [lists PaymentIntents](https://docs.stripe.com/api/payment_intents/list) for that customer in the half-open interval from the inclusive start to the exclusive end. It checks the returned customer, mode and timestamps before looking up [charges by PaymentIntent](https://docs.stripe.com/api/charges/list). Attempts created after the window still count through collection time for these orders. The MCP client cannot change the window or cutoff. The limits are 15 intents and 64 charges in total. Each intent receives a label with prefix `o`.

### Commercial order links

The host can supply `orderLinks` from its independent order ledger with any PaymentIntent selector. For example

```json
{"live":false,"orders":[{"id":"pi_A","alias":"A"},{"id":"pi_B","alias":"B"}],"orderLinks":[{"paymentIntent":"pi_A","commercialOrder":"X"},{"paymentIntent":"pi_B","commercialOrder":"X"}]}
```

Every link must reference a selected intent exactly once. A duplicate or out-of-scope link fails collection. Links never trigger extra reads. Use non-sensitive commercial aliases and include all relevant intents in the selection. Only the selected creation window is compared. Matching customer or amount cannot identify a purchase.

Top-level `orders` and `recovered` continue to describe individual intents. If A failed and B succeeded later, `intentCount` is two, `recovered` is zero and `commercial.recovered` is one. Without complete, unambiguous links, commercial recovery is unknown (`commercial` null or absent). For either grouping, `failedOnly` rows include sorted `failureTimes` from distinct attempts. These use Charge creation times and current statuses. They cannot establish when a status changed.

### All active subscribers to a price

For `stripe/entitlement_rollout_verifier`, choose this only if authorized to inspect the entire price cohort.

```json
{"account":"shop","live":false,"plan":"basic","price":"price_A","product":"prod_A","feature":"search","featureId":"feat_A","customers":"active_for_price"}
```

The host [lists subscriptions](https://docs.stripe.com/api/subscriptions/list) with the exact price and active status. This selection excludes test clocks. Up to 64 single-item subscriptions may cover up to 14 distinct customers. The host groups subscriptions by customer across pages before checking [active entitlements](https://docs.stripe.com/api/entitlements/active-entitlement/list). Each recipient has one lookup sequence and retains all qualifying subscription labels. Customer labels use prefix `c`. Missing access in the application cannot be inferred from an absent Stripe entitlement alone.

### Requested capabilities on one connected account

For `stripe/account_capability_inspector`, enable host history and authorize the platform key to [list capabilities](https://docs.stripe.com/api/capabilities/list) for this account.

```json
{"account":"shop","id":"acct_A","automatic":true,"capabilities":"requested"}
```

One complete list of up to 100 entries must contain one to six [requested capabilities](https://docs.stripe.com/api/capabilities/object). A response with more pages fails because the endpoint documents no cursor parameters. Each selected capability receives a stable label with prefix `c`. Its current due keys and deadline come from that same response. When membership changes, shared capabilities retain their comparison. New capabilities show current deadlines and appear in `missingBaseline`. Departed capabilities appear in `missingCurrent`. Both have unconfirmed changes, even when due keys are shared with another capability. The answer is partial and the current set becomes the next baseline. This selection has separate history from explicit ID lists.

### Current recurring price by lookup key

For `stripe/cancellation_spike_analysis`, replace `price` with `priceLookupKey` and allow [listing prices](https://docs.stripe.com/api/prices/list).

```json
{"account":"shop","live":false,"plan":"basic","priceLookupKey":"basic_monthly","fixedLifetimePrice":true}
```

Use a key of 1–128 ASCII letters, digits, underscores, periods or hyphens. Exactly one active recurring price must match the key and mode. The subscriptions query covers that price alone. Use the explicit price ID to pin a cohort across key reassignments. The lookup-key option still requires the fixed lifetime assumption for every subscription.

### Single captured charge by PaymentIntent

For `stripe/ops_charge_refund_resolver`, replace `id` with `paymentIntent` when the approval ledger refers to one payment with a single effective capture.

```json
{"account":"shop","live":false,"charge":"sale","paymentIntent":"pi_A","capturedAt":1699999910,"requests":[{"id":"request","amountMinor":400,"currency":"usd","state":"approved","at":1699999920}]}
```

The host [lists charges](https://docs.stripe.com/api/charges/list) for that PaymentIntent across pages, up to 64 attempts. Exactly one charge must have succeeded with a positive captured amount and a true capture flag. Other attempts must have failed with zero captured amount. The resulting charge ID scopes the refund list. The [charge creation timestamp](https://docs.stripe.com/api/charges/object) supplies only a lower bound for the independently supplied capture time. The example uses synthetic evidence.

### Cancellation cohorts with price history

For a migrating single-item cohort, supply an explicit target price and plan alias. Replace `fixedLifetimePrice` with a host-approved list of up to seven additional price IDs and an independent dated export. For example, a subscription moved from A to B at Unix second 1699999988.

```json
{
  "account": "shop",
  "live": false,
  "price": "price_A",
  "plan": "basic",
  "additionalPrices": ["price_B"],
  "priceHistory": {
    "through": 1700000000,
    "coverage": "complete",
    "rows": [
      {"subscription": "sub_X", "price": "price_A", "from": 1699999900, "until": 1699999988},
      {"subscription": "sub_X", "price": "price_B", "from": 1699999988, "until": null}
    ]
  }
}
```

The host must authorize every price used by the population, including current destinations. Only the explicit price selectors drive subscription reads. The export can also arrive via the scoped `priceHistory` evidence field. Allow up to 128 total subscriptions and 512 periods. Supply continuous half-open periods from subscription start through the last effective price. The final period can end at termination or stay open. Subscription end controls cancellation and expiration, including a termination exactly at window opening. Partial or stale history, gaps, unlinked subscriptions and overlaps suspend comparison. Mark missing coverage as `partial` or `unavailable`.

Each window uses the price at opening for starting members. `migrations.intoPlan` and `migrations.outOfPlan` count price changes from baseline opening through the gap and recent window, excluding the recent end. A change alone never counts as a termination.
