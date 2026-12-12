import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL="aws_iam_role_permission_scope_snapshot";
const basis=z.literal("supplied_normalized_role_statements");
const permissionStatement=z.strictObject({
  policyAlias:observationId,
  statementAlias:observationId,
  policyKind:z.enum(["inline","managed"]),
  effect:z.enum(["allow","deny","unknown"]),
  actionScope:z.enum(["all","service_wildcard","specific","unknown"]),
  resourceScope:z.enum(["all","specific","unknown"]),
  conditionState:z.enum(["none","present","unknown"]),
});
const trustStatement=z.strictObject({
  statementAlias:observationId,
  effect:z.enum(["allow","deny","unknown"]),
  principalClass:z.enum(["wildcard","account","service","federated","unknown"]),
  conditionState:z.enum(["none","present","unknown"]),
  actionClass:z.enum(["assume_role","other","unknown"]),
});
export const RolePermissionScopeInput=z.strictObject({
  roleAlias:observationId,
  capturedAt:epochSeconds,
  basis,
  policySetState:z.enum(["complete","partial","unavailable"]),
  trustPolicyState:z.enum(["complete","partial","unavailable"]),
  permissionStatements:z.array(permissionStatement).max(24),
  trustStatements:z.array(trustStatement).max(12),
}).superRefine((v,ctx)=>{
  if(v.policySetState==="unavailable"&&v.permissionStatements.length>0)
    ctx.addIssue({code:"custom",path:["permissionStatements"],message:"Unavailable permission observations must be empty"});
  if(v.trustPolicyState==="unavailable"&&v.trustStatements.length>0)
    ctx.addIssue({code:"custom",path:["trustStatements"],message:"Unavailable trust observations must be empty"});
  const kinds=new Map<string,string>();
  const seen=new Set<string>();
  v.permissionStatements.forEach((s,i)=>{
    const key=s.policyAlias+"\u0000"+s.statementAlias;
    if(seen.has(key))ctx.addIssue({code:"custom",path:["permissionStatements",i,"statementAlias"],message:"Duplicate statement alias within policy"});
    seen.add(key);
    if(kinds.has(s.policyAlias)&&kinds.get(s.policyAlias)!==s.policyKind)
      ctx.addIssue({code:"custom",path:["permissionStatements",i,"policyKind"],message:"One policy alias must have one policy kind"});
    kinds.set(s.policyAlias,s.policyKind);
  });
  if(kinds.size>20)ctx.addIssue({code:"custom",path:["permissionStatements"],message:"At most 20 supplied policy aliases"});
  const trustSeen=new Set<string>();
  v.trustStatements.forEach((s,i)=>{
    if(trustSeen.has(s.statementAlias))ctx.addIssue({code:"custom",path:["trustStatements",i,"statementAlias"],message:"Duplicate trust statement alias"});
    trustSeen.add(s.statementAlias);
  });
});
type Input=z.infer<typeof RolePermissionScopeInput>;
type Permission=z.infer<typeof permissionStatement>;
type Trust=z.infer<typeof trustStatement>;
const permissionClass=z.enum(["unrestricted_admin_scope","conditional_admin_scope","broad_action_scope","conditional_broad_action_scope","unrestricted_service_scope","conditional_service_scope","service_action_scope","conditional_service_action_scope","unrestricted_wildcard_resource","conditional_wildcard_resource","specific_or_conditioned_allow","deny_observation","unverified"]);
const trustClass=z.enum(["unrestricted_wildcard_trust","conditional_wildcard_trust","scoped_trust","deny_observation","unverified"]);
const count=z.number().int().min(0).max(24);
const findingsShape=z.strictObject({
  roleAlias:observationId,capturedAt:epochSeconds,basis,
  policySetState:z.enum(["complete","partial","unavailable"]),
  trustPolicyState:z.enum(["complete","partial","unavailable"]),
  permissionStatements:z.array(permissionStatement.extend({classification:permissionClass})).max(24),
  trustStatements:z.array(trustStatement.extend({classification:trustClass})).max(12),
  counts:z.strictObject({
    permissionStatementCount:count,allowStatementCount:count,denyStatementCount:count,unknownEffectStatementCount:count,comparableAllowStatementCount:count,broadAllowStatementCount:count,
    unrestrictedAdminAllowCount:count,conditionalAdminAllowCount:count,serviceWildcardAllowCount:count,wildcardResourceAllowCount:count,
    unverifiedPermissionCount:count,trustStatementCount:z.number().int().min(0).max(12),
    unrestrictedWildcardTrustCount:z.number().int().min(0).max(12),conditionalWildcardTrustCount:z.number().int().min(0).max(12),
    denyTrustStatementCount:z.number().int().min(0).max(12),unverifiedTrustCount:z.number().int().min(0).max(12),
  }),
  broadAllowSharePercent:z.number().min(0).max(100).nullable(),
  permissionObservationCoverage:z.number().min(0).max(1).nullable(),
  scoreStatus:z.enum(["scorable","policy_selection_incomplete","unknown_permission_facts","no_allow_observations"]),
  dataQuality:z.enum(["complete","partial","unavailable"]),
});
type Findings=z.infer<typeof findingsShape>;
function classifyPermission(s:Permission):z.infer<typeof permissionClass>{
  if(s.effect==="unknown"||s.actionScope==="unknown"||s.resourceScope==="unknown"||s.conditionState==="unknown")return "unverified";
  if(s.effect==="deny")return "deny_observation";
  if(s.actionScope==="all"&&s.resourceScope==="all")return s.conditionState==="none"?"unrestricted_admin_scope":"conditional_admin_scope";
  if(s.actionScope==="all")return s.conditionState==="none"?"broad_action_scope":"conditional_broad_action_scope";
  if(s.actionScope==="service_wildcard"&&s.resourceScope==="all")return s.conditionState==="none"?"unrestricted_service_scope":"conditional_service_scope";
  if(s.actionScope==="service_wildcard")return s.conditionState==="none"?"service_action_scope":"conditional_service_action_scope";
  if(s.resourceScope==="all")return s.conditionState==="none"?"unrestricted_wildcard_resource":"conditional_wildcard_resource";
  return "specific_or_conditioned_allow";
}
function classifyTrust(s:Trust):z.infer<typeof trustClass>{
  if(s.effect==="unknown"||s.principalClass==="unknown"||s.conditionState==="unknown"||s.actionClass==="unknown")return "unverified";
  if(s.effect==="deny")return "deny_observation";
  if(s.actionClass==="assume_role"&&s.principalClass==="wildcard")return s.conditionState==="none"?"unrestricted_wildcard_trust":"conditional_wildcard_trust";
  return "scoped_trust";
}
function derive(input:Input):Findings{
  const permissions=input.permissionStatements.map(s=>({...s,classification:classifyPermission(s)}))
    .sort((a,b)=>compare(a.policyAlias,b.policyAlias)||compare(a.statementAlias,b.statementAlias));
  const trust=input.trustStatements.map(s=>({...s,classification:classifyTrust(s)}))
    .sort((a,b)=>compare(a.statementAlias,b.statementAlias));
  const allow=permissions.filter(s=>s.effect==="allow"&&s.classification!=="unverified");
  const broad=permissions.filter(s=>["unrestricted_admin_scope","conditional_admin_scope","broad_action_scope","conditional_broad_action_scope","unrestricted_service_scope","conditional_service_scope","service_action_scope","conditional_service_action_scope","unrestricted_wildcard_resource","conditional_wildcard_resource"].includes(s.classification));
  const unrestrictedAdmin=permissions.filter(s=>s.classification==="unrestricted_admin_scope");
  const conditionalAdmin=permissions.filter(s=>s.classification==="conditional_admin_scope");
  const serviceWildcard=permissions.filter(s=>s.classification==="unrestricted_service_scope"||s.classification==="conditional_service_scope"||s.classification==="service_action_scope"||s.classification==="conditional_service_action_scope");
  const wildcardResource=permissions.filter(s=>s.classification==="unrestricted_wildcard_resource"||s.classification==="conditional_wildcard_resource");
  const unverifiedPermission=permissions.filter(s=>s.classification==="unverified");
  const unrestrictedTrust=trust.filter(s=>s.classification==="unrestricted_wildcard_trust");
  const conditionalTrust=trust.filter(s=>s.classification==="conditional_wildcard_trust");
  const denyTrust=trust.filter(s=>s.classification==="deny_observation");
  const unverifiedTrust=trust.filter(s=>s.classification==="unverified");
  return {
    roleAlias:input.roleAlias,capturedAt:input.capturedAt,basis:input.basis,
    policySetState:input.policySetState,trustPolicyState:input.trustPolicyState,
    permissionStatements:permissions,trustStatements:trust,
    counts:{
      permissionStatementCount:permissions.length,allowStatementCount:permissions.filter(s=>s.effect==="allow").length,
      denyStatementCount:permissions.filter(s=>s.effect==="deny").length,unknownEffectStatementCount:permissions.filter(s=>s.effect==="unknown").length,
      comparableAllowStatementCount:allow.length,broadAllowStatementCount:broad.length,
      unrestrictedAdminAllowCount:unrestrictedAdmin.length,conditionalAdminAllowCount:conditionalAdmin.length,serviceWildcardAllowCount:serviceWildcard.length,
      wildcardResourceAllowCount:wildcardResource.length,unverifiedPermissionCount:unverifiedPermission.length,
      trustStatementCount:trust.length,unrestrictedWildcardTrustCount:unrestrictedTrust.length,conditionalWildcardTrustCount:conditionalTrust.length,
      denyTrustStatementCount:denyTrust.length,unverifiedTrustCount:unverifiedTrust.length,
    },
    broadAllowSharePercent:allow.length?pct(broad.length,allow.length):null,
    permissionObservationCoverage:permissions.length?(permissions.length-unverifiedPermission.length)/permissions.length:null,
    scoreStatus:input.policySetState!=="complete"?"policy_selection_incomplete":unverifiedPermission.length>0?"unknown_permission_facts":allow.length===0?"no_allow_observations":"scorable",
    dataQuality:input.policySetState==="unavailable"&&input.trustPolicyState==="unavailable"?"unavailable":input.policySetState==="complete"&&input.trustPolicyState==="complete"&&unverifiedPermission.length===0&&unverifiedTrust.length===0?"complete":"partial",
  };
}
export const RolePermissionScopeFindings=findingsShape.superRefine((value,ctx)=>{
  const strip=(record:Record<string,unknown>)=>{const {classification,...rest}=record;return rest;};
  const input=RolePermissionScopeInput.safeParse({roleAlias:value.roleAlias,capturedAt:value.capturedAt,basis:value.basis,
    policySetState:value.policySetState,trustPolicyState:value.trustPolicyState,
    permissionStatements:value.permissionStatements.map(strip),trustStatements:value.trustStatements.map(strip)});
  if(!input.success||JSON.stringify(value)!==JSON.stringify(derive(input.data)))
    ctx.addIssue({code:"custom",message:"Complete canonical observations, classifications and accounting must agree"});
});
export function assessRolePermissionScope(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const input=RolePermissionScopeInput.parse(raw);
  const findings=RolePermissionScopeFindings.parse(derive(input));
  if(findings.scoreStatus!=="scorable")
    return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const permissions=findings.permissionStatements,trust=findings.trustStatements;
  const allow=permissions.filter(s=>s.effect==="allow"&&s.classification!=="unverified");
  const broad=permissions.filter(s=>s.effect==="allow"&&s.classification!=="unverified"&&s.classification!=="specific_or_conditioned_allow");
  const unrestrictedTrust=trust.filter(s=>s.classification==="unrestricted_wildcard_trust");
  const conditionalTrust=trust.filter(s=>s.classification==="conditional_wildcard_trust");
  const partial=findings.dataQuality!=="complete";
  const affected=[
    ...broad.map(s=>"policy/"+s.policyAlias+"/"+s.statementAlias),
    ...unrestrictedTrust.map(s=>"trust/"+s.statementAlias),
    ...conditionalTrust.map(s=>"trust/"+s.statementAlias),
  ];
  const score=findings.broadAllowSharePercent!;
  const verdict=partial?"partial_role_permission_scope":
    unrestrictedTrust.length>0?"unrestricted_wildcard_trust_observed":
    broad.length>0?"broad_permission_scope_observed":"no_broad_permission_scope_observed";
  return snapshotReport({
    tool:TOOL,
    scope:{scope:input.roleAlias,captured_at:input.capturedAt,source:"operator-supplied normalized IAM permission and trust-policy observations"},
    decision:{
      verdict,headline:broad.length+" / "+allow.length+" fully observed Allow statements have broad action/resource scope.",
      score,score_semantics:"Share of fully observed Allow statements with Action=* or service wildcard and/or Resource=* (%); statement-level scope indicator only, not effective permission coverage.",
      confidence:1,rationale:[
        "Only supplied normalized policy and trust statements are classified; no AWS policy evaluation or provider lookup is performed.",
        "Confidence is complete permission-observation coverage, not confidence in effective access or the independent trust context.",
        "Classification labels describe normalized syntactic patterns only; unrestricted means no supplied condition, not unrestricted effective permissions.",
        "Explicit Deny statements are retained as evidence but are not used to cancel Allow statements or compute effective permissions.",
        "Trust-policy wildcard principals are reported separately from permission statement scope.",
        "Conditions are classified as present or absent but their expressions are not evaluated."
      ],counts:findings.counts,
    },
    sources:[
      {source:"supplied_permission_policy_observations",status:"ok",records:permissions.length},
      {source:"supplied_trust_policy_observations",status:partial?"degraded":"ok",records:trust.length},
    ],
    degraded:partial?[{source:"supplied_trust_policy_observations",code:"partial_data",reason:"Trust-policy selection is incomplete or contains unknown facts.",impact:"No conclusion is made about the complete set of principals that can assume this role.",confidence_penalty:0}]:[],
    affected,
    impact:"Broad statement patterns and trust-principal classes are reported. Effective access, role compromise impact, reachable resources and business consequences are not evaluated.",
    skillPath:"packages/aws-iam/src/tools/tl_role_permission_blast_radius/MIGRATION.md",
    rules:[
      "Use synthetic aliases; do not include role ARNs, account IDs, principal ARNs or raw policy JSON.",
      "A broad Allow pattern is not a proof of effective access; conditions and other IAM policy layers are outside scope.",
      "Deny statements are observations only and are not evaluated against Allows.",
      "No provider calls, credentials, account discovery, remediation or configuration changes."
    ],
    findings,
    nextAction:affected.length?{action:"Review the supplied broad Allow patterns and trust-policy observations against the complete AWS authorization context.",why:"This snapshot identifies broad statement scope, not effective permissions or exploitability."}:undefined
  },now);
}
