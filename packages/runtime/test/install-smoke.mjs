// Run using only runtime dependencies after a production-only checkout install.
// No Vitest, TypeScript compiler, live provider, credentials, or network calls.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { unscoredCases,unscoredDistinctionCases } from "./unscored-cases.mjs";
import { scoredCases as recurrenceRelationshipThresholdCases, legacyNames as recurrenceRelationshipThresholdLegacyNames } from "./recurrence-relationship-threshold-cases.mjs";
import { scoredCases as findingAutomationAccessGroupCases, legacyNames as findingAutomationAccessGroupLegacyNames } from "./finding-automation-access-group-cases.mjs";
import { scoredCases as workerJwtPaymentActionCases, legacyNames as workerJwtPaymentActionLegacyNames } from "./worker-jwt-payment-action-cases.mjs";
import { scoredCases as postureReplayConfigCases, legacyNames as postureReplayConfigLegacyNames } from "./posture-replay-config-cases.mjs";
import { scoredCases as issuingReleaseBgpCases, legacyNames as issuingReleaseBgpLegacyNames } from "./issuing-release-bgp-cases.mjs";
import { scoredCases as cardIncidentDnsCases, legacyNames as cardIncidentDnsLegacyNames } from "./card-incident-dns-cases.mjs";
import { scoredCases as authorizationIncidentSandboxCases, legacyNames as authorizationIncidentSandboxLegacyNames } from "./authorization-incident-sandbox-cases.mjs";

import { scoredCases as roleScopeCases, legacyNames as roleScopeLegacyNames } from "./iam-role-scope-cases.mjs";

import { scoredCases as alertAccessNetworkCases, legacyNames as alertAccessNetworkLegacyNames } from "./alert-access-network-cases.mjs";
import { scoredCases as issueWarningFunctionCases, legacyNames as issueWarningFunctionLegacyNames } from "./issue-warning-function-cases.mjs";
import { scoredCases as contextSessionRouteCases, legacyNames as contextSessionRouteLegacyNames } from "./context-session-route-cases.mjs";
import { scoredCases as firewallConnectivityDlpCases, legacyNames as firewallConnectivityDlpLegacyNames } from "./firewall-connectivity-dlp-cases.mjs";

import { scoredCases as bypassIdentityWafCases, legacyNames as bypassIdentityWafLegacyNames } from "./bypass-identity-waf-cases.mjs";

import { scoredCases as cloudflareFinalCases, legacyNames as cloudflareFinalLegacyNames } from "./cloudflare-final-cases.mjs";

// Resolve from each security provider, so a runtime-only lookup cannot hide
// a live SDK left in that provider's production dependency closure.
const excludedLiveSdkClients={
  "aws-iam": [
    "@aws-sdk/client-iam"
  ],
  "aws-security": [
    "@aws-sdk/client-guardduty",
    "@aws-sdk/client-inspector2",
    "@aws-sdk/client-kms",
    "@aws-sdk/client-secrets-manager",
    "@aws-sdk/client-securityhub",
    "@aws-sdk/client-wafv2"
  ],
  "aws-security-ext": [
    "@aws-sdk/client-detective",
    "@aws-sdk/client-fms",
    "@aws-sdk/client-macie2",
    "@aws-sdk/client-sso-admin"
  ]
};
// The distribution verifier reuses this exact matrix after independently checking
// its dependency-free archive and bundle provenance. The default checkout route
// retains the provider-local development-only SDK checks.
export async function runInstallSmoke({
  launcher=fileURLToPath(new URL("../bin/hugr-mcp.mjs",import.meta.url)),
  distribution=false,
  compiled=false,
}={}){
assert.ok(!(distribution && compiled),"The archive has its own launcher");
assert.ok(isAbsolute(launcher),"The smoke launcher must be an absolute path");
let excludedLiveSdkClientCount=0;
if(!distribution)for(const [provider,clients] of Object.entries(excludedLiveSdkClients)){
  const providerRequire=createRequire(new URL("../../"+provider+"/package.json",import.meta.url));
  for(const client of clients){
    assert.throws(()=>providerRequire.resolve(client),{code:"MODULE_NOT_FOUND"},provider+": "+client+" must remain development-only");
    excludedLiveSdkClientCount++;
  }
}

const exec=promisify(execFile);
const launch=compiled?[launcher,"--compiled"]:[launcher];
let descriptorsSha256;
const cwd=await mkdtemp(join(tmpdir(),"hugr standalone smoke "));
const env={...process.env,HUGR_MCP_TEXT_MODE:"json"};
// Do not depend on inherited loader configuration.
delete env.NODE_OPTIONS;
delete env.NODE_PATH;
const inv=JSON.parse(await readFile(new URL("../../../catalog/inventory.json",import.meta.url),"utf8"));
const expected=inv.tools.filter(t=>t.status==="qualified").map(t=>t.mcpName).sort();
const cases=[
  ...cloudflareFinalCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...bypassIdentityWafCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...firewallConnectivityDlpCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...contextSessionRouteCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...issueWarningFunctionCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...alertAccessNetworkCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...roleScopeCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...authorizationIncidentSandboxCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...cardIncidentDnsCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...issuingReleaseBgpCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...postureReplayConfigCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...workerJwtPaymentActionCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...findingAutomationAccessGroupCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ...recurrenceRelationshipThresholdCases.map(({name,args,expected})=>[name,args,expected.decision.score]),
  ["stripe_price_migration_snapshot",{
    cutover:200,asOf:300,oldPriceId:"old",target:{priceId:"new",currency:"usd",unitAmountMinor:100},
    items:[{id:"item",beforePriceId:"old",currentPriceId:"new",invoice:null}],
  },100],
  ["stripe_balance_reconciliation_snapshot",{
    windowStart:100,windowEnd:200,basis:"normalized_total_ledger",
    currencies:[{currency:"usd",state:"complete",openingMinor:100,closingMinor:180,
      entries:[{id:"posting",at:110,kind:"payment",grossMinor:100,feeMinor:20,netMinor:80}]}],
  },100],
  ["vercel_build_duration_snapshot",{
    projectAlias:"sample",comparisonKey:"same",thresholdPercent:130,cacheStatus:"unknown",
    current:{id:"current",completedAt:500,outcome:"success",durationMs:150},
    baseline:[90,100,110].map((durationMs,i)=>({id:"base-"+i,completedAt:100+i,outcome:"success",durationMs})),
  },100],
  ["vercel_artifact_storage_snapshot",{
    scopeAlias:"sample",cacheStatus:"unknown",largeThresholdBytes:100,
    samples:[{id:"a",state:"measured",sizeBytes:150,tag:null},{id:"b",state:"measured",sizeBytes:0,tag:null}],
  },50],
  ["sentry_predeploy_issue_snapshot",{
    releaseAlias:"release",environmentAlias:"prod",capturedAt:1_000_000,
    basis:"distinct_unresolved_issues",reviewAbove:10,
    projects:[{alias:"a",state:"complete",observedUnresolved:15},{alias:"b",state:"unavailable",observedUnresolved:null}],
  },100],
  ["sentry_backlog_review_snapshot",{
    scopeAlias:"sample",asOf:1_000_000,staleAfterDays:7,sampleState:"complete",
    issues:[
      {id:"a",projectAlias:"project",priority:"high",lastSeen:100_000,ownerState:"unassigned"},
      {id:"b",projectAlias:"project",priority:"medium",lastSeen:1_000_000,ownerState:"assigned"},
    ],
  },50],
  ["pd_required_field_presence_snapshot",{
    scopeAlias:"sample",capturedAt:500,requiredFields:["owner","purpose"],
    services:[{alias:"a",teamAlias:"team",fieldStates:["present","missing"]},{alias:"b",teamAlias:null,fieldStates:["unknown","present"]}],
  },33.33],
  ["pd_service_recovery_snapshot",{
    cohortAlias:"sample",beforeAt:100,afterAt:200,
    services:[{alias:"a",kind:"business",before:"impacted",after:"operational"},{alias:"b",kind:"technical",before:"impacted",after:"impacted"},{alias:"c",kind:"business",before:"operational",after:"operational"}],
  },50],
  ["aws_cloudwatch_metric_statistics_snapshot",{
    metricAlias:"metric",unitAlias:"count",windowStart:100,windowEnd:400,periodSeconds:100,
    buckets:[{start:100,sampleCount:1,sum:10,minimum:10,maximum:10},{start:200,sampleCount:3,sum:90,minimum:20,maximum:40}],
  },66.67],
  ["aws_cloudwatch_metric_deviation_snapshot",{
    metricAlias:"metric",unitAlias:"count",comparisonKey:"same",statistic:"bucket_average",
    baselineStart:100,recentStart:600,windowEnd:800,periodSeconds:100,deviationThreshold:2,
    points:[8,9,10,11,12,20,10].map((value,i)=>({start:100+i*100,value})),
  },50],
  ["aws_rds_cost_review_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectedInstanceIds:["a","b","c"],
    instances:{state:"partial",records:[{id:"a",instanceClass:"db.r4.large",storageType:"gp2",allocatedGiB:50},{id:"b",instanceClass:"db.m5.large",storageType:"gp3",allocatedGiB:50}]},
    reservations:null,
  },50],
  ["aws_lambda_reserved_capacity_snapshot",{
    scopeAlias:"sample",capturedAt:500,inventoryState:"complete",allocationBasis:"reserved_only_partition",quota:1000,reportedUnreserved:700,
    functions:[{alias:"a",state:"reserved",reservedUnits:100},{alias:"b",state:"reserved",reservedUnits:200},{alias:"c",state:"not_configured",reservedUnits:null}],
  },100],
  ["aws_lambda_provisioned_allocation_snapshot",{
    functionAlias:"sample",capturedAt:500,functionState:"active",updateState:"successful",sampleState:"complete",
    allocations:[{alias:"a",requested:5,allocated:5},{alias:"b",requested:10,allocated:7},{alias:"c",requested:0,allocated:0}],
  },50],
  ["aws_lambda_function_url_posture_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",functions:[
      {functionAlias:"public",authType:"NONE",policyState:"complete",statements:[
        {alias:"public-url",principal:"wildcard",action:"invoke_function_url",conditionKind:"function_url_auth_type_none",effect:"allow"},
        {alias:"public-invoke",principal:"wildcard",action:"invoke_function",conditionKind:"invoked_via_function_url",effect:"allow"},
      ]},
      {functionAlias:"iam",authType:"AWS_IAM",policyState:"complete",statements:[]},
      {functionAlias:"closed",authType:"NONE",policyState:"complete",statements:[]},
      {functionAlias:"denied",authType:"NONE",policyState:"complete",statements:[
        {alias:"denied-url",principal:"wildcard",action:"invoke_function_url",conditionKind:"function_url_auth_type_none",effect:"allow"},
        {alias:"denied-invoke",principal:"wildcard",action:"invoke_function",conditionKind:"invoked_via_function_url",effect:"allow"},
        {alias:"deny-invoke",principal:"wildcard",action:"invoke_function",conditionKind:"invoked_via_function_url",effect:"deny"},
      ]},
    ],
  },25],
  ["supabase_project_charge_review_snapshot",{
    scopeAlias:"sample",periodStart:100,periodEnd:200,currency:"USD",basis:"nonnegative_gross_charges",selectionState:"complete",
    projects:[{alias:"a",chargeState:"complete",observedGrossMinor:1500,observedAddonMinor:400,budgetMinor:1000},{alias:"b",chargeState:"complete",observedGrossMinor:800,observedAddonMinor:0,budgetMinor:1000}],
  },50],
  ["supabase_connection_utilization_snapshot",{
    scopeAlias:"sample",capturedAt:500,measurementBasis:"client_connections",selectionState:"complete",reviewAtPercent:80,
    observations:[{alias:"a",observedConnections:80,capacity:100},{alias:"b",observedConnections:50,capacity:100},{alias:"c",observedConnections:110,capacity:100}],
  },66.67],
  ["stripe_cancellation_rate_snapshot",{
    scopeAlias:"sample",comparisonKey:"same",basis:"start_cohort_cancelled_fraction",selectionState:"complete",
    baselineStart:100,baselineEnd:200,recentStart:300,recentEnd:400,minimumPopulation:10,increaseThresholdBasisPoints:100,
    rows:[{alias:"a",baseline:{state:"complete",population:100,affected:2},recent:{state:"complete",population:100,affected:3}},
      {alias:"b",baseline:{state:"complete",population:100,affected:2},recent:{state:"complete",population:100,affected:1}}],
  },50],
  ["sentry_release_error_rate_snapshot",{
    scopeAlias:"sample",comparisonKey:"same",basis:"request_error_fraction",selectionState:"complete",releaseAlias:"release",releaseAt:250,
    baselineStart:100,baselineEnd:200,recentStart:300,recentEnd:400,minimumPopulation:10,increaseThresholdBasisPoints:100,
    rows:[{alias:"a",baseline:{state:"complete",population:1000,affected:10},recent:{state:"complete",population:1000,affected:30}},
      {alias:"b",baseline:{state:"complete",population:1000,affected:50},recent:{state:"complete",population:1000,affected:30}}],
  },50],
  ["vercel_canary_check_evidence_snapshot",{
    rolloutAlias:"sample",capturedAt:500,stageState:"active",deploymentState:"ready",selectionState:"complete",
    checks:[{alias:"a",state:"passed"},{alias:"b",state:"pending"},{alias:"c",state:"skipped"}],
  },33.33],
  ["stripe_refund_amount_review_snapshot",{
    scopeAlias:"sample",capturedAt:500,currency:"USD",basis:"disjoint_confirmed_and_pending_refunds",selectionState:"complete",
    cases:[{alias:"a",capturedMinor:1000,expectedRefundMinor:700,refundState:"complete",observedConfirmedMinor:300,observedPendingMinor:400},
      {alias:"b",capturedMinor:1000,expectedRefundMinor:500,refundState:"complete",observedConfirmedMinor:500,observedPendingMinor:0}],
  },50],
  ["pd_assignment_burden_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:60100,basis:"unique_assigned_minutes",selectionState:"complete",reviewMultiplier:2,
    members:[50,100,100,200,300].map((assignedMinutes,i)=>({alias:"member"+i,assignedMinutes})),
  },20],
  ["supabase_recovery_window_evidence_snapshot",{
    scopeAlias:"sample",capturedAt:500,basis:"reported_recoverable_intervals",intervalState:"complete",
    intervals:[{start:100,end:200},{start:300,end:400}],targets:[{alias:"a",at:100},{alias:"b",at:250},{alias:"c",at:350}],
  },66.67],
  ["sentry_latency_quantile_snapshot",{
    scopeAlias:"sample",comparisonKey:"same_workload",quantile:"p95",selectionState:"complete",
    baselineStart:100,baselineEnd:200,recentStart:300,recentEnd:400,minimumSamples:10,increaseThresholdPercent:25,
    rows:[{alias:"a",baseline:{state:"complete",sampleCount:100,quantileMs:100},recent:{state:"complete",sampleCount:100,quantileMs:125}},
      {alias:"b",baseline:{state:"complete",sampleCount:100,quantileMs:100},recent:{state:"complete",sampleCount:100,quantileMs:90}}],
  },50],
  ["vercel_deployment_outcome_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:200,basis:"distinct_selected_deployment_attempts",selectionState:"complete",
    attempts:[{alias:"a",target:"production",outcome:"failed"},{alias:"b",target:"production",outcome:"succeeded"},{alias:"c",target:"preview",outcome:"succeeded"}],
  },33.33],
  ["aws_rds_storage_headroom_snapshot",{
    scopeAlias:"sample",capturedAt:500,basis:"matching_usable_capacity_and_free_mib",selectionState:"complete",reviewBelowOrAtPercent:20,
    observations:[{alias:"a",capacityMiB:100,freeMiB:20},{alias:"b",capacityMiB:100,freeMiB:50}],
  },50],
  ["aws_ec2_status_check_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",observations:[
      {alias:"a",instanceState:"running",systemCheck:"ok",guestCheck:"ok",storageCheck:"ok"},
      {alias:"b",instanceState:"running",systemCheck:"impaired",guestCheck:"ok",storageCheck:"unknown"},
      {alias:"c",instanceState:"running",systemCheck:"unknown",guestCheck:"unknown",storageCheck:"ok"},
    ],
  },50],
  ["sentry_alert_frequency_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:200,basis:"distinct_rule_attributed_incidents",selectionState:"complete",reviewAtLeastIncidents:5,
    rules:[{alias:"a",state:"complete",observedIncidents:6},{alias:"b",state:"complete",observedIncidents:0},{alias:"c",state:"partial",observedIncidents:7}],
  },50],
  ["vercel_log_drain_evidence_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",drains:[
      {alias:"a",configState:"complete",enabledState:"enabled",sourceState:"present",probeState:"observed_success"},
      {alias:"b",configState:"complete",enabledState:"enabled",sourceState:"present",probeState:"observed_failure"},
      {alias:"c",configState:"partial",enabledState:"unknown",sourceState:"unknown",probeState:"not_tested"},
    ],
  },50],
  ["stripe_entitlement_cohort_snapshot",{
    scopeAlias:"sample",capturedAt:500,basis:"disjoint_unique_expected_recipients",selectionState:"complete",
    cohorts:[{alias:"a",expectedRecipients:10,present:0,confirmedAbsent:10,unknown:0},{alias:"b",expectedRecipients:90,present:90,confirmedAbsent:0,unknown:0}],
  },10],
  ["pd_grouping_observation_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:200,selectionState:"complete",basis:"disjoint_alerts_partitioned_into_nonempty_groups",
    rows:[{alias:"a",state:"complete",distinctAlerts:10,distinctGroups:2},{alias:"b",state:"complete",distinctAlerts:90,distinctGroups:90}],
  },8],
  ["supabase_projected_connection_budget_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"matching_nonoverlapping_connection_budget",
    rows:[{alias:"a",budget:100,observed:80,additional:20},{alias:"b",budget:100,observed:90,additional:20}],
  },50],
  ["vercel_release_flag_comparison_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"matching_nonsecurity_release_flags",
    rows:[{alias:"a",expected:"enabled",observed:"disabled"},{alias:"b",expected:"disabled",observed:"disabled"}],
  },50],
  ["aws_rds_event_volume_snapshot",{
    scopeAlias:"sample",comparisonKey:"same",basis:"distinct_comparable_event_counts",selectionState:"complete",baselineStart:100,baselineEnd:200,recentStart:300,recentEnd:400,reviewIncreaseAtLeast:5,
    rows:[{alias:"b",baseline:{state:"complete",count:10},recent:{state:"complete",count:8}},{alias:"a",baseline:{state:"complete",count:0},recent:{state:"complete",count:5}}],
  },50],
  ["pd_related_review_coverage_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:200,basis:"disjoint_distinct_candidate_pairs",selectionState:"complete",
    rows:[{alias:"b",selectedPairs:90,reviewedRelated:0,reviewedSeparate:90,unreviewed:0},{alias:"a",selectedPairs:10,reviewedRelated:10,reviewedSeparate:0,unreviewed:0}],
  },10],
  ["stripe_payment_attempt_outcome_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:200,basis:"disjoint_distinct_payment_attempts",selectionState:"complete",
    rows:[{alias:"b",attempts:90,succeeded:90,failed:0,pending:0,unknown:0},{alias:"a",attempts:10,succeeded:0,failed:10,pending:0,unknown:0}],
  },10],
  ["sentry_incident_phase_duration_snapshot",{
    scopeAlias:"sample",capturedAt:1000,selectionState:"complete",basis:"matching_software_incident_milestones",reviewDurationAtLeastSeconds:100,
    rows:[{alias:"b",detectedAt:300,acknowledgedAt:310,mitigatedAt:330,resolvedAt:350},{alias:"a",detectedAt:100,acknowledgedAt:110,mitigatedAt:150,resolvedAt:200}],
  },50],
  ["supabase_migration_sequence_evidence_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"operator_supplied_ordered_migration_plan",
    rows:[{alias:"z",state:"applied"},{alias:"a",state:"confirmed_not_applied"},{alias:"b",state:"applied"},{alias:"c",state:"unknown"}],
  },33.33],
  ["stripe_dispute_amount_reconciliation_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:200,currency:"USD",basis:"disjoint_normalized_historical_dispute_amounts",selectionState:"complete",
    rows:[{alias:"b",disputedMinor:900,wonMinor:900,lostMinor:0,openMinor:0,otherClosedMinor:0,unknownMinor:0},{alias:"a",disputedMinor:100,wonMinor:0,lostMinor:100,openMinor:0,otherClosedMinor:0,unknownMinor:0}],
  },10],
  ["pd_communication_schedule_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"supplied_software_status_update_schedule",
    rows:[{alias:"b",dueAt:200,state:"published",publishedAt:200},{alias:"a",dueAt:100,state:"published",publishedAt:110},{alias:"c",dueAt:300,state:"confirmed_not_published",publishedAt:null}],
  },66.67],
  ["stripe_terminal_inventory_count_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"supplied_disjoint_aggregate_inventory_counts",
    rows:[{alias:"b",expectedCount:10,observedCount:12,observationState:"complete"},{alias:"a",expectedCount:10,observedCount:8,observationState:"complete"},{alias:"c",expectedCount:0,observedCount:0,observationState:"complete"}],
  },66.67],
  ["aws_lambda_work_count_reconciliation_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:200,selectionState:"complete",basis:"supplied_disjoint_normalized_work_unit_counts",
    rows:[{alias:"b",opening:10,admitted:20,completed:25,otherTerminal:0,closing:7,observationState:"complete"},{alias:"a",opening:10,admitted:20,completed:25,otherTerminal:0,closing:3,observationState:"complete"},{alias:"c",opening:10,admitted:20,completed:25,otherTerminal:2,closing:3,observationState:"complete"}],
  },66.67],
  ["cf_workload_throughput_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"supplied_distinct_completed_work_units",
    rows:[{alias:"b",state:"complete",completed:100,elapsedSeconds:60,targetPerMinute:100},{alias:"a",state:"complete",completed:49,elapsedSeconds:30,targetPerMinute:100}],
  },50],
  ["aws_cloudwatch_paired_count_series_snapshot",{
    scopeAlias:"sample",comparisonKey:"same",windowStart:100,windowEnd:400,periodSeconds:100,basis:"matching_distinct_count_measurements",selectionState:"complete",reviewAbsoluteDifference:5,
    rows:[{start:200,left:10,right:5},{start:100,left:0,right:5},{start:300,left:10,right:10}],
  },66.67],
  ["vercel_check_duration_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"supplied_ordinary_ci_check_execution_times",
    rows:[{alias:"b",state:"completed",startedAt:100,finishedAt:200,budgetSeconds:100},{alias:"a",state:"completed",startedAt:100,finishedAt:210,budgetSeconds:100}],
  },50],
  ["stripe_delivery_duration_distribution_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:200,selectionState:"complete",basis:"supplied_disjoint_completed_delivery_duration_bands",reviewAboveSeconds:30,
    bands:[{upperInclusiveSeconds:10,count:40},{upperInclusiveSeconds:30,count:30},{upperInclusiveSeconds:60,count:20}],overflowCount:10,
  },30],
  ["pd_handoff_record_evidence_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"supplied_anonymous_handoff_documentation_observations",
    rows:[{alias:"b",requestRecord:"present",acknowledgmentRecord:"present"},{alias:"a",requestRecord:"present",acknowledgmentRecord:"confirmed_absent"},{alias:"c",requestRecord:"confirmed_absent",acknowledgmentRecord:"present"}],
  },50],
  ["supabase_storage_volume_reconciliation_snapshot",{
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"supplied_disjoint_comparable_object_count_and_logical_bytes",
    rows:[{alias:"b",declared:{state:"complete",objects:10,logicalBytes:100},observed:{state:"complete",objects:12,logicalBytes:100}},{alias:"a",declared:{state:"complete",objects:10,logicalBytes:100},observed:{state:"complete",objects:10,logicalBytes:90}},{alias:"c",declared:{state:"complete",objects:0,logicalBytes:0},observed:{state:"complete",objects:0,logicalBytes:0}},{alias:"d",declared:{state:"complete",objects:10,logicalBytes:100},observed:{state:"complete",objects:8,logicalBytes:110}}],
  },75],
  ["sentry_release_issue_delta_snapshot",{
    scopeAlias:"sample",windowStart:100,windowEnd:200,selectionState:"complete",basis:"supplied_comparable_distinct_issue_observation_counts",
    rows:[{alias:"b",state:"complete",newIssues:4,resolvedIssues:7},{alias:"a",state:"complete",newIssues:5,resolvedIssues:2},{alias:"c",state:"complete",newIssues:0,resolvedIssues:0}],
  },33.33],
  ["pd_workflow_rehearsal_repeatability_snapshot",{
    scopeAlias:"sample",comparisonKey:"same",capturedAt:500,selectionState:"complete",basis:"supplied_matching_ordinary_rehearsal_criteria",
    rows:[{alias:"b",first:"observed_fail",repeat:"observed_pass"},{alias:"a",first:"observed_pass",repeat:"observed_fail"},{alias:"d",first:"observed_fail",repeat:"observed_fail"},{alias:"c",first:"observed_pass",repeat:"observed_pass"}],
  },50],
  ["supabase_build_repeat_size_snapshot",{
    scopeAlias:"sample",comparisonKey:"same",capturedAt:500,selectionState:"complete",basis:"supplied_matching_build_input_and_artifact_size_basis",toleranceBytes:10,
    rows:[{alias:"b",first:{state:"complete",bytes:100},repeat:{state:"complete",bytes:110}},{alias:"a",first:{state:"complete",bytes:100},repeat:{state:"complete",bytes:120}},{alias:"d",first:{state:"complete",bytes:100},repeat:{state:"complete",bytes:89}},{alias:"c",first:{state:"complete",bytes:0},repeat:{state:"complete",bytes:0}}],
  },50],
  ["aws_cloudwatch_evaluation_sequence_snapshot",{"scopeAlias":"sample","windowStart":100,"windowEnd":700,"periodSeconds":100,"selectionState":"complete","basis":"supplied_matching_ordinary_evaluation_slots","rows":[{"start":200,"state":"outside_reference"},{"start":100,"state":"within_reference"},{"start":300,"state":"outside_reference"},{"start":400,"state":"unknown"},{"start":500,"state":"outside_reference"},{"start":600,"state":"within_reference"}]},60],
  ["cf_interruption_interval_union_snapshot",{"scopeAlias":"sample","capturedAt":1000,"windowSeconds":1000,"selectionState":"complete","basis":"supplied_same_software_observation_window","coverageIntervals":[{"startOffsetSeconds":300,"endOffsetSeconds":600},{"startOffsetSeconds":0,"endOffsetSeconds":400},{"startOffsetSeconds":800,"endOffsetSeconds":1000}],"interruptionIntervals":[{"startOffsetSeconds":200,"endOffsetSeconds":400},{"startOffsetSeconds":100,"endOffsetSeconds":300},{"startOffsetSeconds":850,"endOffsetSeconds":950}]},50],
  ["vercel_subscription_manifest_overlap_snapshot",{"scopeAlias":"sample","capturedAt":500,"selectionState":"complete","basis":"supplied_disjoint_ordinary_manifest_set_cardinalities","rows":[{"alias":"b","state":"complete","expectedCount":6,"observedCount":6,"commonCount":6},{"alias":"a","state":"complete","expectedCount":10,"observedCount":10,"commonCount":8},{"alias":"c","state":"complete","expectedCount":0,"observedCount":0,"commonCount":0}]},22.22],
  ["aws_ec2_address_binding_snapshot",{"scopeAlias":"selected_scope","capturedAt":500,"selectionState":"complete","basis":"supplied_selected_address_binding_expectations","rows":[{"alias":"z_unknown","expectedTargetAlias":"target_z","observationState":"unknown","observedTargetAlias":null},{"alias":"d_unexpected","expectedTargetAlias":null,"observationState":"associated","observedTargetAlias":"target_shared"},{"alias":"b_matched_unassociated","expectedTargetAlias":null,"observationState":"unassociated","observedTargetAlias":null},{"alias":"e_different","expectedTargetAlias":"target_a","observationState":"associated","observedTargetAlias":"target_b"},{"alias":"c_missing","expectedTargetAlias":"target_missing","observationState":"unassociated","observedTargetAlias":null},{"alias":"a_matched","expectedTargetAlias":"target_shared","observationState":"associated","observedTargetAlias":"target_shared"}]},60],
  ["pd_dependency_reachability_snapshot",{"scopeAlias":"sample","capturedAt":500,"selectionState":"complete","basis":"supplied_selected_service_dependencies","focusAliases":["f"],"services":[{"alias":"z","state":"complete","dependsOn":[]},{"alias":"d","state":"complete","dependsOn":["c"]},{"alias":"b","state":"complete","dependsOn":["f"]},{"alias":"f","state":"complete","dependsOn":[]},{"alias":"c","state":"complete","dependsOn":["b","a"]},{"alias":"a","state":"complete","dependsOn":["f"]}]},80],
  ["vercel_certificate_validity_snapshot",{"scopeAlias":"sample","asOf":1000,"reviewHorizonSeconds":100,"selectionState":"complete","basis":"supplied_x509_validity_intervals","rows":[{"alias":"d","state":"complete","notBefore":100,"notAfter":1101},{"alias":"b","state":"complete","notBefore":1001,"notAfter":1200},{"alias":"a","state":"complete","notBefore":100,"notAfter":999},{"alias":"c","state":"complete","notBefore":900,"notAfter":1100},{"alias":"e","state":"partial","notBefore":900,"notAfter":null},{"alias":"f","state":"unavailable","notBefore":null,"notAfter":null}]},75],
  ["aws_cloudwatch_log_event_selection_snapshot",{"scopeAlias":"selected_logs","windowStart":100,"windowEnd":200,"selectionState":"complete","basis":"supplied_normalized_log_events","categoryFilter":"request","minimumSeverity":"warning","rows":[{"eventAlias":"event_h","occurredAt":null,"streamAlias":"stream_h","categoryAlias":"other","severity":null},{"eventAlias":"event_f","occurredAt":200,"streamAlias":"stream_f","categoryAlias":"request","severity":"critical"},{"eventAlias":"event_b","occurredAt":120,"streamAlias":null,"categoryAlias":"request","severity":"critical"},{"eventAlias":"event_d","occurredAt":140,"streamAlias":"stream_d","categoryAlias":null,"severity":"info"},{"eventAlias":"event_g","occurredAt":null,"streamAlias":null,"categoryAlias":"request","severity":"error"},{"eventAlias":"event_a","occurredAt":100,"streamAlias":"stream_a","categoryAlias":"request","severity":"warning"},{"eventAlias":"event_e","occurredAt":150,"streamAlias":null,"categoryAlias":"request","severity":null},{"eventAlias":"event_c","occurredAt":130,"streamAlias":"stream_c","categoryAlias":"other","severity":"error"}]},50],
  ["pd_change_window_association_snapshot",{"scopeAlias":"sample","capturedAt":1767225600,"selectionState":"complete","basis":"supplied_common_origin_change_offsets","windowSeconds":7200,"eventOffsetSeconds":3600,"beforeSeconds":600,"afterSeconds":300,"changes":[{"alias":"late","offsetSeconds":3901},{"alias":"near_b","offsetSeconds":3540},{"alias":"missing","offsetSeconds":null},{"alias":"left_edge","offsetSeconds":3000},{"alias":"same_time","offsetSeconds":3600},{"alias":"early","offsetSeconds":2999},{"alias":"right_edge","offsetSeconds":3900},{"alias":"near_a","offsetSeconds":3540}]},71.43],
  ["vercel_env_presence_transition_snapshot",{"scopeAlias":"sample","target":"production","baselineAt":1000,"currentAt":2000,"selectionState":"complete","basis":"supplied_same_scope_target_env_presence","rows":[{"alias":"d","expected":"absent","baseline":"present","current":"present"},{"alias":"b","expected":"present","baseline":"confirmed_absent","current":"present"},{"alias":"a","expected":"absent","baseline":"confirmed_absent","current":"confirmed_absent"},{"alias":"c","expected":"present","baseline":"present","current":"confirmed_absent"},{"alias":"e","expected":"present","baseline":"unknown","current":"confirmed_absent"},{"alias":"f","expected":"present","baseline":"confirmed_absent","current":"unknown"},{"alias":"g","expected":"unknown","baseline":"present","current":"confirmed_absent"}]},50],
  ["aws_iam_action_pattern_snapshot",{"scopeAlias":"selected_scope","capturedAt":500,"selectionState":"complete","basis":"supplied_selected_action_statements_and_candidate_actions","statements":[{"alias":"z_unknown_deny","effect":"Deny","actionPatterns":null},{"alias":"c_deny","effect":"Deny","actionPatterns":["s3:Get?bject","iam:Delete*"]},{"alias":"b_allow","effect":"Allow","actionPatterns":["s3:Get*","iam:PassRole","IAM:*Role","iam:Get*"]},{"alias":"a_allow","effect":"Allow","actionPatterns":["ec2:Describe*"]}],"candidateActions":["s3:GetObject","IAM:GetRole","iam:DeleteUser","ec2:DescribeInstances","lambda:InvokeFunction","iam:PassRole"]},66.67],
  ["aws_secrets_rotation_timing_snapshot",{"scopeAlias":"sample","asOf":1000,"selectionState":"complete","basis":"supplied_rotation_timing_observations","maxCompletionAgeSeconds":100,"reviewHorizonSeconds":20,"rows":[{"alias":"f_unknown","configuration":"unknown","completionState":"unknown","lastCompletedAt":null,"deadlineState":"unknown","nextDeadlineAt":null},{"alias":"c_future","configuration":"enabled","completionState":"recorded","lastCompletedAt":1001,"deadlineState":"recorded","nextDeadlineAt":1021},{"alias":"a_fresh","configuration":"enabled","completionState":"recorded","lastCompletedAt":900,"deadlineState":"recorded","nextDeadlineAt":1020},{"alias":"e_no_completion","configuration":"disabled","completionState":"none_recorded","lastCompletedAt":null,"deadlineState":"recorded","nextDeadlineAt":999},{"alias":"d_no_deadline","configuration":"disabled","completionState":"recorded","lastCompletedAt":800,"deadlineState":"none_recorded","nextDeadlineAt":null},{"alias":"b_at_assessment","configuration":"unknown","completionState":"recorded","lastCompletedAt":1000,"deadlineState":"recorded","nextDeadlineAt":1000}]},33.33],
  ["aws_detective_related_reference_overlap_snapshot",{"scopeAlias":"sample","capturedAt":500,"selectionState":"complete","basis":"supplied_selected_investigation_related_references","investigations":[{"alias":"d","state":"unavailable","findingAliases":[],"findingGroupAliases":[]},{"alias":"b","state":"partial","findingAliases":["shared","f3"],"findingGroupAliases":["shared","g2"]},{"alias":"a","state":"complete","findingAliases":["shared","f1"],"findingGroupAliases":["shared"]},{"alias":"c","state":"complete","findingAliases":[],"findingGroupAliases":[]}]},40],
  ["aws_ec2_ingress_rule_match_snapshot",{"scopeAlias":"selected_group","capturedAt":500,"basis":"supplied_selected_group_ingress_rules_and_ipv4_probes","selectionState":"partial","rulesState":"complete","rules":[{"alias":"z_reference","protocol":"tcp","fromPort":443,"toPort":443,"source":{"kind":"security_group","alias":"caller_group"}},{"alias":"b_web","protocol":"tcp","fromPort":443,"toPort":443,"source":{"kind":"ipv4_cidr","cidr":"203.0.113.87/24"}},{"alias":"a_ssh","protocol":"tcp","fromPort":22,"toPort":22,"source":{"kind":"ipv4_cidr","cidr":"198.51.100.9/32"}}],"probes":[{"alias":"d_unknown","sourceIpv4":"192.0.2.2","protocol":"tcp","port":443},{"alias":"c_no_match","sourceIpv4":"198.51.100.9","protocol":"udp","port":22},{"alias":"b_web_match","sourceIpv4":"203.0.113.255","protocol":"tcp","port":443},{"alias":"a_ssh_match","sourceIpv4":"198.51.100.9","protocol":"tcp","port":22}]},66.67],
  ["stripe_capability_requirement_transition_snapshot",{"scopeAlias":"sample","basis":"supplied_same_account_capability_observations","baselineAt":100,"currentAt":200,"selectionState":"complete","capabilities":[{"alias":"transfers","baseline":{"requested":false,"status":"unrequested","deadline":{"state":"none"},"requirements":{"currentlyDue":{"state":"complete","aliases":[]},"pastDue":{"state":"complete","aliases":[]},"eventuallyDue":{"state":"complete","aliases":[]},"pendingVerification":{"state":"complete","aliases":[]}}},"current":{"requested":true,"status":"unrequested","deadline":{"state":"none"},"requirements":{"currentlyDue":{"state":"complete","aliases":[]},"pastDue":{"state":"complete","aliases":[]},"eventuallyDue":{"state":"complete","aliases":[]},"pendingVerification":{"state":"complete","aliases":[]}}}},{"alias":"card","baseline":{"requested":true,"status":"active","deadline":{"state":"known","timestamp":150},"requirements":{"currentlyDue":{"state":"complete","aliases":["shared","old"]},"pastDue":{"state":"complete","aliases":[]},"eventuallyDue":{"state":"complete","aliases":["shared"]},"pendingVerification":{"state":"complete","aliases":["review"]}}},"current":{"requested":true,"status":"inactive","deadline":{"state":"known","timestamp":250},"requirements":{"currentlyDue":{"state":"complete","aliases":["shared","new"]},"pastDue":{"state":"complete","aliases":["shared"]},"eventuallyDue":{"state":"complete","aliases":["shared"]},"pendingVerification":{"state":"complete","aliases":[]}}}}]},50],
  ["aws_inspector_finding_selection_snapshot",{"scopeAlias":"sample","capturedAt":1000,"selectionState":"complete","basis":"supplied_inspector_finding_observations","criteria":{"statuses":["SUPPRESSED","ACTIVE"],"severities":["CRITICAL","HIGH"],"exploitAvailability":["YES"],"fixAvailability":["PARTIAL","YES"]},"rows":[{"alias":"d_unknown","status":"ACTIVE","severity":"HIGH","exploitAvailable":null,"fixAvailable":"PARTIAL"},{"alias":"c_excluded","status":"CLOSED","severity":null,"exploitAvailable":null,"fixAvailable":null},{"alias":"b_match","status":"SUPPRESSED","severity":"HIGH","exploitAvailable":"YES","fixAvailable":"PARTIAL"},{"alias":"a_match","status":"ACTIVE","severity":"CRITICAL","exploitAvailable":"YES","fixAvailable":"YES"}]},66.67],
];
function assertSubset(actual,expected,path="findings"){
  if(Array.isArray(expected)){
    assert.ok(Array.isArray(actual),path);
    assert.equal(actual.length,expected.length,path);
    expected.forEach((value,i)=>assertSubset(actual[i],value,path+"["+i+"]"));
  }else if(expected!==null&&typeof expected==="object"){
    assert.ok(actual!==null&&typeof actual==="object"&&!Array.isArray(actual),path);
    for(const [key,value] of Object.entries(expected)){
      assert.ok(Object.prototype.hasOwnProperty.call(actual,key),path+"."+key);
      assertSubset(actual[key],value,path+"."+key);
    }
  }else assert.deepEqual(actual,expected,path);
}
async function withClient(mode,fn){
  const client=new Client({name:"standalone-install-smoke",version:"0.1.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:launch,cwd,stderr:"pipe",env:{...env,HUGR_MCP_TEXT_MODE:mode}});
  try{await client.connect(transport);return await fn(client);}
  finally{await client.close();}
}
try{
  const catalogResult=await exec(process.execPath,[...launch,"--catalog"],{cwd,env,timeout:15000});
  const catalog=JSON.parse(catalogResult.stdout);
  assert.equal(catalogResult.stderr,"");
  assert.deepEqual(catalog.qualified.map(t=>t.name).sort(),expected);
  assert.equal(catalog.importedCandidates,inv.tools.length-expected.length);
  assert.deepEqual(cases.map(([name])=>name).sort(),expected,"Every qualified tool requires exactly one install-smoke fixture");
  assert.ok(catalog.qualified.every(t=>t.scope==="offline_snapshot"));
  assert.deepEqual(unscoredCases.map(t=>t.name).sort(),expected,"Every qualified tool requires one unscored install fixture");
  assert.equal(new Set(unscoredCases.map(t=>t.name)).size,expected.length);
  assert.ok(unscoredDistinctionCases.every(t=>expected.includes(t.name)));
  const unscoredJson=new Map();
  const scoredFindingsJson=new Map();
  await assert.rejects(exec(process.execPath,[...launch,"--not-a-supported-option"],{cwd,env,timeout:15000}),err=>{
    assert.equal(err.code,1);
    assert.equal(err.stdout,"");
    assert.match(err.stderr,/startup failed/i);
    return true;
  });
  const observedSummaries = new Map([
    ["sentry_release_issue_delta_snapshot", {counts:{selected:3,comparable:3},totals:{newIssues:9,resolvedIssues:9,netDelta:0,positiveDelta:3,negativeMagnitude:3}}],
    ["pd_grouping_observation_snapshot", {counts:{alerts:100,groups:92,selected:2,comparable:2}}],
    ["vercel_check_duration_snapshot", {counts:{selected:2,comparable:2,overBudget:1,withinBudget:1}}],
    ["stripe_issuing_evidence_chain_snapshot", {counts:{selectedDisputes:5,determinableChains:4,unknownChains:1}}],
    ["aws_rds_cost_review_snapshot", {counts:{selected:3,observed:2,assessable:2,flaggedAssessable:1}}],
  ]);
  for(const mode of ["json","summary"]){
    await withClient(mode,async client=>{
      assert.equal(client.getServerVersion()?.name,"hugr-mcp");
      const list=await client.listTools();
      assert.deepEqual(list.tools.map(t=>t.name).sort(),expected);
      // Exercise both fresh (json) and rediscovered (summary) validators
      // before the complete scored and unscored invocation matrices.
      if(mode==="summary")assert.deepEqual(await client.listTools(),list);
      const hash=createHash("sha256").update(JSON.stringify(list)).digest("hex");
      if(mode==="json") descriptorsSha256=hash;
      else assert.equal(hash,descriptorsSha256);
      for(const t of list.tools){
        assert.equal(t.annotations?.openWorldHint,false);
        assert.equal(t.annotations?.readOnlyHint,true);
      }
      for(const [name,args,score] of cases){
        const r=CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
        assert.notEqual(r.isError,true);
        assert.equal(r.structuredContent?.tool,name);
        assert.equal(r.structuredContent?.decision?.score,score);
        assert.ok(r.structuredContent?.findings,name+" complete scored findings");
        assert.ok(Buffer.byteLength(JSON.stringify(r.structuredContent),"utf8")<=20_000,name+" canonical scored bound");
        if(mode==="json")scoredFindingsJson.set(name,r.structuredContent.findings);
        else assert.deepEqual(r.structuredContent.findings,scoredFindingsJson.get(name),name+" scored findings mode parity");
        const item=r.content[0];
        assert.equal(item.type,"text");
        if(mode==="json")assert.deepEqual(JSON.parse(item.text),r.structuredContent);
        else {
          const summary=JSON.parse(item.text);
          assert.equal(summary.score,score);
          if(observedSummaries.has(name)){
            assertSubset(summary.observations,observedSummaries.get(name),name);
            assertSubset(r.structuredContent.findings,summary.observations,name);
            assert.ok(summary.limitation.length>0,name);
            observedSummaries.delete(name);
          }
        }
      }
      if(mode==="summary")assert.equal(observedSummaries.size,0);
      for(const [index,fixture] of [...unscoredCases,...unscoredDistinctionCases].entries()){
        const r=CallToolResultSchema.parse(await client.callTool({name:fixture.name,arguments:fixture.args}));
        assert.equal(r.isError,true,fixture.name);
        assert.equal(r.content.length,2,fixture.name);
        assert.deepEqual(r.content[0],{type:"text",text:'{"error":"insufficient_evidence"}'},fixture.name);
        assert.ok(r.structuredContent,fixture.name);
        assert.deepEqual(Object.keys(r.structuredContent).sort(),["error","findings","protocol","tool"],fixture.name);
        assert.equal(r.structuredContent.protocol,"hugr/unscored/1",fixture.name);
        assert.equal(r.structuredContent.tool,fixture.name);
        assert.equal(r.structuredContent.error,"insufficient_evidence",fixture.name);
        assertSubset(r.structuredContent.findings,fixture.expectedFindings,fixture.name);
        const detail=r.content[1];
        assert.equal(detail.type,"text",fixture.name);
        assert.deepEqual(JSON.parse(detail.text),r.structuredContent,fixture.name);
        assert.ok(Buffer.byteLength(detail.text,"utf8")<=20_000,fixture.name);
        if(mode==="json")unscoredJson.set(index,r);
        else assert.deepEqual(r,unscoredJson.get(index),fixture.name+" unscored mode parity");
      }
      for(const name of [...cloudflareFinalLegacyNames,...bypassIdentityWafLegacyNames,...firewallConnectivityDlpLegacyNames,...contextSessionRouteLegacyNames,...issueWarningFunctionLegacyNames,...alertAccessNetworkLegacyNames,...roleScopeLegacyNames,...authorizationIncidentSandboxLegacyNames,...cardIncidentDnsLegacyNames,...issuingReleaseBgpLegacyNames,...postureReplayConfigLegacyNames,...workerJwtPaymentActionLegacyNames,...findingAutomationAccessGroupLegacyNames,...recurrenceRelationshipThresholdLegacyNames,"aws_rds_db_cost_optimizer","stripe_price_migration_verifier","vercel_build_cache_health","sentry_pre_deploy_baseline_snapshot","sentry_error_backlog_overview","pd_required_field_audit","pd_incident_health_snapshot","aws_cloudwatch_get_metric_statistics","aws_cloudwatch_metric_anomaly_check","aws_lambda_concurrency_capacity_planner","aws_lambda_function_health_snapshot","supabase_fleet_cost_audit","supabase_connection_pool_diagnostics","stripe_cancellation_spike_analysis","sentry_deploy_regression_report","vercel_canary_health_snapshot","stripe_ops_charge_refund_resolver","pd_oncall_program_health_audit","supabase_pitr_restore_readiness","sentry_latency_spike_investigation","vercel_deployment_failure_triage","aws_rds_db_instance_health","aws_ec2_instance_health_triage","sentry_alert_noise_audit","vercel_log_drain_health_check","stripe_entitlement_rollout_verifier","pd_alert_grouping_diagnosis","supabase_replica_scale_readiness","vercel_feature_flag_deployment_state","aws_rds_db_event_log","pd_related_incident_audit","stripe_payment_failure_triage","sentry_postmortem_builder","supabase_schema_deploy_gate","stripe_dispute_portfolio_review","pd_status_post_ready","stripe_terminal_fleet_audit","aws_lambda_event_source_triage","cf_platform_incident_triage","aws_cloudwatch_get_metric_data","vercel_check_gated_promotion","stripe_webhook_delivery_lag_vs_edge","pd_escalation_resolver","supabase_storage_compliance_snapshot","sentry_release_regression_analysis","pd_workflow_finder","supabase_edge_deploy_readiness","aws_cloudwatch_alarm_triage","cf_incident_triage","vercel_webhook_registration_check","aws_ec2_elastic_ip_inventory","pd_service_topology_snapshot","vercel_ssl_cert_health","aws_cloudwatch_filter_log_events","pd_deployment_rca","vercel_broken_env_recovery_check","aws_iam_policy_overprivilege_scan","aws_security_secrets_rotation_compliance","aws_security_ext_detective_finding_groups","aws_ec2_security_group_audit","stripe_account_capability_inspector","aws_security_vulnerability_triage"]){
        assert.ok(!expected.includes(name));
        const r=CallToolResultSchema.parse(await client.callTool({name,arguments:{}}));
        assert.equal(r.isError,true);
      }
    });
  }
  return {standalone:"PASS",compiled,descriptorsSha256,qualified:expected.length,invoked:cases.length,unscoredInvoked:unscoredCases.length,unscoredDistinctionCases:unscoredDistinctionCases.length,scoredEvidenceParity:true,unscoredEvidenceParity:true,canonicalByteLimit:20_000,textModes:2,cwdIndependent:true,productionDependenciesOnly:!distribution,dependencyFree:distribution,excludedLiveSdkClients:excludedLiveSdkClientCount};
}finally{await rm(cwd,{recursive:true,force:true});}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const compiled=process.argv[2]==="--compiled";
  assert.deepEqual(process.argv.slice(2),compiled?["--compiled"]:[]);
  console.log(JSON.stringify(await runInstallSmoke({compiled})));
}
