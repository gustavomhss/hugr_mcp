# Final comparison of the remaining 61 offline IDs

Eight parallel work assignments covered the outstanding queue once. The [inventory](../../../catalog/inventory.json) remains authoritative. This review adds **29 local synthetic pilots** and **32 documentary scope reviews**. Together with the previous 47 partial pilots this accounts for 108 IDs. The public registry is unchanged. No provider account, production workload, model or live collection path was exercised.

## Results

All four paths reproduced 174 literal answers and identical normalized evidence. With the short server answer, client calls fell from 198 to 174 (12.12% fewer), while total logical SDK bytes rose from 191,659 to 210,295 (9.72% more). All paths still performed 198 internal fixture reads. None of these byte counts estimates tokens or latency.

| Delivery | Calls | Argument bytes | Call requests | Call results | List requests | List results | Total bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Individual observations | 198 | 20,726 | 39,608 | 73,217 | 1,680 | 77,154 | 191,659 |
| One evidence batch | 174 | 4,578 | 20,826 | 154,790 | 1,680 | 73,206 | 250,502 |
| Full composite | 174 | 4,578 | 21,348 | 179,274 | 1,680 | 73,728 | 276,030 |
| Concise composite | 174 | 4,578 | 21,348 | 113,539 | 1,680 | 73,728 | 210,295 |

Arguments are already part of call requests. The [measurement method](../acquisition-eight.md) charges each logical SDK request and result in UTF-8 JSON. Each of six rounds discovers 29 tools across eight sessions (seven groups of four and one singleton). Calls overlap across sessions. The cap remains four per session. The direct client receives one text copy of each observation. The concise composite preserves the answer in text and evidence in structured content. Clients discarding structured data need the full fallback.

## Which work moved to the server?

The breakdown excludes shared discovery. Of 174 cases, 41 produced fewer bytes in the concise path.

- **24 cases needed two reads.** Client calls fell from 48 to 24. Traffic fell 3.31%, from 23,660 to 22,878 bytes. Only 13 cases shrank. Missing observations and early stops affect which cases require two reads.
- **150 cases needed one read.** Each path required 150 client calls. Traffic grew 25.62%, from 89,165 to 112,009 bytes. Only 28 cases shrank.

Six pilots eliminated at least one call. They combine refund rows with an expected ledger, field-presence labels with requirements, migration records with an ordered plan, two UI flag manifests, toy issue references with an alias index, or subscription observations with an expected event set. Only the Vercel flag comparison and Sentry toy reference join also lowered aggregate call bytes among those six. Vercel release-target comparison lowered bytes without eliminating calls. The other 26 pilots increased aggregate call traffic.

**Decision.** Keep the existing offline boundary. Prioritize independent task tests for joins that avoid client work. For one-read tasks, require evidence of fewer interpretation errors or less preparation before recommending an extra interface. Many inputs already contain host-normalized selections. The cost of producing them is outside the experiment. Client and server share evaluation code, so agreement alone cannot rule out a shared error. The separate [Utility48 results](../../../benchmarks/utility48/RESULTS.md) retain their own independent-consumer scope.

## Reproduction and review

Run in an installed source checkout.

```sh
pnpm --filter @hugr/mcp-runtime exec vitest run --maxWorkers=2 test/utility/completion/
pnpm --filter @hugr/mcp-runtime run demo:completion
```

The [test-only registry](../../../packages/runtime/test/utility/completion/targets.ts) lists the 29 adapters and fixture files. The [coverage checks](../../../packages/runtime/test/utility/completion/runner.test.ts) reconcile assignments with the canonical inventory, ensure the documentary group has no new executable target, and verify six independent scripts per pilot. The [source controls](../../../packages/runtime/test/utility/acquisition/check-sources.ts) check every query and failure cost.

Each assignment below records the operator question, input boundary, outstanding gap, decision and original evidence path. The lane owns the evaluation and the corresponding provider module owns any follow-up. Documentary reviews report scope alone. No interaction costs were assigned to them.

[Lane 1](lane-1.json) · [Lane 2](lane-2.json) · [Lane 3](lane-3.json) · [Lane 4](lane-4.json) · [Lane 5](lane-5.json) · [Lane 6](lane-6.json) · [Lane 7](lane-7.json) · [Lane 8](lane-8.json)

## Per-pilot call traffic

Each row totals six cases. Bytes include call requests and results. Negative differences favor the concise composite. The last column counts cases with smaller concise traffic.

| Local pilot and fixtures | Lane | Direct calls | Concise calls | Direct bytes | Concise bytes | Difference | Smaller |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [stripe/cancellation_spike_analysis](../../../packages/runtime/test/utility/completion/cancellation_spike_analysis.ts) | 1 | 6 | 6 | 4,280 | 5,823 | +1,543 | 1 |
| [vercel/canary_rollback_context](../../../packages/runtime/test/utility/completion/canary_rollback_context.ts) | 3 | 6 | 6 | 6,005 | 5,271 | -734 | 2 |
| [pagerduty/related_incident_audit](../../../packages/runtime/test/utility/completion/related_incident_audit.ts) | 4 | 6 | 6 | 2,891 | 4,039 | +1,148 | 1 |
| [sentry/postmortem_builder](../../../packages/runtime/test/utility/completion/postmortem_builder.ts) | 5 | 6 | 6 | 3,520 | 4,307 | +787 | 2 |
| [supabase/pitr_restore_readiness](../../../packages/runtime/test/utility/completion/pitr_restore_readiness.ts) | 6 | 6 | 6 | 2,812 | 3,728 | +916 | 1 |
| [aws-cloudwatch/metric_anomaly_check](../../../packages/runtime/test/utility/completion/metric_anomaly_check.ts) | 8 | 6 | 6 | 4,477 | 5,521 | +1,044 | 1 |
| [cloudflare/worker_dependency_diagnosis](../../../packages/runtime/test/utility/completion/worker_dependency_diagnosis.ts) | 8 | 6 | 6 | 4,191 | 5,020 | +829 | 1 |
| [stripe/card_cancellation_verifier](../../../packages/runtime/test/utility/completion/card_cancellation_verifier.ts) | 1 | 6 | 6 | 4,220 | 5,058 | +838 | 1 |
| [stripe/dispute_portfolio_review](../../../packages/runtime/test/utility/completion/dispute_portfolio_review.ts) | 1 | 6 | 6 | 3,372 | 4,576 | +1,204 | 1 |
| [vercel/edge_config_investigation](../../../packages/runtime/test/utility/completion/edge_config_investigation.ts) | 3 | 6 | 6 | 4,100 | 4,889 | +789 | 1 |
| [pagerduty/required_field_audit](../../../packages/runtime/test/utility/completion/required_field_audit.ts) | 4 | 11 | 6 | 4,225 | 4,451 | +226 | 2 |
| [sentry/pre_deploy_baseline_snapshot](../../../packages/runtime/test/utility/completion/pre_deploy_baseline_snapshot.ts) | 5 | 6 | 6 | 2,983 | 3,840 | +857 | 1 |
| [supabase/schema_deploy_gate](../../../packages/runtime/test/utility/completion/schema_deploy_gate.ts) | 6 | 11 | 6 | 4,110 | 4,370 | +260 | 2 |
| [stripe/entitlement_rollout_verifier](../../../packages/runtime/test/utility/completion/entitlement_rollout_verifier.ts) | 2 | 6 | 6 | 2,878 | 4,232 | +1,354 | 0 |
| [vercel/feature_flag_deployment_state](../../../packages/runtime/test/utility/completion/feature_flag_deployment_state.ts) | 3 | 10 | 6 | 4,198 | 4,160 | -38 | 3 |
| [pagerduty/service_topology_snapshot](../../../packages/runtime/test/utility/completion/service_topology_snapshot.ts) | 4 | 6 | 6 | 2,995 | 4,028 | +1,033 | 1 |
| [stripe/ops_charge_refund_resolver](../../../packages/runtime/test/utility/completion/ops_charge_refund_resolver.ts) | 1 | 9 | 6 | 5,052 | 5,678 | +626 | 1 |
| [vercel/log_drain_health_check](../../../packages/runtime/test/utility/completion/log_drain_health_check.ts) | 3 | 6 | 6 | 3,472 | 4,298 | +826 | 2 |
| [pagerduty/status_post_ready](../../../packages/runtime/test/utility/completion/status_post_ready.ts) | 4 | 6 | 6 | 2,797 | 3,930 | +1,133 | 1 |
| [sentry/replay_evidence_harvest](../../../packages/runtime/test/utility/completion/replay_evidence_harvest.ts) | 5 | 9 | 6 | 4,745 | 4,169 | -576 | 4 |
| [supabase/storage_compliance_snapshot](../../../packages/runtime/test/utility/completion/storage_compliance_snapshot.ts) | 6 | 6 | 6 | 3,587 | 4,363 | +776 | 1 |
| [stripe/payment_3ds_diagnosis](../../../packages/runtime/test/utility/completion/payment_3ds_diagnosis.ts) | 2 | 6 | 6 | 3,369 | 4,247 | +878 | 1 |
| [vercel/sandbox_incident_inspector](../../../packages/runtime/test/utility/completion/sandbox_incident_inspector.ts) | 7 | 6 | 6 | 4,819 | 5,436 | +617 | 1 |
| [pagerduty/workflow_finder](../../../packages/runtime/test/utility/completion/workflow_finder.ts) | 5 | 6 | 6 | 3,327 | 4,147 | +820 | 2 |
| [stripe/payment_failure_triage](../../../packages/runtime/test/utility/completion/payment_failure_triage.ts) | 2 | 6 | 6 | 2,879 | 4,355 | +1,476 | 0 |
| [vercel/ssl_cert_health](../../../packages/runtime/test/utility/completion/ssl_cert_health.ts) | 7 | 6 | 6 | 3,735 | 4,261 | +526 | 2 |
| [stripe/price_migration_verifier](../../../packages/runtime/test/utility/completion/price_migration_verifier.ts) | 2 | 6 | 6 | 4,512 | 6,015 | +1,503 | 1 |
| [vercel/webhook_registration_check](../../../packages/runtime/test/utility/completion/webhook_registration_check.ts) | 7 | 10 | 6 | 6,086 | 6,254 | +168 | 3 |
| [stripe/webhook_delivery_lag_vs_edge](../../../packages/runtime/test/utility/completion/webhook_delivery_lag_vs_edge.ts) | 8 | 6 | 6 | 3,188 | 4,421 | +1,233 | 1 |
| Total | | 198 | 174 | 112,825 | 134,887 | +22,062 | 41 |
