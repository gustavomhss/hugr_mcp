# Balance fund flow reconciliation — offline snapshot scope

The original handler and regression tests remain intact. Its legacy net-position formula subtracts transfers and payouts from a sum of balance-transaction net amounts, potentially double-counting movements already represented in the ledger. A current balance snapshot is also not a verified opening/closing balance for an arbitrary past window.

The new candidate `stripe_balance_reconciliation_snapshot` operates on an explicitly supplied, consistently normalized total-ledger basis, up to four currencies and 40 unique signed postings total. The window is half-open [start, end). The operator supplies same-basis opening and closing balances and source completeness for each currency. Inputs reject duplicate posting IDs, out-of-window rows and rows violating gross - fee = net. No Stripe access, credentials, filesystem, or network.

For a complete posting stream and known boundary balances only: expected closing = opening + sum(net), residual = closing - expected. Negative balances, fees, refunds and payout movements retain their signs. No separate transfer or payout totals are subtracted. Partial/unavailable sources and missing boundaries yield an unknown residual, not zero; complete empty streams have measured zero movement. No cross-currency totals or FX. Score = reconciled / assessable currency ledgers; coverage = assessable / selected. Empty denominator yields an explicit not-scored outcome.

This is an arithmetic check of supplied evidence, not independent account, bank, payout settlement, or accounting certification. No loss/fraud assertion, mutation, or live calls. The offline snapshot is the only proposed qualified implementation; publication is gated by acceptance evidence and full CI of the registration change. The original live handler and name remain unregistered.

See [acceptance evidence](../../../../../evidence/stripe/balance_reconciliation_snapshot.md).
