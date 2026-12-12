# Stripe Issuing reference checks

The [pilot](../../packages/stripe/src/tools/tl_transaction_dispute_evidence_chain/rest.ts) asks whether a selected test-mode dispute or transaction has consistent references and creation times. It uses injected, simulated GET responses for one host-scoped account. There is no HTTP client, credential handling, live access or production registration. Scope isolation is an assumption about the reader. These objects do not independently identify the account.

## Request paths and scope

- For a [dispute](https://docs.stripe.com/api/issuing/disputes/retrieve), follow its transaction ID and require that transaction to point back to the dispute. This path makes at most three reads and covers only the selected dispute.
- For a [transaction](https://docs.stripe.com/api/issuing/transactions/retrieve), check its [authorization](https://docs.stripe.com/api/issuing/authorizations/object) if referenced, then [list disputes](https://docs.stripe.com/api/issuing/disputes/list) with `transaction` and `limit=10`. If `has_more` is true, use the last verified ID as `starting_after`. The host allows one to four pages, for at most six reads. A missing cursor, empty continuation or exhausted budget leaves coverage partial.
- The pilot accepts only unexpanded references and synthetic IDs with the example prefixes `ipi_`, `idp_` and `iauth_` and 1–120 alphanumerics after the prefix. These are local restrictions. Each Issuing object requires the expected type and `livemode: false`. Of at most 40 embedded authorization transactions, only matching witnesses survive projection. An identity conflict stops traversal. A duplicate or wrong-scope dispute invalidates its page. Earlier verified pages remain available.

## Interpretation

`LINKED` requires a matching authorization with one reciprocal transaction witness and a complete selection of matching disputes that includes the transaction's dispute reference. Creation times in Unix seconds must satisfy authorization ≤ transaction ≤ each dispute. Equal timestamps are allowed. Missing timestamps cannot support this answer. `ABSENT` refers only to disputes and requires a null dispute reference and a complete empty filtered list. A missing authorization reference is separate.

Conflicts, inconsistent chronology, incomplete links, partial coverage and unavailable sources have distinct unknown answers. Evidence retains the projected IDs, timestamps, page boundaries and source states. There is no inference about settlement, liability, dispute merits or completeness beyond the observed reads. This [fixture suite](../../packages/stripe/src/tools/tl_transaction_dispute_evidence_chain/rest.test.ts) exercises projection and interpretation, without live-provider qualification.
