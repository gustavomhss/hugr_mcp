# Six decisions to preserve and deepen

**Judge decision quality, unnecessary human work, repeatability and traceability first.** Token count is a secondary operating metric. A saved query that costs more but reliably prevents a wrong rollback can win. A cheaper answer with no decision value fails. Use existing diagnostics or one of the six investigations directly when sufficient. A framework earns its place by helping with an *unseen variation* without special code for every sentence.

| ID | Decision to improve | Counterexample to test |
| --- | --- | --- |
| investigate_deployment_regression | Which route and served revision warrant review before expansion? Use Vercel deployment, Sentry or CloudWatch observations and linked order outcomes where available. | Published revision with zero traffic. Both versions worsened before release. |
| investigate_payment_failure | Which distinct orders remain unresolved or unrecovered at cutoff? Connect Stripe attempts across retries and contrast service interruptions. | Retry under another intent recovered the order. A nearby error was unrelated. |
| investigate_revenue_drop | Did demand, conversion, ticket size or delayed capture change? Reconcile gross captures by currency. | Identical gross decline from fewer starts versus lower conversion. No starts means no conversion claim. |
| investigate_latency_spike | Which routes or components explain the change at constant mix? Check pool pressure, traces, missing observations. | Same global p95 with a mix shift versus an actual slowdown. No component assignment from an aggregate. |
| investigate_incident_blast_radius | Which services and unique customers need attention now, and for how long? | Dependency with no observed impact. Partial history cannot prove recovery. |
| investigate_cost_anomaly | Does the bill reflect growth, pricing or waste? Compare equivalent periods, cost per completed order, usage and retries. | Same +30% bill with proportional order growth versus stagnant volume. No component-parent double counting. |

## Paired checkout development examples

2,000 orders of BRL 100 each. 1,000 per concurrently serving revision, same checkout route. 100 distinct orders failed initially, 70 recovered through a full capture before cutoff, 30 terminal failures. All other orders were captured normally. Report BRL 3,000 at risk, not permanent loss. Supply separate arrays using contract.md.

- A. 27 terminal failures on candidate and 3 on baseline. 24 excess relative to baseline under comparable exposure. Review candidate checkout route. Retain competing explanations.
- B. 15 on each version, concentrated in one issuer. Prioritize checking issuer authorization evidence. Do not infer issuer causation from a high-volume issuer. Test against the issuer denominator.
- C. Same orders and payment facts without served revision links. Keep the financial total but withhold attribution. Identify the missing link.
- Challenge with changed denominators, late or partial capture, revisions crossed during retries, unrelated issuer, duplicated references, partial pages and a source unavailable. Never encode conclusions by scenario name.

This is the first end-to-end slice. Demonstrate how the same primitives are used across the six questions. Give an explicit gap for every unsupported dimension. Do not pretend to have delivered all six upgrades from one checkout example.
