import type { LocalTool } from "./registry.js";
import { createStripeSnapshotCandidates } from "./candidates/stripe-snapshots.js";
import { createVercelSnapshotCandidates } from "./candidates/vercel-snapshots.js";
import { createSentrySnapshotCandidates } from "./candidates/sentry-snapshots.js";
import { createPagerDutySnapshotCandidates } from "./candidates/pagerduty-snapshots.js";
import { createCloudWatchSnapshotCandidates } from "./candidates/cloudwatch-snapshots.js";
import { createRdsOfflineCandidate } from "./candidates/rds-offline.js";
import { createLambdaSnapshotCandidates } from "./candidates/lambda-snapshots.js";
import { createSupabaseSnapshotCandidates } from "./candidates/supabase-snapshots.js";
import { createOperationalReviewCandidates } from "./candidates/operational-review-snapshots.js";
import { createRefundBurdenRecoveryCandidates } from "./candidates/refund-burden-recovery-snapshots.js";
import { createLatencyDeploymentStorageCandidates } from "./candidates/latency-deployment-storage-snapshots.js";
import { createInstanceAlertDrainCandidates } from "./candidates/instance-alert-drain-snapshots.js";
import { createEntitlementCohortCandidate } from "./candidates/entitlement-cohort-snapshot.js";
import { createGroupingPoolReleaseCandidates } from "./candidates/grouping-pool-release-snapshots.js";
import { createEventRelatedPaymentCandidates } from "./candidates/event-related-payment-snapshots.js";
import { createPhaseMigrationDisputeCandidates } from "./candidates/phase-migration-dispute-snapshots.js";
import { createCommunicationInventoryProcessingCandidates } from "./candidates/communication-inventory-processing-snapshots.js";
import { createThroughputSeriesDurationCandidates } from "./candidates/throughput-series-duration-snapshots.js";
import { createDeliveryHandoffStorageCandidates } from "./candidates/delivery-handoff-storage-snapshots.js";
import { createIssueRehearsalBuildCandidates } from "./candidates/issue-rehearsal-build-snapshots.js";
import { createSequenceIntervalManifestCandidates } from "./candidates/sequence-interval-manifest-snapshots.js";

import { createBindingTopologyValidityCandidates } from "./candidates/binding-topology-validity-snapshots.js";

import { createEventChangeEnvironmentCandidates } from "./candidates/event-change-environment-snapshots.js";

import { createActionRotationReferenceCandidates } from "./candidates/action-rotation-reference-snapshots.js";

import { createIngressCapabilityFindingCandidates } from "./candidates/ingress-capability-finding-snapshots.js";
import { createLambdaFunctionUrlPostureCandidate } from "./candidates/lambda-function-url-posture-snapshot.js";

import { createRecurrenceRelationshipThresholdCandidates } from "./candidates/recurrence-relationship-threshold-snapshots.js";
import { createFindingAutomationAccessGroupCandidates } from "./candidates/finding-automation-access-group-snapshots.js";
import { createWorkerJwtPaymentActionCandidates } from "./candidates/worker-jwt-payment-action-snapshots.js";
import { createPostureReplayConfigCandidates } from "./candidates/posture-replay-config-snapshots.js";
import { createIssuingReleaseBgpCandidates } from "./candidates/issuing-release-bgp-snapshots.js";

import { createCardIncidentDnsCandidates } from "./candidates/card-incident-dns-snapshots.js";

import { createAuthorizationIncidentSandboxCandidates } from "./candidates/authorization-incident-sandbox-snapshots.js";

import { createRoleScopeCandidates } from "./candidates/iam-role-scope.js";

import { createAlertAccessNetworkCandidates } from "./candidates/alert-access-network-snapshots.js";
import { createIssueWarningFunctionCandidates } from "./candidates/issue-warning-function-snapshots.js";
import { createContextSessionRouteCandidates } from "./candidates/context-session-route-snapshots.js";
import { createFirewallConnectivityDlpCandidates } from "./candidates/firewall-connectivity-dlp-snapshots.js";

import { createBypassIdentityWafCandidates } from "./candidates/bypass-identity-waf-snapshots.js";

import { createCloudflareFinalCandidates } from "./candidates/cloudflare-final-snapshots.js";

// Explicit offline-only registry. No live provider adapters are registered.
// Qualification scope and evidence are recorded in the canonical catalog.
export const qualifiedTools: readonly LocalTool[] = Object.freeze([...createStripeSnapshotCandidates(), ...createVercelSnapshotCandidates(), ...createSentrySnapshotCandidates(), ...createPagerDutySnapshotCandidates(), ...createCloudWatchSnapshotCandidates(), createRdsOfflineCandidate(), ...createLambdaSnapshotCandidates(), ...createSupabaseSnapshotCandidates(), ...createOperationalReviewCandidates(), ...createRefundBurdenRecoveryCandidates(), ...createLatencyDeploymentStorageCandidates(), ...createInstanceAlertDrainCandidates(), createEntitlementCohortCandidate(), ...createGroupingPoolReleaseCandidates(), ...createEventRelatedPaymentCandidates(), ...createPhaseMigrationDisputeCandidates(), ...createCommunicationInventoryProcessingCandidates(), ...createThroughputSeriesDurationCandidates(), ...createDeliveryHandoffStorageCandidates(), ...createIssueRehearsalBuildCandidates(), ...createSequenceIntervalManifestCandidates(), ...createBindingTopologyValidityCandidates(), ...createEventChangeEnvironmentCandidates(), ...createActionRotationReferenceCandidates(), ...createIngressCapabilityFindingCandidates(), createLambdaFunctionUrlPostureCandidate(), ...createRecurrenceRelationshipThresholdCandidates(), ...createFindingAutomationAccessGroupCandidates(), ...createWorkerJwtPaymentActionCandidates(), ...createPostureReplayConfigCandidates(), ...createIssuingReleaseBgpCandidates(), ...createCardIncidentDnsCandidates(), ...createAuthorizationIncidentSandboxCandidates(), ...createRoleScopeCandidates(), ...createAlertAccessNetworkCandidates(), ...createIssueWarningFunctionCandidates(), ...createContextSessionRouteCandidates(), ...createFirewallConnectivityDlpCandidates(), ...createBypassIdentityWafCandidates(), ...createCloudflareFinalCandidates()]);
