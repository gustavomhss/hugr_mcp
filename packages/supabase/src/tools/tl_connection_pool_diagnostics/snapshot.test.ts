import { describe,it,expect } from "vitest";
import { assessConnectionUtilizationSnapshot,ConnectionUtilizationSnapshotInput,ConnectionUtilizationSnapshotFindings,CONNECTION_UTILIZATION_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const row=(alias:string,observedConnections:number|null,capacity:number|null)=>({alias,observedConnections,capacity});
const base=()=>({scopeAlias:"sample",capturedAt:500,measurementBasis:"client_connections",selectionState:"complete",reviewAtPercent:80,
  observations:[row("b",50,100),row("a",80,100),row("c",110,100)]});
const assess=(raw:unknown=base())=>{
  const r=assessConnectionUtilizationSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(CONNECTION_UTILIZATION_SNAPSHOT_TOOL,r.envelope,ConnectionUtilizationSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline normalized connection utilization",()=>{
  it("distinguishes threshold review, below threshold, and above capacity",()=>{
    const e=assess();expect(e.findings.observations.map(r=>[r.alias,r.check,r.utilizationPercent])).toEqual([
      ["a","at_or_above_review_threshold",80],["b","below_review_threshold",50],["c","above_capacity",110],
    ]);
    expect(e.findings.counts).toMatchObject({selected:3,comparable:3,aboveCapacity:1,atOrAboveReviewThreshold:2,belowThreshold:1});
    expect(e.decision).toMatchObject({score:66.67,confidence:1,verdict:"observed_capacity_review"});
  });
  it("does not turn missing measurements or capacity into zero utilization",()=>{
    const e=assess({...base(),observations:[row("a",0,100),row("b",null,100),row("c",5,null)]});
    expect(e.findings.observations.map(r=>r.utilizationPercent)).toEqual([0,null,null]);
    expect(e.findings.counts).toMatchObject({selected:3,comparable:1,unknown:2});
    expect(e.decision).toMatchObject({score:0,verdict:"partial_utilization_observations"});
    expect(e.decision.confidence).toBeCloseTo(1/3);
  });
  it("preserves both zero-capacity states without dividing by zero",()=>{
    const e=assess({...base(),observations:[row("a",0,0),row("b",3,0),row("c",10,100)]});
    expect(e.findings.observations.map(r=>[r.check,r.utilizationPercent])).toEqual([["zero_capacity",null],["zero_capacity_with_observed_connections",null],["below_review_threshold",10]]);
    expect(e.findings.counts).toMatchObject({zeroCapacity:2,zeroCapacityWithConnections:1,comparable:1});
    expect(e.impact.affected_resources).toEqual(["b"]);
  });
  it("classifies against exact integer products, not rounded displayed utilization",()=>{
    const e=assess({...base(),observations:[row("a",799_999,1_000_000),row("b",800_000,1_000_000)]});
    expect(e.findings.observations.map(r=>r.utilizationPercent)).toEqual([80,80]);
    expect(e.findings.observations.map(r=>r.check)).toEqual(["below_review_threshold","at_or_above_review_threshold"]);
    expect(e.decision.score).toBe(50);
  });
  it("uses the explicit threshold and distinguishes exact capacity from above capacity",()=>{
    const e=assess({...base(),reviewAtPercent:100,observations:[row("a",99,100),row("b",100,100),row("c",101,100)]});
    expect(e.findings.observations.map(r=>r.check)).toEqual(["below_review_threshold","at_or_above_review_threshold","above_capacity"]);
  });
  it("keeps partial selection and measurement basis explicit without summing capacities",()=>{
    const e=assess({...base(),measurementBasis:"server_connections",selectionState:"partial"});
    expect(e.findings.measurementBasis).toBe("server_connections");
    expect(e.decision).toMatchObject({confidence:1,verdict:"partial_utilization_observations"});
    expect(e.impact.estimated_cost_usd).toBeNull();
    expect(e.findings).not.toHaveProperty("totalCapacity");
  });
  it("does not score samples without a known positive-capacity pair",()=>{
    for(const observations of [[row("a",0,0)],[row("a",1,0)],[row("a",null,1)],[row("a",1,null)]]){
      expect(assessConnectionUtilizationSnapshot({...base(),observations},now)).toMatchObject({kind:"not_scored",findings:{reviewSharePercent:null}});
    }
  });
  it("rejects duplicate aliases, negative/fractional units, and extra fields",()=>{
    const s=base();
    for(const observations of [[s.observations[0],s.observations[0]],[row("a",-1,100)],[row("a",1,0.5)],[{...s.observations[0],endpoint:"unsupported"}]]){
      expect(ConnectionUtilizationSnapshotInput.safeParse({...s,observations}).success).toBe(false);
    }
  });
  it("requires explicit valid basis, threshold, and bounded sample",()=>{
    const s=base();
    for(const q of [{...s,measurementBasis:"mixed"},{...s,measurementBasis:undefined},{...s,reviewAtPercent:0},{...s,reviewAtPercent:101},{...s,reviewAtPercent:50.1},{...s,observations:[]},{...s,observations:Array.from({length:33},(_,i)=>row("p"+i,1,1))}]){
      expect(ConnectionUtilizationSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("retains all 32 maximum-length aliases and the largest supported ratio",()=>{
    const observations=Array.from({length:32},(_,i)=>row("p"+String(i).padStart(2,"0")+"x".repeat(45),1_000_000_000,1));
    const s={...base(),scopeAlias:"s".repeat(48),observations};
    const e=assess(s);expect(e).toEqual(assess({...s,observations:[...observations].reverse()}));
    expect(e.findings.observations.every(r=>r.utilizationPercent===100_000_000_000)).toBe(true);
    expect(e.impact.affected_resources).toHaveLength(32);
    const checked=prepareQualifiedEnvelope(CONNECTION_UTILIZATION_SNAPSHOT_TOOL,e,ConnectionUtilizationSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_SUPABASE_UTILIZATION_SNAPSHOT "+JSON.stringify({rows:32,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
