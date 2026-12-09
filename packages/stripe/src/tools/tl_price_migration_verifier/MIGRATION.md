# Price migration verifier — offline snapshot scope

The original handler and regression tests are unchanged. Its price-list union cannot prove a migrated cohort (pre-existing subscriptions, multi-item subscriptions, pagination and overlap), and an invoice amount due is not equal to one price line subtotal when discounts, taxes, other lines or proration apply.

The new candidate `stripe_price_migration_snapshot` uses up to 24 explicitly supplied stable subscription-item aliases, prior/current observed price IDs and optional post-cutover line evidence. It does not access Stripe, credentials, files, or networks. The operator is responsible for the cohort membership and mapping. It verifies only supplied items. Distinct old/target price IDs and a valid cutoff are required; duplicate aliases and future invoice observations fail validation.

Score = observed migrated / assessable old-price cohort items. Coverage = assessable / selected; neither is probability or account-wide success. Missing baseline/current evidence and baseline not on the old price are excluded and disclosed; no score when denominator is empty. A migration-complete verdict concerns observed price state only. An invoice sample is not a comprehensive invoice audit.

Only an explicitly eligible undiscounted flat line subtotal in target currency and post-cutover period is compared to quantity × supplied target unit amount. Unsupported pricing/proration/discount/tax basis, pre-cutover lines and missing invoices are not scored. Currency/price mismatches are review conditions, not proof of overbilling. Integer minor units only; no FX, customer data, mutation or financial loss claims. One optional invoice line per item; no live data acquisition. The offline snapshot is the only proposed qualified implementation for this catalog ID. Publication is gated by the acceptance evidence and full CI of the registration change. The original live handler and name remain unregistered.

See [acceptance evidence](../../../../../evidence/stripe/price_migration_snapshot.md).
