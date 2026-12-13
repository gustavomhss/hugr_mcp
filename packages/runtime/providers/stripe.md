# Stripe read-only decisions

See [host options, queries and synthetic responses](./stripe.examples.mjs). Use a restricted key with read access only to the linked resources for each selection. The key and optional Stripe-Account header determine account scope. Use the platform key without that header for connected account capabilities. Use non-sensitive aliases (letter first, 1–16 letters, digits, hyphens or underscores). Set `live` to the expected Stripe mode wherever specified. Account aliases are host labels. Native object IDs stay with the host. Generated labels use a category letter and the first 15 hexadecimal digits of SHA-256 of the source ID or requirement key. These stable labels are pseudonyms.

All times are Unix seconds. Startup time is the logical observation time across sequential reads. Stripe does not provide an atomic snapshot. Use a stable observation window. A failed request, missing page, duplicate ID, invalid identity, excess rows or exceeding 32 calls aborts collection. Completeness refers only to the declared selection. The following fixed query fields are published by the host.

- **stripe/account_capability_inspector** (automatic history or supplied baseline). For a static baseline, supply connected account `id`, fixed `account` alias and `baselineAt`. Each of 1–6 selected capabilities needs its native ID, alias and complete prior `previousDue` field names and `previousDeadline` (nullable) for this same account. [Retrieve capability](https://docs.stripe.com/api/capabilities/retrieve) supplies current requirements.currently_due and current_deadline. Up to five due keys per capability per observation. A disappearing key cannot prove resolution.
- **stripe/cancellation_spike_analysis** (direct under a fixed-price assumption). Supply `account`, fixed `plan` alias and recurring `price`. Only set `fixedLifetimePrice: true` for an unmigrated single-item cohort. [List subscriptions](https://docs.stripe.com/api/subscriptions/list) with this price and status all covers up to 128 rows outside test clocks. [Subscription](https://docs.stripe.com/api/subscriptions/object) start_date and ended_at bound membership. Canceled counts as cancellation and incomplete_expired as expiration. Scheduled requests do not terminate membership. Price changes cannot be reconstructed.
- **stripe/entitlement_rollout_verifier** (direct for a selected cohort). Supply `account`, `plan`, `price`, `product`, `featureId`, fixed `feature` alias and 1–14 customer ID/alias pairs. Fixed `asOf` equals startup. Verify the [price](https://docs.stripe.com/api/prices/retrieve) and required [product feature](https://docs.stripe.com/api/product-feature/list), then [active subscriptions](https://docs.stripe.com/api/subscriptions/list) for that price and each customer (64 single-item subscriptions total). Only eligible customers trigger [active entitlement reads](https://docs.stripe.com/api/entitlements/active-entitlement/list). Product features and entitlements are limited to 100 each per list. A missing attachment aborts. This checks current product mapping, independent of billing-cycle rollout delays.
- **stripe/ops_charge_refund_resolver** (partial). Supply `account`, native charge `id`, `charge` alias (fixed query `chargeId`), effective single `capturedAt` and complete independent approval history in `requests` (up to 16 changes, minor currency units) through startup, the fixed `asOf`. [Retrieve charge](https://docs.stripe.com/api/charges/retrieve) supplies captured amount and currency. [List refunds](https://docs.stripe.com/api/refunds/list) supplies up to 32 current [refund states](https://docs.stripe.com/api/refunds/object). Succeeded counts as confirmed. Requires-action and unfamiliar states remain unknown. State timestamps represent observation time.
- **stripe/payment_failure_triage** (direct for one PaymentIntent per order). Supply `orders` with 1–15 PaymentIntent ID/alias pairs. Fixed `cutoff` equals startup. Each [PaymentIntent](https://docs.stripe.com/api/payment_intents/retrieve) defines an order and its creation time. [List charges](https://docs.stripe.com/api/charges/list) by intent supplies up to 64 attempts total, ordered by charge creation with current status. Attempts without a Charge and external orders are outside this selection. Successful authorization does not establish capture.

## Unattended history and evidence

For **stripe/account_capability_inspector**, enable host history and use [automatic collection options](./stripe.history.examples.mjs). Specify `automatic: true`, `account`, `id` and `capabilities` as ID/alias pairs. Omit the manual baseline fields. The first successful collection seeds the store and omits the tool. Subsequent sessions compare today's observation with the most recent retained observation for the same connection, account, capabilities and aliases. Changing the order of capability selections preserves continuity. Expiry or a new scope requires a fresh seed. Only capability aliases, complete coverage markers, hashed requirement keys and deadlines are saved in the value. The two dates establish no continuity between reads.

Alternatively, use the same ID/alias pairs without `automatic` and import `previousCapture` via the host evidence file. Its `at` must precede startup and its `rows` must cover each selected alias exactly once. Each row contains only `alias`, `previousDue` and `previousDeadline`. For example, the evidence file's options for the sample account could be

```json
{"previousCapture":{"at":1699999900,"rows":[{"alias":"cards","previousDue":["company.tax_id"],"previousDeadline":1700000200}]}}
```

For **stripe/ops_charge_refund_resolver**, evidence fields are `requests` and `capturedAt`. Keep the charge selector and account in static host options. Refresh either or both fields through the host evidence file before each collection. Supply the entire request ledger for that single charge, including withdrawals and declines, from your approval system. The effective capture time must come from an independent capture record. A file refresh replaces each imported field in full. Stripe charge creation time, refund status and prior observations cannot establish those independent facts.

## Discover a bounded set instead of maintaining IDs

Both alternatives below are opt-in host `options`. Use the explicit lists above for narrower access. Native IDs are replaced in answers by the stable labels described above. Empty selections produce empty results. Oversize selections fail as a whole. No truncation or automatic fallback occurs.

### One customer's payment attempts

For `stripe/payment_failure_triage`, replace `orders` with one customer and a fixed creation window. Example with synthetic IDs and Unix seconds

```json
{"live":false,"customer":"cus_A","windowStart":1699999900,"windowEnd":1700000000}
```

The host [lists PaymentIntents](https://docs.stripe.com/api/payment_intents/list) for that customer in the half-open interval from the inclusive start to the exclusive end. It checks the returned customer, mode and timestamps before looking up [charges by PaymentIntent](https://docs.stripe.com/api/charges/list). Attempts created after the window still count through collection time for these orders. The MCP client cannot change the window or cutoff. The limits are 15 intents and 64 charges in total. Each intent represents one order, labeled with prefix `o`. This cannot combine separate intents for the same business order.

### All active subscribers to a price

For `stripe/entitlement_rollout_verifier`, choose this only if authorized to inspect the entire price cohort.

```json
{"account":"shop","live":false,"plan":"basic","price":"price_A","product":"prod_A","feature":"search","featureId":"feat_A","customers":"active_for_price"}
```

The host [lists subscriptions](https://docs.stripe.com/api/subscriptions/list) with the exact price and active status. This selection excludes test clocks. Up to 64 single-item subscriptions may cover up to 14 distinct customers. The host groups subscriptions by customer across pages before checking [active entitlements](https://docs.stripe.com/api/entitlements/active-entitlement/list). Each recipient has one lookup sequence and retains all qualifying subscription labels. Customer labels use prefix `c`. Missing access in the application cannot be inferred from an absent Stripe entitlement alone.
