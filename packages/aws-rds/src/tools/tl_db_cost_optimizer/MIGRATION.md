# RDS cost optimizer — migration specification (pilot, not qualified)

Catalog ID: `aws-rds/db_cost_optimizer`. Current status: imported/unverified.

## Operator question

Which observed database configurations warrant a FinOps review, and which data are missing before a cost or sizing decision can be justified?

The legacy report is retained unchanged for regression comparison. Its class-only reservation coverage calculation, fixed savings percentages, name-based sizing assumptions, and partial-query handling are not qualified evidence.

## New analytical contract

The staged, pure `assessment.ts` core consumes a bounded snapshot of instance configuration and reservation observations. It does not fetch data or mutate resources. Inputs distinguish complete, partial and unavailable sources, reject duplicates and invalid values, and preserve unknown metadata. Findings flag observed gp2 storage and specific older instance-class families for further review; these flags do not claim compatibility, utilization, price or savings. The fraction of fully assessable observations with review flags is a descriptive metric, not a risk score or account-wide estimate. An empty denominator yields null. Exact-class reservation units are descriptive counts, never actual RI coverage. Missing reservation evidence remains unknown.

## Remaining acceptance gates

- Staged in `collection.ts`: exact selected-instance reads (up to 10 IDs), configured-region match, opt-in regional reservation context (up to 4 pages / 100 records), duplicate/cursor/response checks and explicit source failures. Only two describe operations; tests mock the provider. A local host must bind the scope and configure the client explicitly with least-privilege credentials, bounded SDK retries and cooperative cancellation before exposure.
- Staged in `report.ts`: a losslessly validated hugr/1 findings schema. Score is the review-flag share among assessable selected instances; confidence is metadata coverage of the selected set, not statistical certainty. No score is published for an empty denominator. Reservation context is ancillary and never interpreted as actual RI coverage. The candidate returns a typed non-publication outcome when evidence is insufficient; the production error mapping remains an explicit acceptance gate.
- Prove parity of supported observations and explicitly retire unsupported legacy claims. Keep all existing tests passing; add integration and bounded-result tests.
- Validate costs only against actual region/engine/pricing/billing evidence, if supported; otherwise leave savings null.
- Add review evidence, documented permissions and benchmark fixtures before catalog promotion. Do not add this pilot to the public registry yet.

## Permissions and boundaries

Only `rds:DescribeDBInstances` for the explicitly selected databases and, if the operator enables reservation context, `rds:DescribeReservedDBInstances` in the configured region. The collector does not create clients, resolve credentials, discover accounts or execute recommendations. The integration host must ensure that the selected account and region are the intended ones. Reservation context is regional/account-level, so it is disabled unless explicitly opted in. No live provider calls were run in CI.

This specification and staged collection/analysis/publication implementation are not a qualified tool, benchmark result, or operational recommendation.
