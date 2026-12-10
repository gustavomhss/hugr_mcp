import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessDeploymentOutcomeSnapshot,DeploymentOutcomeSnapshotInput,DeploymentOutcomeSnapshotFindings,DEPLOYMENT_OUTCOME_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
const row=(alias:string,target:"production"|"preview"|"unknown",outcome:"succeeded"|"failed"|"cancelled"|"pending"|"unknown")=>({alias,target,outcome});
const base=()=>({scopeAlias:"sample",windowStart:100,windowEnd:200,basis:"distinct_selected_deployment_attempts",selectionState:"complete",attempts:[row("b","production","succeeded"),row("a","production","failed"),row("c","preview","succeeded")]});
const assess=(raw:unknown=base())=>{
  const r=assessDeploymentOutcomeSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(DEPLOYMENT_OUTCOME_SNAPSHOT_TOOL,r.envelope,DeploymentOutcomeSnapshotFindings).ok).toBe(true);return r.envelope;
};
describe("offline selected deployment outcomes",()=>{
  it("computes distinct terminal outcome fractions and target groups",()=>{
    const e=assess();
    expect(e.findings.counts).toMatchObject({selected:3,comparable:3,succeeded:2,failed:1});
    expect(e.decision).toMatchObject({score:33.33,confidence:1,verdict:"observed_failed_attempts"});
    expect(e.findings.groups.map(g=>[g.target,g.observedFailurePercent])).toEqual([["production",50],["preview",0],["unknown",null]]);
  });
  it("does not count cancelled, pending or unknown as terminal success or failure",()=>{
    const s=base();s.attempts.push(row("d","preview","cancelled"),row("e","preview","pending"),row("f","production","unknown"));
    const e=assess(s);expect(e.findings.counts).toMatchObject({selected:6,comparable:3,cancelled:1,pending:1,unknown:1});
    expect(e.decision).toMatchObject({score:33.33,confidence:0.5,verdict:"partial_deployment_outcomes"});
  });
  it("keeps unknown targets separate rather than attributing them to preview or production",()=>{
    const s=base();s.attempts.push(row("d","unknown","failed"));
    const e=assess(s);
    expect(e.findings.groups.map(g=>[g.target,g.observedFailurePercent])).toEqual([["production",50],["preview",0],["unknown",100]]);
    expect(e.decision).toMatchObject({score:50,confidence:1,verdict:"partial_deployment_outcomes"});
  });
  it("preserves measured zero failures and absent group rates distinctly",()=>{
    const e=assess({...base(),attempts:[row("a","preview","succeeded")]});
    expect(e.decision.score).toBe(0);expect(e.findings.groups.map(g=>g.observedFailurePercent)).toEqual([null,0,null]);
  });
  it("retains partial selection and refuses fleet availability inference",()=>{
    const e=assess({...base(),selectionState:"partial"});
    expect(e.decision.verdict).toBe("partial_deployment_outcomes");expect(e.impact.summary).toContain("runtime health");
    expect(e.next_actions.every(a=>!a.mutating&&a.command===""&&a.api_call==="")).toBe(true);
  });
  it("does not score when no terminal comparison exists",()=>{
    expect(assessDeploymentOutcomeSnapshot({...base(),attempts:[row("a","production","cancelled"),row("b","preview","pending"),row("c","unknown","unknown")]},now)).toMatchObject({kind:"not_scored",findings:{observedFailurePercent:null}});
  });
  it("rejects duplicate aliases and invalid window",()=>{
    const s=base();
    for(const q of [{...s,windowEnd:100},{...s,attempts:[s.attempts[0],s.attempts[0]]}])expect(DeploymentOutcomeSnapshotInput.safeParse(q).success).toBe(false);
  });
  it("rejects unsupported provider payloads, states and basis",()=>{
    const s=base();
    for(const q of [{...s,basis:"production_traffic"},{...s,attempts:[{...s.attempts[0],target:"staging"}]},{...s,attempts:[{...s.attempts[0],outcome:"healthy"}]},{...s,attempts:[{...s.attempts[0],deploymentUrl:"unsupported"}]}])expect(DeploymentOutcomeSnapshotInput.safeParse(q).success).toBe(false);
  });
  it("rejects empty or oversized selections",()=>{
    const s=base();
    expect(DeploymentOutcomeSnapshotInput.safeParse({...s,attempts:[]}).success).toBe(false);
    expect(DeploymentOutcomeSnapshotInput.safeParse({...s,attempts:Array.from({length:41},(_,i)=>row("a"+i,"preview","failed"))}).success).toBe(false);
  });
  it("retains all 40 bounded aliases and deterministic group evidence",()=>{
    const attempts=Array.from({length:40},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),i%2?"production":"preview","failed"));
    const s={...base(),scopeAlias:"s".repeat(48),attempts};
    const e=assess(s);expect(e).toEqual(assess({...s,attempts:[...attempts].reverse()}));
    expect(e.impact.affected_resources).toHaveLength(40);expect(e.decision.score).toBe(100);
    const checked=prepareQualifiedEnvelope(DEPLOYMENT_OUTCOME_SNAPSHOT_TOOL,e,DeploymentOutcomeSnapshotFindings);if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_VERCEL_DEPLOYMENT_OUTCOME_SNAPSHOT "+JSON.stringify({rows:40,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
