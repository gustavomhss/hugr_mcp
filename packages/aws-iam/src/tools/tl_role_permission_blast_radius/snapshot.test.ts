import {describe,it,expect} from "vitest";
import {assessRolePermissionScope,RolePermissionScopeInput,RolePermissionScopeFindings,TOOL} from "./snapshot.js";
import {prepareQualifiedEnvelope} from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const base=()=>({roleAlias:"role",capturedAt:500,policySetState:"complete",trustPolicyState:"complete",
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
  expect(e.impact.affected_resources).toEqual(["managed/admin","inline/service","wild"]);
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
 it("is deterministic and bounded at 64 permission and 32 trust statements",()=>{
  const permissionStatements=Array.from({length:64},(_,i)=>({policyAlias:"p"+String(i%20).padStart(2,"0"),statementAlias:"s"+String(i).padStart(2,"0")+"x".repeat(40),policyKind:i%2?"inline" as const:"managed" as const,effect:"allow" as const,actionScope:"specific" as const,resourceScope:"specific" as const,conditionState:"none" as const}));
  const trustStatements=Array.from({length:32},(_,i)=>({statementAlias:"t"+String(i).padStart(2,"0")+"x".repeat(40),effect:"allow" as const,principalClass:"service" as const,conditionState:"none" as const,actionClass:"assume_role" as const}));
  const s={roleAlias:"r".repeat(48),capturedAt:500,policySetState:"complete" as const,trustPolicyState:"complete" as const,permissionStatements,trustStatements};
  const a=assess(s),b=assess({...s,permissionStatements:[...permissionStatements].reverse(),trustStatements:[...trustStatements].reverse()});
  expect(a).toEqual(b);
  const checked=prepareQualifiedEnvelope(TOOL,a,RolePermissionScopeFindings);
  if(!checked.ok)throw Error(checked.reason);
  console.info("HUGR_IAM_ROLE_PERMISSION_SCOPE "+JSON.stringify({permissions:64,trust:32,envelopeBytes:checked.utf8Bytes,providerCalls:0}));
 });
});
