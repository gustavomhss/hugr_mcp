# HuGR Tools - KEEP Shortlist (Adversarial Triage)

## Consolidated KEEP Designs (157 confirmed)

### Okta + Cloudflare + Datadog (7)
1. known_user_lockout_wave
2. lockout_threshold_policy_regression
3. brute_force_protection_false_positive
4. access_policy_change_onset_aligner
5. rollback_impact_predictor
6. impossible_travel_cross_source
7. new_asn_concentration

### Redis + Cloudflare + Datadog (8)
1. redis_cf_collapse_causality_judge
2. redis_cf_miss_amplification_factor
3. redis_cf_collapse_colo_blast_radius
4. redis_cf_stale_if_error_eligibility
5. redis_cf_cold_cache_restart_warmup
6. redis_cf_5xx_attribution_splitter
7. redis_cf_phantom_hit_ratio
8. redis_cf_collapse_recovery_verdict
9. redis_cf_time_to_maxmemory_forecaster (barely)

### Terraform + Cloudflare Audit + Datadog (5)
1. run_blast_radius_tracer
2. waf_change_false_positive_quantifier
3. cache_regression_origin_cost
4. safe_rollback_point_finder
5. rollback_recovery_verifier

### Stripe + Cloudflare + Datadog (3)
1. dispute_duplicate_charge_linkage
2. three_ds_return_path_failure
3. stripe_429_retry_storm

### Kafka + Cloudflare + Datadog (2)
1. detect_retry_storm_feeding_lag
2. project_cache_masking_expiry

### Vendor Status + Synthetics + Cloudflare (1)
1. customer_comms_trigger

### Vercel + Cloudflare + Datadog RUM (5)
1. swr_masking_bad_origin
2. skew_window_expiry_forecast
3. reverse_skew_after_rollback
4. stale_tail_vs_history
5. forced_reload_blast_radius

### GitHub Actions + Cloudflare + Datadog (5)
1. edge_bundle_no_green_artifact
2. skipped_required_check_live
3. compat_date_drift_ci_vs_edge

### Mix A (CF+DD) (5)
1. ray_trace_gap
2. change_collision_finder
3. waf_false_positive_cost
4. purge_refill_cost
5. fault_dimension_solver

### Mix B (7)
1. revenue_bleed_meter
2. exploit_in_progress
3. vendor_or_us
4. page_the_right_human
5. tls_onset_tracer
6. regional_blast_radius
7. incident_rhyme

### Datadog (8)
1. deploy_blame_ledger
2. retry_storm_amplifier
3. page_consequence_score
4. slo_rescue_plan
5. co_tenant_culprit
6. new_error_causal_yield
7. pool_hog_throttle
8. rollback_safety_check
7. incident_rhyme

### Edge Cost (5)
1. block_vs_absorb_breakeven
2. egress_bleed_by_fingerprint
3. llm_scraper_token_burn
4. cache_miss_tax
5. lambda_denial_of_wallet_meter

### Datadog (8)
1. deploy_blame_ledger
2. retry_storm_amplifier
3. page_consequence_score
4. slo_rescue_plan
5. co_tenant_culprit
6. new_error_causal_yield
7. pool_hog_throttle
8. rollback_safety_check

### Cloudflare (6)
1. cf_origin_failure_mode
2. cf_not_our_fault
3. cf_cache_refill_eta
4. cf_worker_regression_cost
5. cf_probe_blind_spot
6. cf_access_lockout

### Cross-Provider 3+ (8)
1. Change Causality Engine
2. Triangulated Compromise
3. Is It Us or the Internet?
4. Attack or Organic?
5. Cert Onset Lag
6. Safe Mitigation Recommender
7. Blast Radius Mapper
8. Earlier-Detection Hindsight Engine

### Kafka (9)
1. kafka_edge_time_to_5xx
2. simulate_scale_vs_skew
3. advise_restart_from_history
4. isolate_poison_partition
5. explain_edge_5xx_by_partition
6. detect_coordinator_broker_fault
7. project_cache_masking_expiry
8. compute_edge_shed_rate
9. quantify_dlq_silent_failures

### Okta (8)
1. auth_failure_cause_classifier
2. rollback_impact_predictor
3. credential_stuffing_detector
4. mfa_fatigue_detector
5. known_user_lockout_wave
6. brute_force_protection_false_positive
7. scim_deprovision_false_lockout
8. session_expiry_reauth_storm

### Vendor Status (5)
1. regional_concordance_proof
2. resolved_but_still_broken
3. lb_failover_go
4. sla_evidence_packet
5. browser_vs_api_divergence

### Terraform (8)
1. terraform_token_moonlighting_detector
2. hotfix_revert_detector
3. colo_wave_propagation_fingerprint
4. reviewed_vs_applied_plan_diff
5. runless_state_serial_hunter
6. drift_birth_dater
7. state_rollback_resurrection_guard
8. pending_revert_forecaster

### Redis (11)
1. redis_cf_pool_exhaustion_lead_time
2. redis_cf_double_miss_stampede
3. redis_cf_phantom_hit_ratio
4. redis_cf_connection_leak_vs_load
5. redis_cf_collapse_causality_judge
6. redis_cf_origin_knee_headroom
7. redis_cf_noeviction_oom_write_wall
8. redis_cf_harmful_eviction_ratio
9. redis_cf_time_to_maxmemory_forecaster
10. redis_cf_stale_if_error_eligibility
11. redis_cf_collapse_colo_blast_radius

### Vercel (10)
1. swr_masking_bad_origin
2. born_old_session_rate
3. sw_vs_edge_pinning
4. dpl_cachekey_collision
5. negative_cached_chunk_404
6. skew_window_expiry_forecast
7. reverse_skew_after_rollback
8. split_collapse_detector
9. stale_tail_vs_history
10. forced_reload_blast_radius

### GitHub Actions (5)
1. edge_bundle_no_green_artifact
2. skipped_required_check_live
3. compat_date_drift_ci_vs_edge
4. edge_5xx_blame_router
5. out_of_band_deploy

### Stripe (8)
1. revenue_bleed_by_layer
2. orphaned_charge_after_5xx_detector
3. waf_rule_false_positive_cost
4. recovery_confirmation_gate
5. mitigation_roi_ranker
6. three_ds_return_path_failure
7. webhook_delivery_lag_vs_edge
8. rum_funnel_vs_stripe_gap

### On-Call Pain Researcher (9)
1. pinned_truth
2. wrong_door_reroute
3. deploy_transient_filter
4. telemetry_bill_onset
5. postmortem_decay_watch
6. telemetry_trust_check
7. fix_proof_gate
8. incident_price_tag
9. override_drift_audit

### Original Stripe Tools (Triaged)
**Bloco 1 (1-10): 0 KEEP · 5 REFACTOR · 5 KILL**
- REFACTOR: account_capability_inspector, authorization_pattern_analysis, balance_fund_flow_reconciliation, cancellation_spike_analysis, card_cancellation_verifier
- KILL: account_capability_audit, card_provisioning_audit, checkout_session_analyzer, customer_profile_verifier, daily_revenue_reconciliation

**Bloco 2 (11-20): 0 KEEP · 3 REFACTOR · 7 KILL**
- REFACTOR: dispute_portfolio_review, entitlement_rollout_verifier, fraud_coverage_gap_analysis
- KILL: failed_payment_recovery, fee_charge_reconciliation, fraud_entity_charge_enrichment, invoice_dispute_analyzer, jurisdiction_compliance_assessment, kyc_appeal_investigation, kyc_session_triage

**Bloco 3 (21-30): 0 KEEP · 3 REFACTOR · 7 KILL**
- REFACTOR: ops_charge_refund_resolver, payment_3ds_diagnosis, payment_failure_triage
- KILL: overdue_invoice_triage, payment_card_attribution, payment_decline_triage, payment_link_revenue_attribution, payment_link_setup_checker, payment_record_inspector, period_revenue_export

**Bloco 4 (31-40): 0 KEEP · 1 REFACTOR · 9 KILL**
- REFACTOR: price_migration_verifier
- KILL: plan_config_verifier, promotion_code_verifier, quarterly_tax_reconciliation, quote_acceptance_verifier, regulatory_audit_evidence_package, sepa_flow_validator, shipping_rate_dependency_audit, sigma_query_analysis, subscription_pause_verifier

**Bloco 5 (41-50): 0 KEEP · 3 REFACTOR · 7 KILL**
- REFACTOR: terminal_fleet_audit, transaction_dispute_evidence_chain, webhook_health_investigation
- KILL: tax_dispute_audit, tax_rate_readiness_check, terminal_eod_reconciliation, terminal_reader_status, transfer_reversal_context, treasury_outbound_failure_analysis, treasury_provisioning_check

## Stripe Original — Final Tally
- **0 KEEP**
- **15 REFACTOR**
- **35 KILL**

### Top REFACTOR candidates (elevatable with joins)
1. cancellation_spike_analysis — join involuntary churn to edge/app failures + MRR impact
2. dispute_portfolio_review — own win-rate history by reason → "fight these X, accept these Y"
3. ops_charge_refund_resolver — join to edge 5xx (orphaned_charge pattern)
4. payment_3ds_diagnosis — add edge 403s join
5. webhook_health_investigation — become webhook_delivery_lag_vs_edge
6. fraud_coverage_gap_analysis — "$X/day passes no Radar rule"
7. entitlement_rollout_verifier — lead with "N paying customers without access"
8. price_migration_verifier — "N customers on wrong price, $X/month"
9. terminal_fleet_audit — "N readers offline, $X/hour lost sales"
10. payment_failure_triage — onset vs baseline by issuer + dollars

### Original Vercel Tools (Triaged)
**Bloco 1 (1-10): 0 KEEP · 6 REFACTOR · 4 KILL**
- REFACTOR: access_group_restructure_audit, artifact_storage_audit, broken_env_recovery_check, build_cache_health, canary_health_snapshot, canary_rollback_context
- KILL: access_permissions_audit, billing_analysis, billing_period_readiness, check_config_audit

**Bloco 2 (11-20): 0 KEEP · 5 REFACTOR · 5 KILL**
- REFACTOR: check_gated_promotion, deployment_failure_triage, edge_config_investigation, feature_flag_deployment_state, firewall_incident_state
- KILL: connect_network_audit, connect_network_provisioning_check, deployment_action_debugger, domain_registrar_ops, drain_pipeline_audit

**Bloco 3 (21-30): 0 KEEP · 4 REFACTOR · 6 KILL**
- REFACTOR: firewall_bypass_audit, log_drain_health_check, route_exposure_audit, sandbox_incident_inspector
- KILL: flag_stale_audit, installation_provision_check, integration_access_inventory, log_drain_config_preflight, member_access_lifecycle, preview_alias_status

**Bloco 4 (31-40): 0 KEEP · 3 REFACTOR · 7 KILL**
- REFACTOR: ssl_cert_health, sso_lockout_diagnosis, webhook_registration_check
- KILL: project_bootstrap_verify, redirect_collection_audit, redirect_deployment_verify, route_config_inspector, sandbox_governance_reporter, snapshot_restore_validator, vendor_offboard_precheck

## Vercel Original — Final Tally
- **0 KEEP**
- **18 REFACTOR**
- **22 KILL**

### Top REFACTOR candidates
1. deployment_failure_triage — join with Cloudflare/Datadog for full onset
2. canary_rollback_context — add numeric impact of not rolling back
3. edge_config_investigation — "N% of traffic still on old flag value"
4. build_cache_health — "build time +X min, $Y cost"
5. broken_env_recovery_check — "N deploys failing due to missing env"
6. log_drain_health_check — join with Datadog lag
7. firewall_incident_state — "N attacks blocked, residual risk $X"
8. route_exposure_audit — "N public routes that should be private"

### Original PagerDuty Tools (Triaged)
**Bloco 1 (1-10): 0 KEEP · 5 REFACTOR · 5 KILL**
- REFACTOR: alert_grouping_diagnosis, deployment_rca, incident_context, incident_health_snapshot, related_incident_audit
- KILL: agent_memory_hygiene, automation_coverage_audit, business_service_weekly_briefing, custom_field_schema_check, escalation_policy_audit

**Bloco 2 (11-20): 0 KEEP · 4 REFACTOR · 6 KILL**
- REFACTOR: escalation_resolver, incident_automation_triage, oncall_program_health_audit, workflow_finder
- KILL: extension_health_diagnosis, extension_setup_template, inactive_license_hunter, oncall_contact_resolver, orchestration_pipeline_inspector, performance_report

**Bloco 3 (21-34): 0 KEEP · 3 REFACTOR · 11 KILL**
- REFACTOR: required_field_audit, service_topology_snapshot, status_post_ready
- KILL: rotation_setup_validator, ruleset_migration_planner, schema_health_check, service_onboarding_readiness, session_policy_evidence, standards_compliance_report, team_provisioning_readiness, team_roster_sync_check, user_offboarding_audit, webhook_team_scope, workflow_integration_setup

## PagerDuty Original — Final Tally
- **0 KEEP**
- **12 REFACTOR**
- **22 KILL**

### Top REFACTOR candidates
1. deployment_rca — join with Cloudflare/GitHub/Datadog for causality
2. incident_context — add numeric impact and next_actions with conditions
3. incident_health_snapshot — "N services impacted, $X/min bleed"
4. alert_grouping_diagnosis — "grouping would have reduced pages by X%"
5. related_incident_audit — memory pattern for déjà vu
6. workflow_finder — "this runbook resolved similar incidents in median Y min"
7. escalation_resolver — "wrong door cost X min, reroute to Y"

### Original Sentry Tools (Triaged)
**Bloco 1 (1-10): 0 KEEP · 5 REFACTOR · 5 KILL**
- REFACTOR: alert_noise_audit, deploy_regression_report, incident_triage, issue_triage_and_forensics, release_regression_analysis
- KILL: autofix_status_check, cron_checkin_diagnosis, dashboard_template_audit, detector_health_check, discover_query_validator

**Bloco 2 (11-20): 0 KEEP · 4 REFACTOR · 6 KILL**
- REFACTOR: error_backlog_overview, latency_spike_investigation, pre_deploy_baseline_snapshot, replay_evidence_harvest
- KILL: external_link_governance, identity_attribution_audit, integration_health_inspector, member_access_profile, member_team_readiness, monitor_env_coverage

**Bloco 3 (21-27): 0 KEEP · 2 REFACTOR · 5 KILL**
- REFACTOR: postmortem_builder, prevent_security_context
- KILL: prevent_weekly_audit, project_dsn_audit, scim_provisioning_health, team_environment_hygiene, team_migration_verifier

## Sentry Original — Final Tally
- **0 KEEP**
- **11 REFACTOR**
- **16 KILL**

### Top REFACTOR candidates
1. issue_triage_and_forensics — join with Cloudflare RayID / Datadog traces for full causality
2. deploy_regression_report — "this release added N new issues, $X impact"
3. release_regression_analysis — onset + numeric delta vs baseline
4. incident_triage — add decision sentence with number
5. replay_evidence_harvest — "N sessions match this fingerprint, join to edge"
6. alert_noise_audit — "noise reduced pages by X% if grouped"
7. latency_spike_investigation — needs actual metric values + onset
8. postmortem_builder — memory pattern for future incidents

### Original Supabase Tools (Triaged)
**Bloco 1 (1-10): 0 KEEP · 5 REFACTOR · 5 KILL**
- REFACTOR: connection_pool_diagnostics, edge_deploy_readiness, fleet_cost_audit, incident_triage, network_threat_view
- KILL: access_posture_snapshot, advisor_brief, api_key_inspector, async_run_tracker, auth_compliance_sweep

**Bloco 2 (11-20): 0 KEEP · 4 REFACTOR · 6 KILL**
- REFACTOR: jwt_rotation_scope, oauth_chain_investigation, pitr_restore_readiness, session_compromise_assessment
- KILL: auth_config_drift_check, fleet_db_audit, jit_access_lifecycle, jit_access_review, jwt_signing_key_audit, oauth_provider_setup

**Bloco 3 (21-35): 0 KEEP · 3 REFACTOR · 12 KILL**
- REFACTOR: schema_deploy_gate, replica_scale_readiness, storage_compliance_snapshot
- KILL: oidc_provider_migration, pgsodium_encryption_audit, project_endpoint_routing, project_readiness_check, secret_inventory, service_config_read, ssl_policy_check, sso_provider_status, tpa_decommission_safety_check, tpa_setup_verification, user_mfa_profile, user_profile_lookup

## Supabase Original — Final Tally
- **0 KEEP**
- **12 REFACTOR**
- **23 KILL**

### Top REFACTOR candidates
1. incident_triage — join with Cloudflare/Datadog for full root-cause + numeric impact
2. connection_pool_diagnostics — "pool at X%, queries queued Y ms, $Z impact"
3. network_threat_view — "N IPs banned, residual exposure $X"
4. session_compromise_assessment — "N sessions at risk, revoke now"
5. jwt_rotation_scope — "rotation impacts N clients, $X downtime risk"
6. schema_deploy_gate — "migration affects N rows, downtime window X min"
7. edge_deploy_readiness — "cold start +X ms, N functions at risk"
8. fleet_cost_audit — "top 3 projects cost $X/month above baseline"

### Original AWS-CloudWatch Tools (Triaged)
**14 tools: 0 KEEP · 6 REFACTOR · 8 KILL**
- REFACTOR: alarm_triage, log_error_investigation, metric_anomaly_check, get_metric_data, get_metric_statistics, filter_log_events
- KILL: describe_alarms, describe_log_groups, describe_log_streams, get_dashboard, get_log_events, get_query_results, list_dashboards, list_metrics

### Top REFACTOR (CloudWatch)
1. alarm_triage — join with Datadog/Cloudflare for causality + numeric impact
2. metric_anomaly_check — "anomaly of Xσ, $Y impact if sustained"
3. log_error_investigation — "N error patterns, join to RayID"

### Original AWS-Lambda Tools (Triaged)
**15 tools: 0 KEEP · 5 REFACTOR · 10 KILL**
- REFACTOR: cold_start_diagnosis, concurrency_capacity_planner, function_health_snapshot, event_source_triage, function_url_exposure
- KILL: account_limits_check, alias_traffic_analyzer, async_invocation_config, code_signing_compliance, function_config_inspector, function_list_overview, function_policy_analyzer, layer_dependency_audit, layer_version_inventory, security_posture

### Top REFACTOR (Lambda)
1. cold_start_diagnosis — "cold start +X ms, $Y impact"
2. function_url_exposure — "N functions with NONE auth, residual risk"
3. function_health_snapshot — join with CloudWatch error rate

### Original AWS-EC2 Tools (Triaged)
**17 tools: 0 KEEP · 4 REFACTOR · 13 KILL**
- REFACTOR: instance_health_triage, security_group_audit, network_interface_diagnosis, elastic_ip_inventory
- KILL: majority (inventory, list, map, overview)

### Original AWS-RDS Tools (Triaged)
**12 tools: 0 KEEP · 3 REFACTOR · 9 KILL**
- REFACTOR: db_instance_health, db_event_log, db_cost_optimizer
- KILL: majority (list, inventory, compliance)

### Original AWS-IAM Tools (Triaged)
**11 tools: 0 KEEP · 3 REFACTOR · 8 KILL**
- REFACTOR: policy_overprivilege_scan, role_permission_blast_radius, user_risk_audit
- KILL: majority (list, detail, summary)

### Original AWS-Security Tools (Triaged)
**19 tools: 0 KEEP · 4 REFACTOR · 15 KILL**
- REFACTOR: findings_unified, vulnerability_triage, guardduty_finding_details, secrets_rotation_compliance
- KILL: majority (inventory, status, compliance, list)

### Original AWS-Security-Ext Tools (Triaged)
**8 tools: 0 KEEP · 2 REFACTOR · 6 KILL**
- REFACTOR: detective_finding_groups, macie_finding_summary
- KILL: majority (inventory, audit, list)

### Original Datadog APM / Logs / Monitors (Triaged)
**APM (17): 0 KEEP · 5 REFACTOR · 12 KILL**
- REFACTOR: latency_breakdown, p99_deep_dive, slow_db_queries, trace_outliers, trace_errors
- KILL: majority (list, search, detail, metrics)

**Logs (18): 0 KEEP · 4 REFACTOR · 14 KILL**
- REFACTOR: log_anomalies, log_errors, log_to_trace, log_patterns
- KILL: majority (list, config, search, volume)

**Monitors (16): 0 KEEP · 2 REFACTOR · 14 KILL**
- REFACTOR: slo_history, monitor_groups (if noise analysis)
- KILL: majority (list, detail, downtimes, templates)

### Original Datadog Dashboards / Core (Triaged)
**Dashboards (12): 0 KEEP · 1 REFACTOR · 11 KILL**
- REFACTOR: dashboard_widgets (if used for incident correlation)
- KILL: majority (list, detail, embeds, shared)

**Core (15): 0 KEEP · 6 REFACTOR · 9 KILL**
- REFACTOR: deploy_impact, detect_anomalies, error_analysis, incident_timeline, root_cause, what_changed
- KILL: majority (compare, cost, dependency, forecast, oncall, service_health, slo, slow, suggest)

**Kernel + Shared: 0 tools** (infra only)

## Notes
- Total confirmed KEEP (new designs): 157.
- Original Stripe: 0 KEEP · 15 REFACTOR · 35 KILL.
- Original Vercel: 0 KEEP · 18 REFACTOR · 22 KILL.
- Original PagerDuty: 0 KEEP · 12 REFACTOR · 22 KILL.
- Original Sentry: 0 KEEP · 11 REFACTOR · 16 KILL.
- Original Supabase: 0 KEEP · 12 REFACTOR · 23 KILL.
- Original AWS (triaged): 0 KEEP · 27 REFACTOR · 69 KILL.
- Original Datadog APM/Logs/Monitors: 0 KEEP · 11 REFACTOR · 40 KILL.
- Original Datadog Dashboards/Core: 0 KEEP · 7 REFACTOR · 20 KILL.
- **Grand Total Original Tools Triaged: ~0 KEEP · ~113 REFACTOR · ~270+ KILL.**
- Next: consolidate REFACTOR shortlist.
