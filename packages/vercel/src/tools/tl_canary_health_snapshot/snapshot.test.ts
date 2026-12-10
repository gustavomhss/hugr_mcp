import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessCanaryCheckSnapshot,CanaryCheckSnapshotInput,CanaryCheckSnapshotFindings,CANARY_CHECK_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
type State="passed"|"failed"|"pending"|"skipped"|"unknown";
const row=(alias:string,state:State)=>({alias,state});
const base=()=>({rolloutAlias:"sample",capturedAt:500,stageState:"active",deploymentState:"ready",selectionState:"complete",checks:[
  row("b","pending"),row("a","passed"),row("c","skipped"),
]});
const assess=(raw:unknown=base())=>{
  const r=assessCanaryCheckSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(CANARY_CHECK_SNAPSHOT_TOOL,r.envelope,CanaryCheckSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline selected canary check evidence",()=>{
  it("does not count pending or skipped checks as observed passes",()=>{
    const e=assess();
    expect(e.findings.counts).toEqual({selected:3,known:3,passed:1,failed:0,pending:1,skipped:1,unknown:0});
    expect(e.decision).toMatchObject({score:33.33,confidence:1,verdict:"checks_not_all_observed_passed"});
  });
  it("retains unknown and failed checks separately",()=>{
    const s=base();s.checks.push(row("d","unknown"),row("e","failed"));
    const e=assess(s);expect(e.findings.counts).toMatchObject({selected:5,known:4,failed:1,unknown:1});
    expect(e.decision).toMatchObject({score:20,confidence:0.8,verdict:"observed_check_or_deployment_review"});
    expect(e.impact.affected_resources).toEqual(["e"]);
  });
  it("reports observed passed checks without rollout approval even if every selected check passed",()=>{
    const e=assess({...base(),checks:[row("a","passed"),row("b","passed")]});
    expect(e.decision).toMatchObject({score:100,verdict:"all_selected_checks_observed_passed"});
    expect(e.decision.score_semantics).toContain("not failure rate");
    expect(e.impact.summary).toContain("no deployment or traffic-routing readiness");
    expect(e.next_actions).toHaveLength(0);
  });
  it("preserves lifecycle review even if the selected checks passed",()=>{
    for(const deploymentState of ["error","cancelled"]){
      const e=assess({...base(),deploymentState,checks:[row("a","passed")]});
      expect(e.decision).toMatchObject({score:100,verdict:"observed_check_or_deployment_review"});
      expect(e.findings.deploymentState).toBe(deploymentState);
    }
  });
  it("keeps partial manifest and unknown lifecycle evidence visible",()=>{
    for(const patch of [{selectionState:"partial"},{deploymentState:"unknown"},{stageState:"unknown"}]){
      const e=assess({...base(),checks:[row("a","passed")],...patch});
      expect(e.decision).toMatchObject({score:100,confidence:1,verdict:"partial_check_evidence"});
      expect(e.degraded).toHaveLength(1);
    }
  });
  it("distinguishes observed zero passes from wholly unknown evidence",()=>{
    const e=assess({...base(),checks:[row("a","pending"),row("b","skipped")]});
    expect(e.decision).toMatchObject({score:0,confidence:1,verdict:"checks_not_all_observed_passed"});
    expect(assessCanaryCheckSnapshot({...base(),checks:[row("a","unknown")]},now)).toMatchObject({kind:"not_scored",findings:{counts:{known:0,unknown:1}}});
  });
  it("retains inactive/building lifecycle observations without certifying readiness",()=>{
    const e=assess({...base(),checks:[row("a","passed")],deploymentState:"building",stageState:"inactive"});
    expect(e.findings).toMatchObject({deploymentState:"building",stageState:"inactive"});
    expect(e.next_actions.every(a=>a.command===""&&a.api_call===""&&!a.mutating)).toBe(true);
  });
  it("rejects duplicate check aliases, unsupported state and extra fields",()=>{
    const s=base();
    for(const q of [{...s,checks:[s.checks[0],s.checks[0]]},{...s,checks:[{alias:"a",state:"approved"}]},{...s,checks:[{...s.checks[0],checkUrl:"unsupported"}]},{...s,deploymentState:"healthy"},{...s,stageState:"approved"}]){
      expect(CanaryCheckSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects empty or oversized selected manifests",()=>{
    const s=base();
    expect(CanaryCheckSnapshotInput.safeParse({...s,checks:[]}).success).toBe(false);
    expect(CanaryCheckSnapshotInput.safeParse({...s,checks:Array.from({length:41},(_,i)=>row("a"+i,"passed"))}).success).toBe(false);
  });
  it("retains all 40 maximum-length check aliases and deterministic evidence",()=>{
    const checks=Array.from({length:40},(_,i)=>row("r"+String(i).padStart(2,"0")+"x".repeat(45),"failed"));
    const s={...base(),rolloutAlias:"r".repeat(48),checks};
    const e=assess(s);expect(e).toEqual(assess({...s,checks:[...checks].reverse()}));
    expect(e.impact.affected_resources).toHaveLength(40);
    const checked=prepareQualifiedEnvelope(CANARY_CHECK_SNAPSHOT_TOOL,e,CanaryCheckSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_VERCEL_CANARY_CHECK_SNAPSHOT "+JSON.stringify({rows:40,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
