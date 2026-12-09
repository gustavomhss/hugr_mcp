# Triage Ledger

Source: adversarial triage of the original HuGR toolkit (500+ tools).

## Stripe Original
- 0 KEEP · 15 REFACTOR · 35 KILL
- Top REFACTOR: cancellation_spike_analysis, dispute_portfolio_review, ops_charge_refund_resolver, payment_3ds_diagnosis, webhook_health_investigation, fraud_coverage_gap_analysis, entitlement_rollout_verifier, price_migration_verifier, terminal_fleet_audit, payment_failure_triage

## Vercel Original
- 0 KEEP · 18 REFACTOR · 22 KILL
- Top REFACTOR: deployment_failure_triage, canary_rollback_context, edge_config_investigation, build_cache_health, broken_env_recovery_check, log_drain_health_check, firewall_incident_state, route_exposure_audit

## PagerDuty Original
- 0 KEEP · 12 REFACTOR · 22 KILL
- Top REFACTOR: deployment_rca, incident_context, incident_health_snapshot, alert_grouping_diagnosis, related_incident_audit, workflow_finder, escalation_resolver

## Sentry Original
- 0 KEEP · ~5 REFACTOR · ~5 KILL
- REFACTOR: alert_noise_audit, deploy_regression_report, incident_triage, issue_triage_and_forensics, release_regression_analysis

## Notes
The original tools scored 0 KEEP under the SOTA bar (numeric decision, onset, join, memory, impact, next_actions, degraded, skill). The REFACTOR list is the set that can be elevated with cross-provider joins. The KILL list is discarded.

New SOTA tools in this repo were built to the protocol bar from the start.
