import { describe,it,expect } from "vitest";
import { assessRdsReviewSnapshot,RdsSnapshotInput,RdsSnapshotFindings,RDS_SNAPSHOT_TOOL } from "./snapshot.js";
import { assessCostSnapshot } from "./assessment.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const instance=(id:string,instanceClass:string|null="db.m5.large",storageType:string|null="gp3",allocatedGiB:number|null=50)=>({id,instanceClass,storageType,allocatedGiB});
const reservation=(id:string,instanceClass:string|null="db.m5.large",count:number|null=1,active=true)=>({id,instanceClass,count,active});
const base=()=>({scopeAlias:"sample",capturedAt:500,selectedInstanceIds:["b","a"],
  instances:{state:"complete",records:[instance("b"),instance("a","db.r4.large","gp2")]},
  reservations:{state:"complete",records:[reservation("r1")]},
});
const assess=(raw:unknown=base())=>{
  const r=assessRdsReviewSnapshot(raw,now);
  if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(RDS_SNAPSHOT_TOOL,r.envelope,RdsSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline selected RDS cost review",()=>{
  it("reuses the established analytical rules and preserves evidence references",()=>{
    const s=base(),e=assess(s),a=assessCostSnapshot({instances:s.instances,reservations:s.reservations});
    const restored=e.findings.assessment.findings.flatMap(g=>g.rules.map(rule=>({id:e.findings.instances.records[g.recordIndex]!.id,rule})));
    expect(restored).toEqual(a.findings.map(({id,rule})=>({id,rule})));
    expect({...e.findings.assessment,findings:restored}).toEqual({...a,findings:a.findings.map(({id,rule})=>({id,rule}))});
    expect(e.decision).toMatchObject({score:50,confidence:1,verdict:"review_flags_observed"});
    expect(e.impact.affected_resources).toEqual(["a"]);
    expect(e.impact.estimated_cost_usd).toBeNull();
    for(const flag of e.findings.assessment.findings)expect(e.findings.instances.records[flag.recordIndex]).toBeDefined();
  });
  it("retains missing selected aliases and uses the selected denominator for coverage",()=>{
    const s=base(),e=assess({...s,selectedInstanceIds:["a","b","c"],instances:{state:"partial",records:[instance("a","db.r4.large","gp2"),instance("b")]}});
    expect(e.findings.missingInstanceIds).toEqual(["c"]);
    expect(e.decision).toMatchObject({score:50,verdict:"partial_configuration_observations"});
    expect(e.decision.confidence).toBeCloseTo(2/3);
  });
  it("keeps a partial review flag without scoring incomplete instance metadata",()=>{
    const s=base(),e=assess({...s,instances:{state:"complete",records:[instance("a",null,"gp2",null),instance("b")]}});
    expect(e.findings.counts).toMatchObject({selected:2,assessable:1,flaggedAssessable:0,flaggedObserved:1});
    expect(e.decision).toMatchObject({score:0,confidence:0.5,verdict:"partial_configuration_observations"});
  });
  it("distinguishes absent optional reservation context from observed zero",()=>{
    const s=base(),missing=assess({...s,reservations:null}),empty=assess({...s,reservations:{state:"complete",records:[]}});
    expect(missing.findings.reservations).toBeNull();
    expect(missing.findings.assessment.classCounts.every(r=>r.observedActiveReservedUnits===null)).toBe(true);
    expect(empty.findings.assessment.classCounts.every(r=>r.observedActiveReservedUnits===0)).toBe(true);
    expect(missing.join.sources[1]?.status).toBe("skipped");
    expect(empty.join.sources[1]?.status).toBe("ok");
  });
  it("does not infer reservation coverage or reduce review score for incomplete ancillary metadata",()=>{
    const s=base(),e=assess({...s,reservations:{state:"complete",records:[reservation("r1",null,null)]}});
    expect(e.findings.assessment.classCounts.every(r=>r.observedActiveReservedUnits===null)).toBe(true);
    expect(e.decision).toMatchObject({score:50,confidence:1});
    expect(e.degraded).toContainEqual(expect.objectContaining({source:"supplied_reservations",confidence_penalty:0}));
    expect(e.findings.assessment.estimatedSavingsUsd).toBeNull();
  });
  it("does not score missing or wholly unassessable configurations",()=>{
    const s=base();
    for(const instances of [{state:"unavailable",records:[]},{state:"partial",records:[instance("a",null,"gp2",null)]}]){
      expect(assessRdsReviewSnapshot({...s,instances},now)).toMatchObject({kind:"not_scored",findings:{assessment:{reviewSharePercent:null}}});
    }
  });
  it("rejects duplicates, unselected observations and false complete claims",()=>{
    const s=base();
    for(const q of [{...s,selectedInstanceIds:["a","a"]},{...s,instances:{...s.instances,records:[instance("a"),instance("a")]}},{...s,instances:{...s.instances,records:[instance("a"),instance("c")]}},{...s,instances:{...s.instances,records:[instance("a")]}},{...s,instances:{...s.instances,state:"unavailable"}},{...s,reservations:{...s.reservations,records:[reservation("r1"),reservation("r1")]}}]){
      expect(RdsSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects unsupported fields, long aliases, invalid counts and excessive scope",()=>{
    const s=base();
    for(const q of [{...s,region:"not-supported"},{...s,instances:{...s.instances,records:[{...instance("a"),endpoint:"not-supported"},instance("b")]}},{...s,instances:{...s.instances,records:[instance("a","db.m5.large","gp3",-1),instance("b")]}},{...s,selectedInstanceIds:["a".repeat(49)]},{...s,selectedInstanceIds:Array.from({length:25},(_,i)=>"i"+i)},{...s,reservations:{...s.reservations,records:[reservation("r1","db.m5.large",-1)]}}]){
      expect(RdsSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("normalizes ordering for all supplied sources",()=>{
    const s=base();s.reservations.records.push(reservation("r2","db.r4.large",2));
    expect(assess(s)).toEqual(assess({...s,selectedInstanceIds:[...s.selectedInstanceIds].reverse(),instances:{...s.instances,records:[...s.instances.records].reverse()},reservations:{...s.reservations,records:[...s.reservations.records].reverse()}}));
  });
  it("retains 24 selected instances, 24 reservation observations and all applicable flag references",()=>{
    const s=base(),alias=(p:string,i:number)=>p+String(i).padStart(2,"0")+"x".repeat(45);
    const records=Array.from({length:24},(_,i)=>instance(alias("i",i),"db.r4.large","gp2",1_000_000));
    const q={...s,selectedInstanceIds:records.map(r=>r.id),instances:{state:"complete",records},reservations:{state:"complete",records:Array.from({length:24},(_,i)=>reservation(alias("r",i),"db.r4.large",1_000_000))}};
    const e=assess(q);
    expect(e.findings.assessment.findings).toHaveLength(24);
    expect(e.findings.assessment.findings.flatMap(g=>g.rules)).toHaveLength(48);
    expect(e.findings.reservations?.records).toHaveLength(24);
    expect(e.findings.assessment.classCounts).toEqual([{instanceClass:"db.r4.large",observedInstances:24,observedActiveReservedUnits:24_000_000}]);
    const checked=prepareQualifiedEnvelope(RDS_SNAPSHOT_TOOL,e,RdsSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_RDS_OFFLINE_SNAPSHOT "+JSON.stringify({instances:24,reservations:24,inputBytes:Buffer.byteLength(JSON.stringify(q)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });

  it("keeps maximum-length distinct classes and complete or partial source states inside the output budget",()=>{
    const alias=(p:string,i:number)=>p+String(i).padStart(2,"0")+"x".repeat(45);
    const className=(i:number)=>"db.r4."+String(i).padStart(2,"0")+"x".repeat(52);
    const records=Array.from({length:24},(_,i)=>instance(alias("i",i),className(i),"gp2",1_000_000));
    const reserve=Array.from({length:24},(_,i)=>reservation(alias("r",i),className(i),1_000_000));
    for(const state of ["complete","partial"] as const){
      const q={scopeAlias:"s".repeat(48),capturedAt:4_102_444_800,selectedInstanceIds:records.map(r=>r.id),instances:{state,records},reservations:{state,records:reserve}};
      const e=assess(q);
      expect(e.findings.assessment.classCounts).toHaveLength(24);
      expect(e.findings.assessment.findings.flatMap(g=>g.rules)).toHaveLength(48);
      expect(e.findings.instances.records).toEqual(records);
      expect(e.findings.reservations?.records).toEqual(reserve);
      const checked=prepareQualifiedEnvelope(RDS_SNAPSHOT_TOOL,e,RdsSnapshotFindings);
      if(!checked.ok)throw Error(checked.reason);
      console.info("HUGR_RDS_OFFLINE_BOUND "+JSON.stringify({state,instances:24,reservations:24,classes:24,inputBytes:Buffer.byteLength(JSON.stringify(q)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
    }
  });
});
