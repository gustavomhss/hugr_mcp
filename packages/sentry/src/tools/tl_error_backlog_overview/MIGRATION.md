# Error backlog overview — offline review scope

The original live handler and regression tests remain unchanged. Failed per-project queries may disappear from its output, and an empty truncated page does not certify an empty backlog. Missing assignee metadata and invalid timestamps also need distinct treatment.

The candidate `sentry_backlog_review_snapshot` accepts at most 40 explicitly supplied unique aliases for unresolved high/medium-priority issues, an as-of timestamp, a staleness threshold and a sample completeness declaration. It accepts no issue titles, stack traces, logs, contact details, owner identities or credentials. Ownership is assigned, unassigned or unknown; last-seen may be unknown. Stale is age strictly greater than the supplied number of days. Both known staleness and ownership are required to enter the score denominator; partial evidence can still flag a row for review. Empty or unassessable selections produce an explicit not-scored result.

Score = flagged / assessable observed issues. Confidence = assessable / observed (metadata coverage, not probability or full-backlog coverage). A partial sample is always disclosed, even with complete row metadata. No extrapolation, priority escalation, vulnerability assessment, account queries, file reads, or mutation. This does not certify live Sentry integration. This offline snapshot is the only proposed qualified implementation for this catalog ID. The legacy live handler remains unregistered; publication requires complete production CLI and install CI.

See [acceptance evidence](../../../../../evidence/sentry/backlog_review_snapshot.md).
