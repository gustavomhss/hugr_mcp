# C · Decide when a checkout regression deserves investigation

Branch codex/investigations-evidence. Read README.md, contract.md and decisions.md in this folder. Own packages/runtime/providers/pilot/evidence/ only.

Implement analyze() and reusable domain functions for order reconciliation and comparison of served revisions. Exercise all three paired cases. Derive metrics from separate records with explicit order identities. Respect different cohort sizes, mixed revisions, issuer denominators, duplicate or ambiguous references, missing history, cutoff, coverage, partial payment and currency. Rank the route to examine when support permits. Distinguish measured amount, modeled excess and unresolved cases. Preserve contradictory evidence. Provide bounded, resolvable references and demonstrate drill-down without exposing personal data. No hard-coded decisions based on counts, names or fixture IDs.

Inspect the 1.4 Stripe payment and Sentry deployment code and investigation signals/review. Build tested projections where source fields suffice. Explicitly document where provider records do not expose a link and show how the projection abstains. No invented provider fields, no hand-joined input, no changes outside your directory. Describe what an authorized host must observe to reproduce the example. Include small domain tests and generated full-size paired fixtures.
