import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessStorageHeadroomSnapshot,StorageHeadroomSnapshotInput,StorageHeadroomSnapshotFindings,STORAGE_HEADROOM_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
const row=(alias:string,capacityMiB:number|null,freeMiB:number|null)=>({alias,capacityMiB,freeMiB});
const base=()=>({scopeAlias:"sample",capturedAt:500,basis:"matching_usable_capacity_and_free_mib",selectionState:"complete",reviewBelowOrAtPercent:20,observations:[row("b",100,50),row("a",100,20)]});
const assess=(raw:unknown=base())=>{
  const r=assessStorageHeadroomSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(STORAGE_HEADROOM_SNAPSHOT_TOOL,r.envelope,StorageHeadroomSnapshotFindings).ok).toBe(true);return r.envelope;
};
describe("offline normalized storage headroom",()=>{
  it("compares matching capacity and free space and derives used space",()=>{
    const e=assess();
    expect(e.findings.observations.map(r=>[r.alias,r.usedMiB,r.freePercent,r.check])).toEqual([["a",80,20,"at_or_below_review_threshold"],["b",50,50,"above_review_threshold"]]);
    expect(e.decision).toMatchObject({score:50,confidence:1,verdict:"observed_low_headroom"});
  });
  it("uses exact threshold classification before rounding",()=>{
    const e=assess({...base(),observations:[row("a",1_000_000,200_000),row("b",1_000_000,200_001)]});
    expect(e.findings.observations.map(r=>r.freePercent)).toEqual([20,20]);
    expect(e.findings.observations.map(r=>r.check)).toEqual(["at_or_below_review_threshold","above_review_threshold"]);
  });
  it("distinguishes observed zero free space from unknown measurements",()=>{
    const e=assess({...base(),observations:[row("a",100,0),row("b",100,null)]});
    expect(e.findings.observations.map(r=>r.freePercent)).toEqual([0,null]);
    expect(e.decision).toMatchObject({score:100,confidence:0.5,verdict:"partial_storage_observations"});
  });
  it("retains zero capacity and contradictory amounts without scoring them",()=>{
    const s=base();s.observations.push(row("c",0,0),row("d",10,11),row("e",0,1));
    const e=assess(s);
    expect(e.findings.counts).toMatchObject({selected:5,comparable:2,zeroCapacity:1,inconsistent:2});
    expect(e.findings.observations.slice(2).every(r=>r.freePercent===null&&r.usedMiB===null)).toBe(true);
    expect(e.impact.affected_resources).toEqual(["a","d","e"]);
  });
  it("does not score samples containing no matching positive-capacity pairs",()=>{
    for(const observations of [[row("a",0,0)],[row("a",100,101)],[row("a",null,10)]]){
      expect(assessStorageHeadroomSnapshot({...base(),observations},now)).toMatchObject({kind:"not_scored",findings:{reviewSharePercent:null}});
    }
  });
  it("does not aggregate overlapping storage observations or forecast growth",()=>{
    const e=assess({...base(),selectionState:"partial"});
    expect(e.decision).toMatchObject({confidence:1,verdict:"partial_storage_observations"});
    expect(e.findings).not.toHaveProperty("totalCapacity");
    expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("handles a full free capacity observation without a false low-headroom claim",()=>{
    const e=assess({...base(),observations:[row("a",100,100)]});
    expect(e.findings.observations[0]).toMatchObject({usedMiB:0,freePercent:100});
    expect(e.decision.score).toBe(0);
  });
  it("rejects invalid units, duplicate aliases and raw provider fields",()=>{
    const s=base();
    for(const observations of [[row("a",-1,0)],[row("a",10.5,0)],[row("a",1_000_000_001,0)],[s.observations[0],s.observations[0]],[{...s.observations[0],endpoint:"unsupported"}]])expect(StorageHeadroomSnapshotInput.safeParse({...s,observations}).success).toBe(false);
  });
  it("requires a valid basis, threshold and bounded selection",()=>{
    const s=base();
    for(const q of [{...s,basis:"allocated_storage_only"},{...s,reviewBelowOrAtPercent:0},{...s,reviewBelowOrAtPercent:101},{...s,observations:[]},{...s,observations:Array.from({length:33},(_,i)=>row("a"+i,1,0))}])expect(StorageHeadroomSnapshotInput.safeParse(q).success).toBe(false);
  });
  it("retains all 32 maximum-length aliases and integer amounts",()=>{
    const observations=Array.from({length:32},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),1_000_000_000,1));
    const s={...base(),scopeAlias:"s".repeat(48),observations};
    const e=assess(s);expect(e).toEqual(assess({...s,observations:[...observations].reverse()}));
    expect(e.impact.affected_resources).toHaveLength(32);
    const checked=prepareQualifiedEnvelope(STORAGE_HEADROOM_SNAPSHOT_TOOL,e,StorageHeadroomSnapshotFindings);if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_RDS_STORAGE_HEADROOM_SNAPSHOT "+JSON.stringify({rows:32,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
