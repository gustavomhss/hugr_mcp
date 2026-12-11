import {describe,it,expect} from "vitest";
import {assessFunctionUrlPosture,FunctionUrlPostureInput,FunctionUrlPostureFindings,TOOL} from "./snapshot.js";
import {prepareQualifiedEnvelope} from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const allow={alias:"s1",principal:"wildcard",action:"invoke_function_url",conditionKind:"function_url_auth_type_none",effect:"allow"};
const invokeAllow={alias:"s2",principal:"wildcard",action:"invoke_function",conditionKind:"invoked_via_function_url",effect:"allow"};
const base=()=>({scopeAlias:"sample",capturedAt:500,selectionState:"complete",functions:[
  {functionAlias:"public",authType:"NONE",policyState:"complete",statements:[allow,invokeAllow]},
  {functionAlias:"iam",authType:"AWS_IAM",policyState:"complete",statements:[]},
  {functionAlias:"closed",authType:"NONE",policyState:"complete",statements:[]},
]});
const assess=(raw:unknown=base())=>{
  const r=assessFunctionUrlPosture(raw,now);
  if(r.kind!=="validated_candidate")throw Error("expected scored report");
  const checked=prepareQualifiedEnvelope(TOOL,r.envelope,FunctionUrlPostureFindings);
  expect(checked.ok).toBe(true);
  return r.envelope;
};
describe("offline Lambda Function URL posture",()=>{
  it("requires both NONE auth and an unrestricted wildcard Allow for public invocation",()=>{
    const e=assess();
    expect(e.findings.counts).toEqual({selected:3,publicInvokeSupported:1,publicAllowOverriddenByDeny:0,iamAuthenticated:1,policyUnverified:0,noPublicAllowObserved:1,indeterminate:0});
    expect(e.decision).toMatchObject({score:33.33,verdict:"public_function_url_invocation_supported"});
    expect(e.impact.affected_resources).toEqual(["public"]);
  });
  it("does not classify AuthType NONE alone as public invocation evidence",()=>{
    const s=base();s.functions[0]!.statements=[];
    const e=assess(s);
    expect(e.findings.counts.publicInvokeSupported).toBe(0);
    expect(e.findings.counts.noPublicAllowObserved).toBe(2);
  });
  it("requires both public invocation actions and does not infer access from InvokeFunctionUrl alone",()=>{
    const s=base();s.functions[0]!.statements=[allow];
    const e=assess(s);
    expect(e.findings.counts.publicInvokeSupported).toBe(0);
    expect(e.findings.counts.noPublicAllowObserved).toBe(2);
  });
  it("keeps unavailable or partial policy evidence unverified, not safe",()=>{
    const s=base();s.functions[0]!.policyState="unavailable";s.functions[0]!.statements=[];
    const e=assess(s);
    expect(e.findings.counts.policyUnverified).toBe(1);
    expect(e.decision).toMatchObject({score:0,verdict:"partial_function_url_posture"});
  });
  it("keeps public allow evidence unverified when policy selection or another statement is incomplete",()=>{
    const partial=base();partial.functions[0]!.policyState="partial";
    const a=assess(partial);
    expect(a.findings.counts.publicInvokeSupported).toBe(0);
    expect(a.findings.counts.policyUnverified).toBe(1);
    const unknown=base();unknown.functions[0]!.statements.push({...allow,alias:"unknown",effect:"unknown"});
    const b=assess(unknown);
    expect(b.findings.counts.publicInvokeSupported).toBe(0);
    expect(b.findings.counts.policyUnverified).toBe(1);
  });
  it("does not score when all observations are unverified or unknown",()=>{
    const s=base();s.functions=s.functions.map(f=>({...f,authType:"unknown" as const,policyState:"unavailable" as const,statements:[]}));
    expect(assessFunctionUrlPosture(s,now)).toMatchObject({kind:"not_scored",reason:"insufficient_evidence"});
  });
  it("does not call a public allow effective when an unrestricted wildcard deny is also supplied",()=>{
    const s=base();s.functions[0]!.statements=[allow,invokeAllow,{...invokeAllow,alias:"s3",effect:"deny"}];
    const e=assess(s);
    expect(e.findings.counts.publicInvokeSupported).toBe(0);
    expect(e.findings.counts.publicAllowOverriddenByDeny).toBe(1);
    expect(e.findings.counts.noPublicAllowObserved).toBe(1);
  });
  it("does not treat a conditioned allow as unrestricted public invocation",()=>{
    const s=base();s.functions[0]!.statements=[{...allow,conditionKind:"restricting"},invokeAllow];
    const e=assess(s);
    expect(e.findings.counts.publicInvokeSupported).toBe(0);
  });
  it("rejects duplicate aliases, invalid policy values and raw provider fields",()=>{
    const s=base();
    for(const v of [
      {...s,functions:[s.functions[0],s.functions[0]]},
      {...s,functions:[{...s.functions[0],authType:"PUBLIC"}]},
      {...s,functions:[{...s.functions[0],statements:[{...allow,rawPrincipal:"*"}]}]},
      {...s,unexpected:"field"},
    ]) expect(FunctionUrlPostureInput.safeParse(v).success).toBe(false);
  });
  it("is deterministic and bounded at 24 maximum-length function aliases",()=>{
    const functions=Array.from({length:24},(_,i)=>({functionAlias:"f"+String(i).padStart(2,"0")+"x".repeat(45),authType:"NONE" as const,policyState:"complete" as const,statements:[{...allow,alias:"s"+i},{...invokeAllow,alias:"i"+i}]}));
    const s={...base(),scopeAlias:"x".repeat(48),functions};
    const a=assess(s),b=assess({...s,functions:[...functions].reverse()});
    expect(a).toEqual(b);
    const checked=prepareQualifiedEnvelope(TOOL,a,FunctionUrlPostureFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_LAMBDA_FUNCTION_URL_POSTURE "+JSON.stringify({rows:24,envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
