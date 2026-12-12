import type { Target } from "../operations/targets.js";
import * as cancellationSpikeAnalysis from "@hugr/stripe/pilot/cancellation_spike_analysis";
import * as cancellationSpikeAnalysisCases from "./cancellation_spike_analysis.js";
import * as canaryRollbackContext from "@hugr/vercel/pilot/canary_rollback_context";
import * as canaryRollbackContextCases from "./canary_rollback_context.js";
import * as relatedIncidentAudit from "@hugr/pagerduty/pilot/related_incident_audit";
import * as relatedIncidentAuditCases from "./related_incident_audit.js";
import * as postmortemBuilder from "@hugr/sentry/pilot/postmortem_builder";
import * as postmortemBuilderCases from "./postmortem_builder.js";
import * as pitrRestoreReadiness from "@hugr/supabase/pilot/pitr_restore_readiness";
import * as pitrRestoreReadinessCases from "./pitr_restore_readiness.js";
import * as metricAnomalyCheck from "@hugr/aws-cloudwatch/pilot/metric_anomaly_check";
import * as metricAnomalyCheckCases from "./metric_anomaly_check.js";
import * as workerDependencyDiagnosis from "@hugr/cloudflare/pilot/worker_dependency_diagnosis";
import * as workerDependencyDiagnosisCases from "./worker_dependency_diagnosis.js";
import * as cardCancellationVerifier from "@hugr/stripe/pilot/card_cancellation_verifier";
import * as cardCancellationVerifierCases from "./card_cancellation_verifier.js";
import * as disputePortfolioReview from "@hugr/stripe/pilot/dispute_portfolio_review";
import * as disputePortfolioReviewCases from "./dispute_portfolio_review.js";
import * as edgeConfigInvestigation from "@hugr/vercel/pilot/edge_config_investigation";
import * as edgeConfigInvestigationCases from "./edge_config_investigation.js";
import * as requiredFieldAudit from "@hugr/pagerduty/pilot/required_field_audit";
import * as requiredFieldAuditCases from "./required_field_audit.js";
import * as preDeployBaselineSnapshot from "@hugr/sentry/pilot/pre_deploy_baseline_snapshot";
import * as preDeployBaselineSnapshotCases from "./pre_deploy_baseline_snapshot.js";
import * as schemaDeployGate from "@hugr/supabase/pilot/schema_deploy_gate";
import * as schemaDeployGateCases from "./schema_deploy_gate.js";
import * as entitlementRolloutVerifier from "@hugr/stripe/pilot/entitlement_rollout_verifier";
import * as entitlementRolloutVerifierCases from "./entitlement_rollout_verifier.js";
import * as featureFlagDeploymentState from "@hugr/vercel/pilot/feature_flag_deployment_state";
import * as featureFlagDeploymentStateCases from "./feature_flag_deployment_state.js";
import * as serviceTopologySnapshot from "@hugr/pagerduty/pilot/service_topology_snapshot";
import * as serviceTopologySnapshotCases from "./service_topology_snapshot.js";
import * as opsChargeRefundResolver from "@hugr/stripe/pilot/ops_charge_refund_resolver";
import * as opsChargeRefundResolverCases from "./ops_charge_refund_resolver.js";
import * as logDrainHealthCheck from "@hugr/vercel/pilot/log_drain_health_check";
import * as logDrainHealthCheckCases from "./log_drain_health_check.js";
import * as statusPostReady from "@hugr/pagerduty/pilot/status_post_ready";
import * as statusPostReadyCases from "./status_post_ready.js";
import * as replayEvidenceHarvest from "@hugr/sentry/pilot/replay_evidence_harvest";
import * as replayEvidenceHarvestCases from "./replay_evidence_harvest.js";
import * as storageComplianceSnapshot from "@hugr/supabase/pilot/storage_compliance_snapshot";
import * as storageComplianceSnapshotCases from "./storage_compliance_snapshot.js";
import * as payment3DsDiagnosis from "@hugr/stripe/pilot/payment_3ds_diagnosis";
import * as payment3DsDiagnosisCases from "./payment_3ds_diagnosis.js";
import * as sandboxIncidentInspector from "@hugr/vercel/pilot/sandbox_incident_inspector";
import * as sandboxIncidentInspectorCases from "./sandbox_incident_inspector.js";
import * as workflowFinder from "@hugr/pagerduty/pilot/workflow_finder";
import * as workflowFinderCases from "./workflow_finder.js";
import * as paymentFailureTriage from "@hugr/stripe/pilot/payment_failure_triage";
import * as paymentFailureTriageCases from "./payment_failure_triage.js";
import * as sslCertHealth from "@hugr/vercel/pilot/ssl_cert_health";
import * as sslCertHealthCases from "./ssl_cert_health.js";
import * as priceMigrationVerifier from "@hugr/stripe/pilot/price_migration_verifier";
import * as priceMigrationVerifierCases from "./price_migration_verifier.js";
import * as webhookRegistrationCheck from "@hugr/vercel/pilot/webhook_registration_check";
import * as webhookRegistrationCheckCases from "./webhook_registration_check.js";
import * as webhookDeliveryLagVsEdge from "@hugr/stripe/pilot/webhook_delivery_lag_vs_edge";
import * as webhookDeliveryLagVsEdgeCases from "./webhook_delivery_lag_vs_edge.js";

// Static imports keep the evaluation independent of inventory ordering and
// keep the 32 documentation reviews out of executable discovery.
const selected = [
  { id: "stripe/cancellation_spike_analysis", adapter: cancellationSpikeAnalysis, fixture: cancellationSpikeAnalysisCases },
  { id: "vercel/canary_rollback_context", adapter: canaryRollbackContext, fixture: canaryRollbackContextCases },
  { id: "pagerduty/related_incident_audit", adapter: relatedIncidentAudit, fixture: relatedIncidentAuditCases },
  { id: "sentry/postmortem_builder", adapter: postmortemBuilder, fixture: postmortemBuilderCases },
  { id: "supabase/pitr_restore_readiness", adapter: pitrRestoreReadiness, fixture: pitrRestoreReadinessCases },
  { id: "aws-cloudwatch/metric_anomaly_check", adapter: metricAnomalyCheck, fixture: metricAnomalyCheckCases },
  { id: "cloudflare/worker_dependency_diagnosis", adapter: workerDependencyDiagnosis, fixture: workerDependencyDiagnosisCases },
  { id: "stripe/card_cancellation_verifier", adapter: cardCancellationVerifier, fixture: cardCancellationVerifierCases },
  { id: "stripe/dispute_portfolio_review", adapter: disputePortfolioReview, fixture: disputePortfolioReviewCases },
  { id: "vercel/edge_config_investigation", adapter: edgeConfigInvestigation, fixture: edgeConfigInvestigationCases },
  { id: "pagerduty/required_field_audit", adapter: requiredFieldAudit, fixture: requiredFieldAuditCases },
  { id: "sentry/pre_deploy_baseline_snapshot", adapter: preDeployBaselineSnapshot, fixture: preDeployBaselineSnapshotCases },
  { id: "supabase/schema_deploy_gate", adapter: schemaDeployGate, fixture: schemaDeployGateCases },
  { id: "stripe/entitlement_rollout_verifier", adapter: entitlementRolloutVerifier, fixture: entitlementRolloutVerifierCases },
  { id: "vercel/feature_flag_deployment_state", adapter: featureFlagDeploymentState, fixture: featureFlagDeploymentStateCases },
  { id: "pagerduty/service_topology_snapshot", adapter: serviceTopologySnapshot, fixture: serviceTopologySnapshotCases },
  { id: "stripe/ops_charge_refund_resolver", adapter: opsChargeRefundResolver, fixture: opsChargeRefundResolverCases },
  { id: "vercel/log_drain_health_check", adapter: logDrainHealthCheck, fixture: logDrainHealthCheckCases },
  { id: "pagerduty/status_post_ready", adapter: statusPostReady, fixture: statusPostReadyCases },
  { id: "sentry/replay_evidence_harvest", adapter: replayEvidenceHarvest, fixture: replayEvidenceHarvestCases },
  { id: "supabase/storage_compliance_snapshot", adapter: storageComplianceSnapshot, fixture: storageComplianceSnapshotCases },
  { id: "stripe/payment_3ds_diagnosis", adapter: payment3DsDiagnosis, fixture: payment3DsDiagnosisCases },
  { id: "vercel/sandbox_incident_inspector", adapter: sandboxIncidentInspector, fixture: sandboxIncidentInspectorCases },
  { id: "pagerduty/workflow_finder", adapter: workflowFinder, fixture: workflowFinderCases },
  { id: "stripe/payment_failure_triage", adapter: paymentFailureTriage, fixture: paymentFailureTriageCases },
  { id: "vercel/ssl_cert_health", adapter: sslCertHealth, fixture: sslCertHealthCases },
  { id: "stripe/price_migration_verifier", adapter: priceMigrationVerifier, fixture: priceMigrationVerifierCases },
  { id: "vercel/webhook_registration_check", adapter: webhookRegistrationCheck, fixture: webhookRegistrationCheckCases },
  { id: "stripe/webhook_delivery_lag_vs_edge", adapter: webhookDeliveryLagVsEdge, fixture: webhookDeliveryLagVsEdgeCases },
];

export const targets: Target[] = selected.map(t => ({ ...t, description: t.fixture.description }));
export const limitations = new Map(selected.map(t => [t.id, t.fixture.limitation]));
