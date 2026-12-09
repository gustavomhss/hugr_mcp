# Pre-deploy baseline — offline aggregate snapshot scope

The original live handler and regression tests are retained. It can discard failed project issue queries and label absent observations zero; a page limited to 100 issues is not an exact distinct unresolved-issue count. The replacement candidate consumes only operator-supplied, manifest-scoped aggregate counts.

The candidate `sentry_predeploy_issue_snapshot` accepts up to 40 unique non-sensitive project aliases, a supplied capture time, release/environment aliases, count basis and review threshold. A complete count is exact for the declared project/environment and distinct-issue basis; partial counts are deduplicated lower bounds. Unknown/not-found/unavailable counts are not zero. Only complete rows enter the threshold-share denominator. A partial lower bound can independently trigger a review flag. An exact combined total is available only when all selected project counts are complete. The combined observed lower bound assumes the operator's distinct project aliases are disjoint counting scopes. No score is produced without a complete row.

Score = above-threshold complete projects / complete selected projects. Confidence = complete / selected, not probability. Counts do not establish release readiness, security, impact or deployment causality. No provider requests, credentials, logs, individual issue content or mutation. The operator supplies authorized aggregate observations and their provenance; no live validation is claimed. This offline snapshot is the only proposed qualified implementation for this catalog ID. The legacy live handler remains unregistered; publication requires complete production CLI and install CI.

See [acceptance evidence](../../../../../evidence/sentry/predeploy_issue_snapshot.md).
