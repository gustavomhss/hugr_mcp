# Balance reconciliation snapshot — offline-only qualification record

- Catalog ID: `stripe/balance_fund_flow_reconciliation`; public MCP name: `stripe_balance_reconciliation_snapshot`.
- Scope: **offline_snapshot** only. Original live Stripe handler and historical live name are not qualified or registered.
- Reviewed analytical and isolated transport implementation: `7d580a91b2871161719d893595595b168d4019a1`.
- Acceptance: local arithmetic / supplied observations only. No account lookup, network request, provider client, credential acquisition, file read or mutation in the snapshot implementation. The operator supplies normalized non-sensitive aliases and correct source observations. Provider integration and actual account correctness are out of scope, not certified.
- Limits: Four currency ledgers and 40 unique postings total, with integer signed minor-unit amounts. The runtime bounds inputs and validates the canonical output.

## Evidence available before registration

[CI 48394051567](https://github.com/gustavomhss/hugr_mcp/actions/runs/48394051567) at the reviewed head: Stripe job 148625545959 passed 359 tests (including 22 new analytical tests); runtime job 148625545863 passed 37 tests, including isolated in-memory and child-process Stripe MCP tests. The inventory and shared/kernel jobs also passed. The full aggregate was not yet completed when this record was prepared. The registration change must pass its own complete CI gate before merge.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation and relevant typechecks | PASS | Stripe and runtime jobs above |
| Original regression tests retained | PASS | 337 existing Stripe tests remain; original handlers unchanged |
| Deterministic analysis and failure cases | PASS | `snapshot.test.ts`, 11 tests for this tool |
| Provider/credential integration | N/A | Pure offline input, no provider operations |
| Canonical output and supported bounds | PASS | Maximum fixture: 40 postings, 8,400 bytes; validated under 20,000-byte envelope limit |
| Isolated MCP SDK invocation | PASS | `stripe-snapshots.test.ts` and `stripe-snapshot-stdio.test.ts` |
| Production CLI registration | Proposed | Must pass the actual CLI discovery/invocation test and full CI on the registration head |
| Benchmark and limitations | PASS (synthetic) | Real child-process JSON vs Summary results below |
| Actual Stripe API / bank reconciliation | N/A for offline scope | Not a claim of live-provider qualification |

## Measured fixture

| Representation | Bytes |
| --- | ---: |
| Full MCP JSON result | 4,994 |
| Summary MCP result | 2,682 |
| Structured evidence | 2,347 |

Identical structured evidence between modes. Zero provider calls. These are serialized UTF-8 bytes, not model tokens or comparison to a live legacy handler. The two implementations have different evidence/semantics from their legacy handlers, so no live latency, token or superiority claim is made.

## Review disposition

A single normalized ledger stream prevents subtracting transfers/payouts a second time. Residuals are computed only with complete postings and known opening/closing balances in the same currency. No cross-currency aggregation or loss attribution.

The code review accepts the bounded offline semantics, subject to the production CLI integration and full repository CI on the proposed registration commit. No independent provenance or live account claim. No promotion of other tools.
