import { describe,it,expect } from "vitest";
import { assessRecoverySnapshot,RecoverySnapshotInput,RecoverySnapshotFindings,RECOVERY_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type Status="operational"|"impacted"|"unknown";
const row=(alias:string,before:Status,after:Status,kind:"business"|"technical"="business")=>({alias,before,after,kind});
const base=()=>({cohortAlias:"sample",beforeAt:100,afterAt:200,services:[
  row("a","impacted","operational"),row("b","impacted","impacted","technical"),row("c","operational","operational"),
]});
const assess=(raw:unknown=base())=>{
  const r=assessRecoverySnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored result");
  expect(prepareQualifiedEnvelope(RECOVERY_SNAPSHOT_TOOL,r.envelope,RecoverySnapshotFindings).ok).toBe(true);return r.envelope;
};
describe("offline service recovery",()=>{
  it("only counts previously impacted services in recovery denominator",()=>{
    const e=assess();expect(e.findings.counts).toMatchObject({selected:3,knownPairs:3,priorImpacted:2,comparablePriorImpacted:2,recovered:1,stillImpacted:1,currentImpacted:1});
    expect(e.decision).toMatchObject({score:50,confidence:1,verdict:"impact_remains_observed"});
    expect(e.findings.services.map(r=>r.transition)).toEqual(["recovered","still_impacted","remained_operational"]);
  });
  it("keeps newly impacted separate from failed recovery",()=>{
    const s=base();s.services.push(row("d","operational","impacted"));
    const e=assess(s);expect(e.findings.counts).toMatchObject({newlyImpacted:1,currentImpacted:2,stillImpacted:1});
    expect(e.impact.affected_resources).toEqual(["b","d"]);
  });
  it("does not count unknown after state as unrecovered or recovered",()=>{
    const s=base();s.services.push(row("d","impacted","unknown"));
    const e=assess(s);expect(e.findings.counts).toMatchObject({priorImpacted:3,comparablePriorImpacted:2,priorImpactedAfterUnknown:1,currentUnknown:1});
    expect(e.decision).toMatchObject({score:50,confidence:0.75,verdict:"partial_recovery_observations"});
  });
  it("preserves observed current impact even with an unknown prior state",()=>{
    const s=base();s.services.push(row("d","unknown","impacted"));
    const e=assess(s);expect(e.findings.counts).toMatchObject({priorUnknown:1,newlyImpacted:0,currentImpacted:2});
    expect(e.findings.services[3]?.transition).toBe("unknown");
    expect(e.impact.affected_resources).toEqual(["b","d"]);
  });
  it("does not manufacture recovery when no comparable previously impacted services exist",()=>{
    const s=base();
    for(const services of [[row("a","operational","operational")],[row("a","impacted","unknown")],[row("a","unknown","operational")]])
      expect(assessRecoverySnapshot({...s,services},now)).toMatchObject({kind:"not_scored",findings:{recoveredSharePercent:null}});
  });
  it("distinguishes measured zero recovery from insufficient observations",()=>{
    const e=assess({...base(),services:[row("a","impacted","impacted")]});
    expect(e.decision).toMatchObject({score:0,confidence:1,verdict:"impact_remains_observed"});
  });
  it("never infers fleet recovery or approves an all-clear",()=>{
    const e=assess({...base(),services:[row("a","impacted","operational")]});
    expect(e.decision).toMatchObject({score:100,verdict:"observed_recovery_in_selected_cohort"});
    expect(e.decision.score_semantics).toContain("not fleet recovery");
    expect(e.next_actions).toEqual([]);expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("rejects duplicate aliases, equal or reversed timestamps, and extra fields",()=>{
    const s=base();
    for(const q of [{...s,services:[s.services[0],s.services[0]]},{...s,afterAt:s.beforeAt},{...s,afterAt:99},{...s,services:[{...s.services[0],endpoint:"unsupported"}]}])
      expect(RecoverySnapshotInput.safeParse(q).success).toBe(false);
  });
  it("is deterministic and retains observation times",()=>{
    const s=base();expect(assess(s)).toEqual(assess({...s,services:[...s.services].reverse()}));
    expect(assess(s).scope).toMatchObject({before_at:100,after_at:200});
  });
  it("retains all 40 observations at the supported bound",()=>{
    const s={...base(),services:Array.from({length:40},(_,i)=>row("s"+String(i).padStart(2,"0")+"x".repeat(45),"impacted","impacted"))};
    const e=assess(s);expect(e.findings.counts.stillImpacted).toBe(40);expect(e.findings.services).toHaveLength(40);
    const checked=prepareQualifiedEnvelope(RECOVERY_SNAPSHOT_TOOL,e,RecoverySnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_PD_RECOVERY_SNAPSHOT "+JSON.stringify({services:40,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
