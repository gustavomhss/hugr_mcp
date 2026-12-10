import { describe,it,expect } from "vitest";
import { assessProvisionSnapshot,ProvisionSnapshotInput,ProvisionSnapshotFindings,PROVISION_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const row=(alias:string,requested:number|null,allocated:number|null)=>({alias,requested,allocated});
const base=()=>({functionAlias:"sample",capturedAt:500,functionState:"active",updateState:"successful",sampleState:"complete",
  allocations:[row("b",10,7),row("a",5,5),row("c",0,0)],
});
const assess=(raw:unknown=base())=>{
  const r=assessProvisionSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(PROVISION_SNAPSHOT_TOOL,r.envelope,ProvisionSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline provisioned allocation observations",()=>{
  it("compares matched positive requests, preserving zero requests separately",()=>{
    const e=assess();
    expect(e.findings.counts).toEqual({selected:3,knownPairs:3,unknownPairs:0,positiveRequests:2,fulfilled:1,belowRequested:1,aboveRequested:0,zeroRequests:1});
    expect(e.findings).toMatchObject({observedRequestedUnits:15,observedAllocatedUnits:12,fulfilledPercent:50});
    expect(e.findings.allocations.map(r=>[r.alias,r.check,r.difference])).toEqual([["a","fulfilled",0],["b","below_requested",-3],["c","zero_request",0]]);
    expect(e.decision).toMatchObject({score:50,confidence:1,verdict:"allocation_or_lifecycle_review"});
  });
  it("distinguishes missing request or allocation from known zero",()=>{
    const s=base();s.allocations.push(row("d",null,3),row("e",10,null));
    const e=assess(s);expect(e.findings.counts).toMatchObject({knownPairs:3,unknownPairs:2,positiveRequests:2});
    expect(e.findings.allocations.slice(3).map(r=>[r.check,r.difference])).toEqual([["unknown",null],["unknown",null]]);
    expect(e.decision).toMatchObject({score:50,confidence:0.6,verdict:"partial_allocation_observations"});
    expect(e.findings.observedAllocatedUnits).toBe(12);
  });
  it("does not treat excess allocation as an exact match",()=>{
    const s=base();s.allocations=[row("a",5,6),row("b",0,1),row("c",5,5)];
    const e=assess(s);expect(e.findings.counts).toMatchObject({positiveRequests:2,fulfilled:1,aboveRequested:2,zeroRequests:1});
    expect(e.decision.score).toBe(50);
    expect(e.impact.affected_resources).toEqual(["a","b"]);
  });
  it("preserves lifecycle observations without turning them into performance claims",()=>{
    const s={...base(),allocations:[row("a",5,5)],functionState:"pending",updateState:"in_progress"};
    const e=assess(s);expect(e.decision).toMatchObject({score:100,verdict:"allocation_or_lifecycle_review"});
    expect(e.findings).toMatchObject({functionState:"pending",updateState:"in_progress"});
    expect(e.decision.score_semantics).toContain("not health or latency");
  });
  it("discloses unknown lifecycle or partial selection with fully known allocation pairs",()=>{
    for(const patch of [{functionState:"unknown"},{updateState:"unknown"},{sampleState:"partial"}]){
      const e=assess({...base(),...patch});
      expect(e.decision).toMatchObject({confidence:1,verdict:"partial_allocation_observations"});
      expect(e.degraded).toHaveLength(1);
    }
  });
  it("does not score absent comparable positive requests",()=>{
    const s=base();
    for(const allocations of [[row("a",0,0)],[row("a",0,2)],[row("a",10,null)],[row("a",null,0)]]){
      expect(assessProvisionSnapshot({...s,allocations},now)).toMatchObject({kind:"not_scored",findings:{fulfilledPercent:null}});
    }
  });
  it("keeps measured zero fulfillment distinct from missing evidence",()=>{
    expect(assess({...base(),allocations:[row("a",10,0)]}).decision.score).toBe(0);
    const e=assess({...base(),allocations:[row("a",10,10)]});
    expect(e.decision).toMatchObject({score:100,verdict:"observed_allocations_match"});
    expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("rejects duplicate aliases, invalid units, and extra provider fields",()=>{
    const s=base();
    for(const q of [{...s,allocations:[s.allocations[0],s.allocations[0]]},{...s,allocations:[row("a",-1,0)]},{...s,allocations:[row("a",1,1.1)]},{...s,allocations:[{...s.allocations[0],qualifierArn:"unsupported"}]},{...s,functionState:"healthy"},{...s,token:"unsupported"}]){
      expect(ProvisionSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects empty or oversized selected samples",()=>{
    const s=base();expect(ProvisionSnapshotInput.safeParse({...s,allocations:[]}).success).toBe(false);
    expect(ProvisionSnapshotInput.safeParse({...s,allocations:Array.from({length:33},(_,i)=>row("a"+i,1,1))}).success).toBe(false);
  });
  it("preserves all 32 maximum-length aliases and signed allocation differences",()=>{
    const allocations=Array.from({length:32},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),1_000_000_000,0));
    const s={...base(),functionAlias:"f".repeat(48),allocations};
    const e=assess(s);expect(e).toEqual(assess({...s,allocations:[...allocations].reverse()}));
    expect(e.findings.observedRequestedUnits).toBe(32_000_000_000);
    expect(e.findings.allocations.every(r=>r.difference===-1_000_000_000)).toBe(true);
    const checked=prepareQualifiedEnvelope(PROVISION_SNAPSHOT_TOOL,e,ProvisionSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_LAMBDA_PROVISION_SNAPSHOT "+JSON.stringify({rows:32,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
