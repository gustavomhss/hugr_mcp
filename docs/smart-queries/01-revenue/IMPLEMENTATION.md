# Revenue Smart Queries — opt-in implementation candidate

This checkout implements the four R3 decisions as read-only, scoped Stripe investigations. It does not change the six existing investigation profiles, the 108 diagnostic IDs, or their pinned contract. No release or catalog promotion is claimed.

Host selects one query in a local JSON case. Example (replace synthetic identifiers and timestamps with your authorized scope; never put the key in JSON):

```json
{
  "version": 1,
  "kind": "revenue",
  "candidate": "REV-10",
  "service": "checkout",
  "environment": "test",
  "accountAlias": "shop",
  "accountId": "acct_EXAMPLE",
  "accountWide": true,
  "live": false,
  "currency": "usd",
  "start": 1700000000,
  "end": 1700000200,
  "apiVersion": "2026-09-30.endive"
}
```

Use an existing read-only restricted Stripe key via the host's `STRIPE_SECRET_KEY` environment. The host must explicitly select the account and confirm account-wide reads. An optional `connection: {"connectedAccount":"acct_EXAMPLE"}` uses the existing Stripe-Account header and must match accountId. The collector verifies GET /v1/account before other calls. The opt-in selection pins the vendor API version explicitly; other diagnostics keep their existing behavior. The account endpoint adds one read to each R3 budget: for example, 500 charges (10 full pages) plus 11 intent lookups and 11 attempt pages now requires 33 GETs and fails closed. No endpoint override or write operations.

From an installed checkout:

```sh
node packages/runtime/bin/local-decisions.mjs --investigation-plan /absolute/case.json
node packages/runtime/bin/local-decisions.mjs --investigate /absolute/case.json
```

The first form checks configuration without provider access. Use the second as the MCP stdio process. It collects once at startup and exposes exactly one tool with empty arguments. No MCP client can select a different account, credential or time window.

| Candidate | Tool | Required additional configuration |
| --- | --- | --- |
| REV-10 | investigate_dispute_refund_review | none |
| REV-01 | investigate_card_decline_recovery | optional policy: minimumAttemptsPerBrand=20, minimumKnownCoverageBps=9000, thresholdBps=500, minimumRecentExcess=1, maturitySeconds=300 |
| REV-06 | investigate_billing_entitlement_migration | manifest of 1–4 distinct customer/subscription/item links, one target price and feature |
| REV-04 | investigate_warning_loss_concentration | policy.minLostMinor, plus optional leadSeconds=600, minimumDecidedPerGroup=3, concentrationGapBps=2000 |

REV-06 manifest row fields: customer (cus_), subscription (sub_), item (si_), targetPrice (price_), feature (feat_), changeAt, targetPeriodStart, targetPeriodEnd, expectedInvoiceFinalizedBy, expectedEntitlementAt (Unix seconds), unitMinor, quantity. The change must belong to the chosen creation window. This is independent host evidence, not a refund or entitlement assertion. All other inputs are collected through the Stripe API.

Reports expose typed state/reason/action, source digest, read counts, bounded pseudonymous witnesses, coverage, limitations and recommended human review. Never treat unavailable data as zero. The report expires after 300 seconds or an earlier future response deadline. Limits: 32 GETs including account identity, 60 seconds overall, 15 seconds per request, 2 MiB upstream response, 20,000 bytes canonical observation. No silent truncation, automatic retries or remediation. The code is not an account-wide open-dispute queue: it reads a selected creation cohort.

Run focused checks with frozen dependencies installed:

```sh
cd packages/runtime
node --import tsx --test providers/revenue-decisions.test.mjs providers/revenue.test.mjs
```

The first test consumes the 129 frozen R3 synthetic cases; the second uses mocked provider pages and actual observation binding. Foundation CI's provider test glob includes both. Live qualification, blind utility evaluation, independent review, and promotion are separate gates.

## Extracted package qualification

The experimental packager and its independent checker explicitly admit the three revenue runtime modules (not fixtures or tests). The checker invokes `packages/runtime/test/revenue-smoke.mjs` against the extracted launcher from an unrelated temporary directory with an empty runtime PATH and synthetic-only HTTP transport, checking all four tool names, plans, decisions, read counts, structured/text parity and host-scope refusal. This does not change the 108 diagnostic registry IDs or six existing investigation fingerprints. No live Stripe account is used.
