import {describe,it,expect} from "vitest";
import {assessRolePermissionScope,RolePermissionScopeInput,RolePermissionScopeFindings,TOOL} from "./snapshot.js";
import {prepareQualifiedEnvelope} from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const base=()=>({roleAlias:"role",capturedAt:500,basis:"supplied_normalized_role_statements",policySetState:"complete",trustPolicyState:"complete",
 permissionStatements:[
  {policyAlias:"managed",statementAlias:"admin",policyKind:"managed",effect:"allow",actionScope:"all",resourceScope:"all",conditionState:"none"},
  {policyAlias:"inline",statementAlias:"service",policyKind:"inline",effect:"allow",actionScope:"service_wildcard",resourceScope:"specific",conditionState:"none"},
  {policyAlias:"managed",statementAlias:"deny",policyKind:"managed",effect:"deny",actionScope:"all",resourceScope:"all",conditionState:"none"},
 ],
 trustStatements:[
  {statementAlias:"wild",effect:"allow",principalClass:"wildcard",conditionState:"none",actionClass:"assume_role"},
  {statementAlias:"lambda",effect:"allow",principalClass:"service",conditionState:"none",actionClass:"assume_role"},
 ]});
const assess=(raw:unknown=base())=>{
 const r=assessRolePermissionScope(raw,now);
 if(r.kind!=="validated_candidate")throw Error("expected scored report");
 const checked=prepareQualifiedEnvelope(TOOL,r.envelope,RolePermissionScopeFindings);
 expect(checked.ok).toBe(true);
 return r.envelope;
};
describe("offline IAM role permission scope",()=>{
 it("separates broad Allow scope, Deny observations and wildcard trust",()=>{
  const e=assess();
  expect(e.decision).toMatchObject({score:100,verdict:"unrestricted_wildcard_trust_observed"});
  expect(e.findings.counts).toMatchObject({permissionStatementCount:3,allowStatementCount:2,denyStatementCount:1,broadAllowStatementCount:2,unrestrictedAdminAllowCount:1,serviceWildcardAllowCount:1,unrestrictedWildcardTrustCount:1});
  expect(e.impact.affected_resources).toEqual(["policy/inline/service","policy/managed/admin","trust/wild"]);
 });
 it("counts Action=* with a specific resource as broad action scope",()=>{
  const s=base();s.permissionStatements=[{policyAlias:"p",statementAlias:"a",policyKind:"inline",effect:"allow",actionScope:"all",resourceScope:"specific",conditionState:"none"}];
  s.trustStatements=[];
  const e=assess(s);
  expect(e.findings.permissionStatements[0]!.classification).toBe("broad_action_scope");
  expect(e.findings.counts.broadAllowStatementCount).toBe(1);
 });
 it("distinguishes conditional broad patterns from unrestricted ones",()=>{
  const s=base();s.permissionStatements=[{...s.permissionStatements[0]!,conditionState:"present"}];s.trustStatements=[];
  const e=assess(s);
  expect(e.findings.permissionStatements[0]!.classification).toBe("conditional_admin_scope");
  expect(e.findings.counts.conditionalAdminAllowCount).toBe(1);
 });
 it("does not score incomplete policy selection or unknown permission facts",()=>{
  const partial=base();partial.policySetState="partial";
  expect(assessRolePermissionScope(partial,now)).toMatchObject({kind:"not_scored",reason:"insufficient_evidence"});
  const unknown=base();unknown.permissionStatements[0]!.actionScope="unknown";
  expect(assessRolePermissionScope(unknown,now)).toMatchObject({kind:"not_scored",reason:"insufficient_evidence"});
 });
 it("retains a permission score but marks incomplete trust evidence as partial",()=>{
  const s=base();s.permissionStatements=[{...s.permissionStatements[0]!,actionScope:"specific",resourceScope:"specific"}];s.trustPolicyState="unavailable";s.trustStatements=[];
  const e=assess(s);
  expect(e.decision).toMatchObject({score:0,verdict:"partial_role_permission_scope"});
  expect(e.degraded[0]).toMatchObject({source:"supplied_trust_policy_observations",code:"partial_data"});
 });
 it("does not claim trust risk for scoped service principals or non-AssumeRole actions",()=>{
  const s=base();s.permissionStatements=[{...s.permissionStatements[1]!}];
  s.trustStatements=[{statementAlias:"svc",effect:"allow",principalClass:"service",conditionState:"none",actionClass:"assume_role"}];
  const e=assess(s);
  expect(e.findings.counts.unrestrictedWildcardTrustCount).toBe(0);
  expect(e.findings.counts.broadAllowStatementCount).toBe(1);
 });
 it("rejects duplicate aliases and raw provider fields",()=>{
  const s=base();
  expect(RolePermissionScopeInput.safeParse({...s,permissionStatements:[s.permissionStatements[0],s.permissionStatements[0]]}).success).toBe(false);
  expect(RolePermissionScopeInput.safeParse({...s,unexpected:"raw-policy"}).success).toBe(false);
  expect(RolePermissionScopeInput.safeParse({...s,trustStatements:[{...s.trustStatements[0],principalArn:"arn:aws:iam::123:root"}]}).success).toBe(false);
 });
 it("is deterministic and bounded at 24 permission and 12 trust statements",()=>{
  const permissionStatements=Array.from({length:24},(_,i)=>({policyAlias:"p"+String(i%20).padStart(2,"0")+"x".repeat(45),statementAlias:"s"+String(i).padStart(2,"0")+"x".repeat(45),policyKind:i%2?"inline" as const:"managed" as const,effect:"allow" as const,actionScope:"specific" as const,resourceScope:"specific" as const,conditionState:"none" as const}));
  const trustStatements=Array.from({length:12},(_,i)=>({statementAlias:"t"+String(i).padStart(2,"0")+"x".repeat(45),effect:"allow" as const,principalClass:"service" as const,conditionState:"none" as const,actionClass:"assume_role" as const}));
  const s={roleAlias:"r".repeat(48),capturedAt:500,basis:"supplied_normalized_role_statements",policySetState:"complete" as const,trustPolicyState:"complete" as const,permissionStatements,trustStatements};
  const a=assess(s),b=assess({...s,permissionStatements:[...permissionStatements].reverse(),trustStatements:[...trustStatements].reverse()});
  expect(a).toEqual(b);
  const checked=prepareQualifiedEnvelope(TOOL,a,RolePermissionScopeFindings);
  if(!checked.ok)throw Error(checked.reason);
  console.info("HUGR_IAM_ROLE_PERMISSION_SCOPE "+JSON.stringify({permissions:24,trust:12,aliasLength:48,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCallBasis:"source_review_only"}));
 });
 it.each([
  ["all","all","none","unrestricted_admin_scope"],
  ["all","all","present","conditional_admin_scope"],
  ["all","specific","none","broad_action_scope"],
  ["all","specific","present","conditional_broad_action_scope"],
  ["service_wildcard","all","none","unrestricted_service_scope"],
  ["service_wildcard","all","present","conditional_service_scope"],
  ["service_wildcard","specific","none","service_action_scope"],
  ["service_wildcard","specific","present","conditional_service_action_scope"],
  ["specific","all","none","unrestricted_wildcard_resource"],
  ["specific","all","present","conditional_wildcard_resource"],
  ["specific","specific","none","specific_or_conditioned_allow"],
 ])("classifies supplied scope %s/%s/%s as %s",(actionScope,resourceScope,conditionState,classification)=>{
  const s=base();s.permissionStatements=[{...s.permissionStatements[0]!,actionScope:actionScope!,resourceScope:resourceScope!,conditionState:conditionState!}];s.trustStatements=[];
  const e=assess(s);
  expect(e.findings.permissionStatements[0]!.classification).toBe(classification);
  expect(e.decision.score).toBe(classification==="specific_or_conditioned_allow"?0:100);
 });
 it("separates empty, unavailable and partial evidence without discarding scope metadata",()=>{
  const s={...base(),permissionStatements:[],trustStatements:[]};
  const empty=assessRolePermissionScope(s,now);
  const unavailable=assessRolePermissionScope({...s,policySetState:"unavailable",trustPolicyState:"unavailable"},now);
  const partial=assessRolePermissionScope({...s,policySetState:"partial"},now);
  expect(empty).toMatchObject({kind:"not_scored",findings:{roleAlias:"role",capturedAt:500,basis:"supplied_normalized_role_statements",policySetState:"complete",trustPolicyState:"complete",dataQuality:"complete",scoreStatus:"no_allow_observations",broadAllowSharePercent:null,permissionObservationCoverage:null}});
  expect(unavailable).toMatchObject({kind:"not_scored",findings:{dataQuality:"unavailable",policySetState:"unavailable",trustPolicyState:"unavailable",scoreStatus:"policy_selection_incomplete"}});
  expect(partial).toMatchObject({kind:"not_scored",findings:{dataQuality:"partial",policySetState:"partial",scoreStatus:"policy_selection_incomplete"}});
 });
 it("retains known ratios and all evidence when one supplied permission fact is unknown",()=>{
  const s=base();s.permissionStatements[0]!.actionScope="unknown";
  const r=assessRolePermissionScope(s,now);
  expect(r).toMatchObject({kind:"not_scored",findings:{counts:{permissionStatementCount:3,allowStatementCount:2,denyStatementCount:1,comparableAllowStatementCount:1,broadAllowStatementCount:1,unverifiedPermissionCount:1},permissionObservationCoverage:2/3,broadAllowSharePercent:100,scoreStatus:"unknown_permission_facts"}});
  if(r.kind!=="not_scored")throw Error("expected complete unscored evidence");
  expect(r.findings.permissionStatements).toHaveLength(3);
  expect(r.findings.trustStatements).toHaveLength(2);
  expect(RolePermissionScopeFindings.safeParse(r.findings).success).toBe(true);
 });
 it("does not turn complete Deny-only observations into a measured zero Allow ratio",()=>{
  const s=base();s.permissionStatements=[{...s.permissionStatements[2]!}];s.trustStatements=[];
  expect(assessRolePermissionScope(s,now)).toMatchObject({kind:"not_scored",findings:{scoreStatus:"no_allow_observations",broadAllowSharePercent:null,counts:{allowStatementCount:0,denyStatementCount:1,comparableAllowStatementCount:0}}});
 });
 it("keeps conditional and non-AssumeRole trust witnesses separate from the permission ratio",()=>{
  const s=base();s.trustStatements=[
   {statementAlias:"a",effect:"allow",principalClass:"wildcard",conditionState:"present",actionClass:"assume_role"},
   {statementAlias:"b",effect:"allow",principalClass:"wildcard",conditionState:"none",actionClass:"other"},
   {statementAlias:"c",effect:"deny",principalClass:"wildcard",conditionState:"none",actionClass:"assume_role"},
  ];
  const e=assess(s);
  expect(e.findings.trustStatements.map(t=>t.classification)).toEqual(["conditional_wildcard_trust","scoped_trust","deny_observation"]);
  expect(e.findings.counts).toMatchObject({conditionalWildcardTrustCount:1,unrestrictedWildcardTrustCount:0,denyTrustStatementCount:1});
  expect(e.decision.score).toBe(100);
  expect(e.impact.affected_resources).toEqual(["policy/inline/service","policy/managed/admin","trust/a"]);
 });
 it("rejects unavailable rows, contradictory policy kinds and excess collections",()=>{
  const s=base();
  expect(RolePermissionScopeInput.safeParse({...s,policySetState:"unavailable"}).success).toBe(false);
  expect(RolePermissionScopeInput.safeParse({...s,trustPolicyState:"unavailable"}).success).toBe(false);
  expect(RolePermissionScopeInput.safeParse({...s,permissionStatements:[s.permissionStatements[0],{...s.permissionStatements[2]!,policyKind:"inline"}]}).success).toBe(false);
  expect(RolePermissionScopeInput.safeParse({...s,permissionStatements:Array.from({length:21},(_,i)=>({...s.permissionStatements[0]!,policyAlias:"p"+i,statementAlias:"s"+i}))}).success).toBe(false);
  expect(RolePermissionScopeInput.safeParse({...s,permissionStatements:Array.from({length:25},(_,i)=>({...s.permissionStatements[0]!,statementAlias:"s"+i}))}).success).toBe(false);
  expect(RolePermissionScopeInput.safeParse({...s,trustStatements:Array.from({length:13},(_,i)=>({...s.trustStatements[0]!,statementAlias:"s"+i}))}).success).toBe(false);
 });
 it("requires exact canonical evidence and rejects corrupted accounting",()=>{
  const f=assess().findings;
  expect(RolePermissionScopeFindings.safeParse({...f,permissionStatements:[...f.permissionStatements].reverse()}).success).toBe(false);
  expect(RolePermissionScopeFindings.safeParse({...f,counts:{...f.counts,broadAllowStatementCount:0}}).success).toBe(false);
  expect(RolePermissionScopeFindings.safeParse({...f,permissionStatements:f.permissionStatements.map((s,i)=>i===0?{...s,classification:"unverified"}:s)}).success).toBe(false);
  expect(RolePermissionScopeFindings.safeParse({...f,broadAllowSharePercent:0}).success).toBe(false);
  expect(RolePermissionScopeFindings.safeParse({...f,scoreStatus:"no_allow_observations"}).success).toBe(false);
 });
 it("uses explicit ASCII ordering for aliases independently of locale",()=>{
  const s=base();s.permissionStatements=[{...s.permissionStatements[0]!,policyAlias:"a"},{...s.permissionStatements[0]!,policyAlias:"A"}];s.trustStatements=[];
  expect(assess(s).findings.permissionStatements.map(x=>x.policyAlias)).toEqual(["A","a"]);
 });
 it("measures dense broad and complete unscored evidence at the declared boundary",()=>{
  const alias=(prefix:string,i:number)=>(prefix+String(i).padStart(2,"0")).padEnd(48,"x");
  const s={...base(),roleAlias:"r".repeat(48),permissionStatements:Array.from({length:24},(_,i)=>({policyAlias:alias("p",i%20),statementAlias:alias("s",i),policyKind:"managed",effect:"allow",actionScope:"service_wildcard",resourceScope:"specific",conditionState:"present"})),trustStatements:Array.from({length:12},(_,i)=>({statementAlias:alias("t",i),effect:"allow",principalClass:"wildcard",conditionState:"present",actionClass:"assume_role"}))};
  const e=assess(s);
  expect(e.findings.permissionStatements).toHaveLength(24);
  expect(e.findings.trustStatements).toHaveLength(12);
  expect(e.impact.affected_resources).toHaveLength(36);
  const u=assessRolePermissionScope({...s,permissionStatements:s.permissionStatements.map(x=>({...x,conditionState:"unknown"}))},now);
  if(u.kind!=="not_scored")throw Error("expected unscored");
  expect(u.findings.permissionStatements).toHaveLength(24);
  expect(u.findings.trustStatements).toHaveLength(12);
  const unscored={protocol:"hugr/unscored/1",tool:TOOL,error:"insufficient_evidence",findings:u.findings};
  const denseBytes=Buffer.byteLength(JSON.stringify(e)),unscoredBytes=Buffer.byteLength(JSON.stringify(unscored));
  expect(denseBytes).toBeLessThanOrEqual(20000);expect(unscoredBytes).toBeLessThanOrEqual(20000);
  console.info("HUGR_IAM_ROLE_SCOPE_DENSE "+JSON.stringify({permissions:24,trust:12,aliasLength:48,inputBytes:Buffer.byteLength(JSON.stringify(s)),denseBytes,unscoredBytes,providerCallBasis:"source_review_only"}));
 });

 it("keeps permission and trust evidence references disjoint when policyAlias is trust",()=>{
  const s=base();
  s.permissionStatements=[{...s.permissionStatements[0]!,policyAlias:"trust",statementAlias:"x"}];
  s.trustStatements=[{...s.trustStatements[0]!,statementAlias:"x"}];
  const e=assess(s);
  expect(e.impact.affected_resources).toEqual(["policy/trust/x","trust/x"]);
  expect(e.impact.affected_count).toBe(2);
  expect(new Set(e.impact.affected_resources).size).toBe(2);
 });

});
