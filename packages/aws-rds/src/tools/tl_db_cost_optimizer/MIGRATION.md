# RDS cost optimizer — migration specification (pilot, not qualified)

Catalog ID: `aws-rds/db_cost_optimizer`. Current status: imported/unverified.

## Operator question

Which observed database configurations warrant a FinOps review, and which data are missing before a cost or sizing decision can be justified?

The legacy report is retained unchanged for regression comparison. Its class-only reservation coverage calculation, fixed savings percentages, name-based sizing assumptions, and partial-query handling are not qualified evidence.

## New analytical contract

The staged, pure `assessment.ts` core consumes a bounded snapshot of instance configuration and reservation observations. It does not fetch data or mutate resources. Inputs distinguish complete, partial and unavailable sources, reject duplicates and invalid values, and preserve unknown metadata. Findings flag observed gp2 storage and specific older instance-class families for further review; these flags do not claim compatibility, utilization, price or savings. The fraction of fully assessable observations with review flags is a descriptive metric, not a risk score or account-wide estimate. An empty denominator yields null. Exact-class reservation units are descriptive counts, never actual RI coverage. Missing reservation evidence remains unknown.

## Remaining acceptance gates

- Integrate scoped, read-only provider observations with validated pagination and explicit source failures; no implicit account discovery, live credentials in tests or mutation.
- Define the tool-specific hugr/1 output schema and qualify semantics for partial/empty inputs. Do not invent a numerical score when the evidence is missing.
- Prove parity of supported observations and explicitly retire unsupported legacy claims. Keep all existing tests passing; add integration and bounded-result tests.
- Validate costs only against actual region/engine/pricing/billing evidence, if supported; otherwise leave savings null.
- Add review evidence, documented permissions and benchmark fixtures before catalog promotion. Do not add this pilot to the public registry yet.

This specification and pure implementation are not a qualified tool, benchmark result, or operational recommendation.
