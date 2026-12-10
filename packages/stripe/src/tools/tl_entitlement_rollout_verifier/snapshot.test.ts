import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessEntitlementCohortSnapshot,EntitlementCohortSnapshotInput,EntitlementCohortSnapshotFindings,ENTITLEMENT_COHORT_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
const row=(alias:string,expectedRecipients:number,present:number,confirmedAbsent:number,unknown:number)=>({alias,expectedRecipients,present,confirmedAbsent,unknown});
const base=()=>({scopeAlias:"sample",capturedAt:500,basis:"disjoint_unique_expected_recipients",selectionState:"complete",cohorts:[row("b",90,90,0,0),row("a",10,0,10,0)]});
const assess=(raw:unknown=base())=>{
  const r=assessEntitlementCohortSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(ENTITLEMENT_COHORT_SNAPSHOT_TOOL,r.envelope,EntitlementCohortSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline aggregate entitlement cohort evidence",()=>{
  it("weights by comparable recipient counts rather than averaging cohort percentages",()=>{
    const e=assess();
    expect(e.findings.cohorts.map(r=>[r.alias,r.observedAbsencePercent])).toEqual([["a",100],["b",0]]);
    expect(e.decision).toMatchObject({score:10,confidence:1,verdict:"observed_entitlement_absence"});
    expect(e.findings.counts).toMatchObject({expectedRecipients:100,comparable:100,present:90,confirmedAbsent:10,unknown:0});
  });
  it("retains unknown and partly observed cohorts without treating unknown as absent",()=>{
    const e=assess({...base(),cohorts:[row("a",10,4,1,5),row("b",5,0,0,5)]});
    expect(e.findings.cohorts.map(r=>[r.check,r.observedAbsencePercent])).toEqual([["partial_observations",20],["unknown_observations",null]]);
    expect(e.decision.score).toBe(20);
    expect(e.decision.confidence).toBeCloseTo(1/3);
    expect(e.decision.verdict).toBe("partial_entitlement_observations");
    expect(e.impact.affected_resources).toEqual(["a"]);
  });
  it("keeps a measured empty cohort distinct from an unknown cohort",()=>{
    const e=assess({...base(),cohorts:[row("a",0,0,0,0),row("b",10,10,0,0)]});
    expect(e.findings.cohorts[0]).toMatchObject({check:"empty_cohort",observedAbsencePercent:null});
    expect(e.findings.counts.emptyCohorts).toBe(1);
    expect(e.decision).toMatchObject({score:0,confidence:1,verdict:"observed_entitlement_presence"});
  });
  it("does not score empty or wholly unknown evidence",()=>{
    for(const cohorts of [[row("a",0,0,0,0)],[row("a",2,0,0,2)]]){
      expect(assessEntitlementCohortSnapshot({...base(),cohorts},now)).toMatchObject({kind:"not_scored",findings:{observedAbsencePercent:null}});
    }
  });
  it("does not extrapolate incomplete selections even with all selected recipients observed",()=>{
    const e=assess({...base(),selectionState:"partial"});
    expect(e.decision).toMatchObject({confidence:1,verdict:"partial_entitlement_observations"});
    expect(e.impact.estimated_cost_usd).toBeNull();
    expect(e.next_actions.every(a=>a.command===""&&a.api_call===""&&!a.mutating)).toBe(true);
  });
  it("rejects counts that fail to partition the expected recipients",()=>{
    for(const r of [row("a",5,1,1,1),row("a",1,1,1,0),row("a",0,0,1,0)])
      expect(EntitlementCohortSnapshotInput.safeParse({...base(),cohorts:[r]}).success).toBe(false);
  });
  it("rejects negative, fractional and excessive counts",()=>{
    for(const r of [row("a",-1,0,0,0),row("a",1.5,1.5,0,0),row("a",1_000_000_001,1_000_000_001,0,0)])
      expect(EntitlementCohortSnapshotInput.safeParse({...base(),cohorts:[r]}).success).toBe(false);
  });
  it("rejects overlapping alias declarations, raw fields and an unsupported counting basis",()=>{
    const s=base();
    for(const q of [{...s,basis:"subscriptions"},{...s,cohorts:[s.cohorts[0],s.cohorts[0]]},
      {...s,cohorts:[{...s.cohorts[0],customerId:"unsupported"}]},{...s,featureId:"unsupported"},{...s,cohorts:[]},
      {...s,cohorts:Array.from({length:25},(_,i)=>row("a"+i,1,1,0,0))}])
      expect(EntitlementCohortSnapshotInput.safeParse(q).success).toBe(false);
  });
  it("produces deterministic order independent of input order",()=>{
    const s=base();
    expect(assess(s)).toEqual(assess({...s,cohorts:[...s.cohorts].reverse()}));
  });
  it("retains the maximum bounded cohort evidence and exact integer totals",()=>{
    const cohorts=Array.from({length:24},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),1_000_000_000,999_999_998,1,1));
    const s={...base(),scopeAlias:"s".repeat(48),cohorts};
    const e=assess(s);expect(e.findings.counts).toMatchObject({expectedRecipients:24_000_000_000,confirmedAbsent:24,unknown:24,comparable:23_999_999_976});
    expect(e.findings.cohorts).toHaveLength(24);
    const checked=prepareQualifiedEnvelope(ENTITLEMENT_COHORT_SNAPSHOT_TOOL,e,EntitlementCohortSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_STRIPE_ENTITLEMENT_COHORT "+JSON.stringify({rows:24,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
