# Product utility sieve — initial evidence ledger (2026-12-14)

**Status: discovery and historical accounting complete for the listed artifacts; new comparative qualification NOT_RUN.** No production features, release, registry edits, deletion or claims of superiority. Frozen checkout: `1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1`. The operator authorized a product-utility audit, not expansion. All priority labels are hypotheses for allocation of benchmark effort, not certification or product deletion decisions.

## 1. Evidence, not sunk cost

The original inventory contains 108 offline-qualified diagnostics, 129 historical designs and 22 unresolved refactor names. Offline qualification is correctness of the contract, not comparative value. The README describes 82 API-mode diagnostics, 26 local-only, and v1.4.0 with 8 Studio recipes + 39 compositions. Additional candidates and provider modes overlap, so counts below must not be added as unique tools. Live-account compatibility is not established for the general catalog.

Recomputed sums from retained JSON/JSONL at the frozen checkout (not new model inference; `correct` and rubric flags are the stored judgments, not independently regraded answers):

| Study | Raw correct / total | HuGR correct / total | Raw tokens | HuGR tokens | Change |
| --- | ---: | ---: | ---: | ---: | ---: |
| benchmarks/decisions/model.jsonl | 13/15 | 13/15 | 38547 | 45658 | 18.4% |
| benchmarks/decisions/scale.jsonl | 3/5 | 5/5 | 25768 | 16829 | -34.7% |
| benchmarks/latency/model.jsonl | 8/8 | 8/8 | 25227 | 26151 | 3.7% |

Utility48: 7/7 versus 7/7; 42278 versus 88293 presented request/result bytes including discovery, 18323 versus 43704 excluding discovery, 20 versus 23 operations. Bytes are not tokens. The early study exposed optional offline snapshots, not the current API collectors. Small-case cost regressions and exploratory large-case wins must both remain visible. Decisions/latency used one model, selected inputs and bounded output. The raw baseline returned one prepared selection, not a full native SQL/Python/provider workflow. The larger follow-ups were selected after early results: exploratory only.

Separately, the **open** [PR #120](https://github.com/gustavomhss/hugr_mcp/pull/120) at head `87c88c4ad6eba5d3ff080513149f5af26ad88cb7` reports 6/6 correct in both diagnostic and saved-query arms; 15 versus 6 MCP calls; 16,625 versus 18,060 tokens (+8.6%) after routing improvements. It is not a main-branch baseline or independently regraded here. It proposes 55 catalog questions plus three separately opt-in analyses. Treat lower call count without improved task economics as insufficient.

Sources: [catalog/inventory.json](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/catalog/inventory.json) · [packages/runtime/providers/composition/catalog.mjs](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/packages/runtime/providers/composition/catalog.mjs) · [packages/runtime/providers/composition/deep.mjs](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/packages/runtime/providers/composition/deep.mjs) · [benchmarks/decisions/model.jsonl](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/benchmarks/decisions/model.jsonl) · [benchmarks/decisions/scale.jsonl](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/benchmarks/decisions/scale.jsonl) · [benchmarks/latency/model.jsonl](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/benchmarks/latency/model.jsonl) · [benchmarks/utility48/results/summary.json](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/benchmarks/utility48/results/summary.json). See also [benchmarks/decisions/README.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/benchmarks/decisions/README.md), [benchmarks/latency/README.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/benchmarks/latency/README.md), [benchmarks/utility48/RESULTS.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/benchmarks/utility48/RESULTS.md) and [docs/smart-queries/deep.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/deep.md) (12/12 both deterministic arms, 45 vs 12 calls, more bytes in saved output).

### All retained model pairs

| Study | Case | Raw | HuGR | Raw tokens | HuGR tokens | Change |
| --- | --- | --- | --- | ---: | ---: | ---: |
| Decisions | `signed` | PASS | PASS | 2286 | 2626 | 14.9% |
| Decisions | `offset` | PASS | PASS | 2318 | 2663 | 14.9% |
| Decisions | `incomplete` | PASS | PASS | 2078 | 2485 | 19.6% |
| Decisions | `exposure` | PASS | PASS | 2578 | 3390 | 31.5% |
| Decisions | `tie` | PASS | PASS | 2517 | 3333 | 32.4% |
| Decisions | `thin` | PASS | PASS | 2300 | 3052 | 32.7% |
| Decisions | `overlap` | PASS | PASS | 2373 | 3133 | 32.0% |
| Decisions | `gaps` | PASS | PASS | 2411 | 3221 | 33.6% |
| Decisions | `point` | FAIL | FAIL | 3957 | 3844 | -2.9% |
| Decisions | `portfolio` | PASS | PASS | 2154 | 2939 | 36.4% |
| Decisions | `credits` | PASS | FAIL | 2100 | 3316 | 57.9% |
| Decisions | `currency` | PASS | PASS | 2083 | 2534 | 21.7% |
| Decisions | `retries` | PASS | PASS | 2750 | 3254 | 18.3% |
| Decisions | `unseen` | PASS | PASS | 2867 | 3218 | 12.2% |
| Decisions | `missing` | FAIL | PASS | 3775 | 2650 | -29.8% |
| Scale | `ledger120` | FAIL | PASS | 6447 | 2675 | -58.5% |
| Scale | `routes12` | PASS | PASS | 3305 | 4210 | 27.4% |
| Scale | `spans32` | FAIL | PASS | 4719 | 3130 | -33.7% |
| Scale | `bills150` | PASS | PASS | 6332 | 3718 | -41.3% |
| Scale | `orders24` | PASS | PASS | 4965 | 3096 | -37.6% |
| Latency | `linux` | PASS | PASS | 5046 | 3485 | -30.9% |
| Latency | `mix` | PASS | PASS | 3000 | 3204 | 6.8% |
| Latency | `hidden` | PASS | PASS | 3521 | 3916 | 11.2% |
| Latency | `new` | PASS | PASS | 3115 | 3267 | 4.9% |
| Latency | `tied` | PASS | PASS | 2626 | 3455 | 31.6% |
| Latency | `joint` | PASS | PASS | 2572 | 3265 | 26.9% |
| Latency | `missing` | PASS | PASS | 2747 | 2741 | -0.2% |
| Latency | `partial` | PASS | PASS | 2600 | 2818 | 8.4% |

## 2. Original 108: initial individual screening

P0 = test first; P1 = possible value, inspect contract and require discriminating scenario; P2 = likely commodity, no priority; Deferred = separate domain-specific evaluation. No item is labeled proven gold, redundant or removed solely by its name. This first pass uses inventory identity, provider documentation and prior study evidence; it is not a line-by-line code audit.

Counts: P1 55; P2 15; Deferred 26; P0 12. All 108 IDs accounted for.

| Canonical ID | Priority | Status | Why / next test |
| --- | --- | --- | --- |
| `aws-cloudwatch/alarm_triage` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-cloudwatch/filter_log_events` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-cloudwatch/get_metric_data` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-cloudwatch/get_metric_statistics` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-cloudwatch/log_error_investigation` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-cloudwatch/metric_anomaly_check` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-ec2/elastic_ip_inventory` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `aws-ec2/instance_health_triage` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `aws-ec2/network_interface_diagnosis` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-ec2/security_group_audit` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `aws-iam/policy_overprivilege_scan` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `aws-iam/role_permission_blast_radius` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `aws-lambda/concurrency_capacity_planner` | P0 | Candidate, not proven | Regional reservation and feasible capacity constraints. |
| `aws-lambda/event_source_triage` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-lambda/function_health_snapshot` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-lambda/function_url_exposure` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `aws-rds/db_cost_optimizer` | P0 | Candidate, not proven | Comparable resource-attributed cost versus utilization; compare native aggregates. |
| `aws-rds/db_event_log` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `aws-rds/db_instance_health` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `aws-security-ext/detective_finding_groups` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `aws-security-ext/macie_finding_summary` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `aws-security/guardduty_finding_details` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `aws-security/secrets_rotation_compliance` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `aws-security/vulnerability_triage` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `cloudflare/account_security_investigation` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `cloudflare/bgp_anomaly_investigation` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `cloudflare/campaign_ioc_investigation` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `cloudflare/connectivity_investigation` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `cloudflare/device_posture_triage` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `cloudflare/dlp_violation_triage` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `cloudflare/dns_incident_triage` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `cloudflare/emergency_network_triage` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `cloudflare/identity_incident_triage` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `cloudflare/incident_triage` | P0 | Candidate, not proven | Union of overlapping confirmed intervals with incomplete coverage. |
| `cloudflare/platform_incident_triage` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `cloudflare/sre_alert_investigation` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `cloudflare/threat_triage` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `cloudflare/waf_incident_triage` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `cloudflare/waf_rule_investigation` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `cloudflare/weekly_threat_landscape` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `cloudflare/worker_dependency_diagnosis` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `pagerduty/alert_grouping_diagnosis` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `pagerduty/deployment_rca` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `pagerduty/escalation_resolver` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `pagerduty/incident_automation_triage` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `pagerduty/incident_context` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `pagerduty/incident_health_snapshot` | P0 | Candidate, not proven | Historical affected-service intervals versus point observations. |
| `pagerduty/oncall_program_health_audit` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `pagerduty/related_incident_audit` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `pagerduty/required_field_audit` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `pagerduty/service_topology_snapshot` | P0 | Candidate, not proven | Directed reachability and partial graph; small-case utility was negative. |
| `pagerduty/status_post_ready` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `pagerduty/workflow_finder` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `sentry/alert_noise_audit` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `sentry/deploy_regression_report` | P0 | Candidate, not proven | Comparable exposure and volume-weighted rate arithmetic. |
| `sentry/error_backlog_overview` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `sentry/incident_triage` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `sentry/issue_triage_and_forensics` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `sentry/latency_spike_investigation` | P0 | Candidate, not proven | Fixed-mix quantiles and restoration scenarios; historical scale signal. |
| `sentry/postmortem_builder` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `sentry/pre_deploy_baseline_snapshot` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `sentry/prevent_security_context` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `sentry/release_regression_analysis` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `sentry/replay_evidence_harvest` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `stripe/account_capability_inspector` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `stripe/authorization_pattern_analysis` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `stripe/balance_fund_flow_reconciliation` | P0 | Candidate, not proven | Signed ledger and conservation; compare against SQL reconciliation. |
| `stripe/cancellation_spike_analysis` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `stripe/card_cancellation_verifier` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `stripe/dispute_portfolio_review` | P0 | Candidate, not proven | Reconcile amounts and state partitions; compare provider aggregates. |
| `stripe/entitlement_rollout_verifier` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `stripe/fraud_coverage_gap_analysis` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `stripe/ops_charge_refund_resolver` | P0 | Candidate, not proven | Reconcile captured amounts and independent approvals; test strict collection caps. |
| `stripe/payment_3ds_diagnosis` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `stripe/payment_failure_triage` | P0 | Candidate, not proven | Order/attempt recovery, deduplication and uncertain states. |
| `stripe/price_migration_verifier` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `stripe/terminal_fleet_audit` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `stripe/transaction_dispute_evidence_chain` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `stripe/webhook_delivery_lag_vs_edge` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `supabase/connection_pool_diagnostics` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `supabase/edge_deploy_readiness` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `supabase/fleet_cost_audit` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `supabase/incident_triage` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `supabase/jwt_rotation_scope` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `supabase/network_threat_view` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `supabase/pitr_restore_readiness` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `supabase/replica_scale_readiness` | P0 | Candidate, not proven | Projected connection budget with measured headroom. |
| `supabase/schema_deploy_gate` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `supabase/session_compromise_assessment` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `supabase/storage_compliance_snapshot` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/access_group_restructure_audit` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/artifact_storage_audit` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/broken_env_recovery_check` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/build_cache_health` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/canary_health_snapshot` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/canary_rollback_context` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/check_gated_promotion` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/deployment_failure_triage` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `vercel/edge_config_investigation` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/feature_flag_deployment_state` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |
| `vercel/firewall_bypass_audit` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `vercel/firewall_incident_state` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `vercel/log_drain_health_check` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `vercel/route_exposure_audit` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `vercel/sandbox_incident_inspector` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `vercel/ssl_cert_health` | P2 | Likely commodity / verify | Start with an official provider read or native aggregate; test only if a difficult decision is identified. |
| `vercel/sso_lockout_diagnosis` | Deferred | Separate domain review | No comparative utility conclusion in this first-pass non-security benchmark. |
| `vercel/webhook_registration_check` | P1 | Unproven | Inspect actual input/output contract, acquisition burden and whether an ordinary SQL/Python/provider query suffices. |

## 3. Compositions and Studio

39 composition IDs below extracted from the frozen source, 24 legacy + 15 multi-source. P1 composition candidates are screening choices, not measured winners. P2 recipes remain available but should not expand before proof. Compare C directly to B, not only against raw; count acquisition and discovery. Eight additional Studio recipes are listed separately by documented question.

| Composition ID | First-pass priority |
| --- | --- |
| `build_growth` | P2: optional recipe, no presumption of incremental value |
| `release_churn` | P2: optional recipe, no presumption of incremental value |
| `rollback_conflict` | P2: optional recipe, no presumption of incremental value |
| `flag_promotion` | P2: optional recipe, no presumption of incremental value |
| `release_baseline` | P2: optional recipe, no presumption of incremental value |
| `edge_release` | P2: optional recipe, no presumption of incremental value |
| `replica_rollout` | P2: optional recipe, no presumption of incremental value |
| `migration_capacity` | P2: optional recipe, no presumption of incremental value |
| `shift_handoff` | P2: optional recipe, no presumption of incremental value |
| `response_trace` | P2: optional recipe, no presumption of incremental value |
| `communication_gap` | P2: optional recipe, no presumption of incremental value |
| `postmortem_timing` | P2: optional recipe, no presumption of incremental value |
| `failover_coverage` | P2: optional recipe, no presumption of incremental value |
| `interruption_notices` | P2: optional recipe, no presumption of incremental value |
| `queue_delivery` | P2: optional recipe, no presumption of incremental value |
| `migration_alignment` | P2: optional recipe, no presumption of incremental value |
| `rollout_blind_spot` | P2: optional recipe, no presumption of incremental value |
| `seasonal_errors` | P2: optional recipe, no presumption of incremental value |
| `triage_backlog` | P2: optional recipe, no presumption of incremental value |
| `incident_evidence` | P2: optional recipe, no presumption of incremental value |
| `checkout_friction` | P2: optional recipe, no presumption of incremental value |
| `dispute_coverage` | P2: optional recipe, no presumption of incremental value |
| `billing_reconciliation` | P1: candidate for composition comparison |
| `issuing_followup` | P2: optional recipe, no presumption of incremental value |
| `release_hidden_growth` | P2: optional recipe, no presumption of incremental value |
| `cutover_review` | P1: candidate for composition comparison |
| `incident_record_gaps` | P1: candidate for composition comparison |
| `outage_communications` | P2: optional recipe, no presumption of incremental value |
| `shift_triage` | P2: optional recipe, no presumption of incremental value |
| `maintenance_recovery` | P2: optional recipe, no presumption of incremental value |
| `reporting_clock_conflict` | P2: optional recipe, no presumption of incremental value |
| `checkout_mix_review` | P1: candidate for composition comparison |
| `delivery_denominator` | P1: candidate for composition comparison |
| `settlement_exceptions` | P1: candidate for composition comparison |
| `dispute_evidence_gaps` | P2: optional recipe, no presumption of incremental value |
| `worker_capacity` | P1: candidate for composition comparison |
| `partition_cutover` | P1: candidate for composition comparison |
| `release_ownership` | P2: optional recipe, no presumption of incremental value |
| `recovery_handoff` | P2: optional recipe, no presumption of incremental value |

Studio: paid orders; order reconciliation; verified order change; completed work; count reconciliation; verified change; cloud usage cost; checkout overlap. First priority: cross-source reconciliation and semantic compatibility; defer basic compare/status recipes unless repeated workflow or setup savings are measurable.

Six original investigations: investigate_revenue_drop, investigate_deployment_regression, investigate_latency_spike, investigate_incident_blast_radius, investigate_cost_anomaly, investigate_payment_failure. Retain as candidates, with latency mix, impact intervals and signed ledger/recovery first. [docs/investigations.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/investigations.md)

Additional candidate lanes (not counted as unique original tools): Revenue REV-10/01/06/04; Performance PERF-01/03/08/02; Release four opt-in catalog entries; Incidents OPS-01/04/10/11/12; Efficiency EFF-03/02. All remain unproven for operator/model utility. Start with reconciliation, confirmed interval history, bounded exposure, joint capacity; other candidates remain opt-in. Performance and efficiency docs describe checkout-only availability. [docs/smart-queries/01-revenue/IMPLEMENTATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/01-revenue/IMPLEMENTATION.md) · [docs/smart-queries/02-performance/IMPLEMENTATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/02-performance/IMPLEMENTATION.md) · [docs/smart-queries/03-releases/QUALIFICATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/03-releases/QUALIFICATION.md) · [docs/smart-queries/04-incidents/INTEGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/04-incidents/INTEGRATION.md) · [docs/smart-queries/05-efficiency/IMPLEMENTATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/05-efficiency/IMPLEMENTATION.md).

## 4. Integrations: 49 target slots, not 49 unique products

| Lane | Target slots | First-pass evaluation |
| --- | ---: | --- |
| Data | 12: PostgreSQL, MySQL, REST, GraphQL, CSV, JSON, Parquet, S3, BigQuery, Snowflake, ClickHouse, MongoDB | Infrastructure by default. Reconciliation, denominator coverage and portable contract only if materially easier than native SQL and local analysis. BigQuery/Snowflake fixture-only per receipt. |
| Delivery | 14: GitHub, GitLab, CircleCI, Linear, Jira, Slack, Teams, Kubernetes, Google Cloud, Azure, DigitalOcean, Railway, Render, Fly.io | Infrastructure; test same-revision recovery/exposure under conflicting evidence first. Basic selected status and receipt checks low priority. |
| Commerce | 12 new targets: PostHog, Mixpanel, Amplitude, Google Analytics, HubSpot, Intercom, Salesforce, Zendesk, Paddle, Mercado Pago, Shopify, AbacatePay, Stripe (additional reference/overlap) | Target count follows delivery receipt (12 new commerce targets; Stripe reference is additional and overlaps original). Test payment/ledger and cross-provider equivalence first, routine selected CRM status low priority. |
| Observability | 11: Datadog, Grafana, Prometheus, New Relic, Loki, Honeycomb, OpenTelemetry, OpenAI, Anthropic, OpenRouter, Langfuse | Infrastructure; test metric equivalence, histogram bounds, usage/cost deduplication and missing telemetry first. Simple threshold and count lookups low priority. |

Commerce wording: 12 documented targets including Shopify, AbacatePay and the other commerce providers before the Stripe reference; Stripe is separately listed in the receipt. Verify exact provider ID manifests before computing a union. Many adapters are deliberately constrained to preselected records, small result ceilings, fixed query contracts, local evidence or simulated providers. They are not a general integration layer. Test the actual supported envelope, not hypothetical unrestricted volume.

Sources: [docs/smart-queries/integrations/01-data/ENTREGA.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/integrations/01-data/ENTREGA.md) · [docs/smart-queries/integrations/02-delivery/ENTREGA.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/integrations/02-delivery/ENTREGA.md) · [docs/smart-queries/integrations/03-commerce/ENTREGA.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/integrations/03-commerce/ENTREGA.md) · [docs/smart-queries/integrations/04-observability/ENTREGA.md](https://github.com/gustavomhss/hugr_mcp/blob/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/docs/smart-queries/integrations/04-observability/ENTREGA.md).

## 5. Decision protocol — freeze before new runs

See [PROTOCOL.md](PROTOCOL.md). Do not treat lack of model credentials, live data or a missing adapter as a product win. No new feature implementation, mass deletion, release or marketing claim. Maintain the OSS artifact as available while evidence is gathered.
