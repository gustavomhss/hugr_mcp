import { describe,it,expect } from "vitest";
import { assessCapacitySnapshot,CapacitySnapshotInput,CapacitySnapshotFindings,CAPACITY_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type State="reserved"|"not_configured"|"unknown";
const row=(alias:string,state:State,reservedUnits:number|null)=>({alias,state,reservedUnits});
const base=()=>({scopeAlias:"sample",capturedAt:500,inventoryState:"complete",allocationBasis:"reserved_only_partition",quota:1000,reportedUnreserved:700,functions:[
  row("b","reserved",200),row("a","reserved",100),row("c","not_configured",null),
]});
const assess=(raw:unknown=base())=>{
  const r=assessCapacitySnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(CAPACITY_SNAPSHOT_TOOL,r.envelope,CapacitySnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline reserved allocation accounting",()=>{
  it("reconciles only a complete declared inventory with known states and budget",()=>{
    const e=assess();
    expect(e.findings).toMatchObject({observedReservedUnits:300,exactSelectedReservedUnits:300,reportedReservedBudget:300,reconciliationResidual:0,reconciliationState:"matches"});
    expect(e.decision).toMatchObject({score:100,confidence:1,verdict:"observed_budget_reconciles"});
    expect(e.findings.counts).toEqual({selected:3,known:3,reserved:2,notConfigured:1,unknown:0,zeroReserved:0});
  });
  it("distinguishes reserved zero from unconfigured and unknown",()=>{
    const s={...base(),functions:[row("a","reserved",0),row("b","not_configured",null),row("c","unknown",null)]};
    const e=assess(s);
    expect(e.findings.counts).toMatchObject({known:2,zeroReserved:1,notConfigured:1,unknown:1});
    expect(e.findings).toMatchObject({observedReservedUnits:0,exactSelectedReservedUnits:null,reconciliationResidual:null,reconciliationState:"not_comparable"});
    expect(e.decision).toMatchObject({score:66.67,verdict:"partial_capacity_observations"});
  });
  it("does not extrapolate a partial function selection even if all supplied rows are known",()=>{
    const e=assess({...base(),inventoryState:"partial"});
    expect(e.findings).toMatchObject({observedReservedUnits:300,exactSelectedReservedUnits:300,reconciliationResidual:null,reconciliationState:"not_comparable"});
    expect(e.decision).toMatchObject({score:100,verdict:"partial_capacity_observations"});
    expect(e.degraded).toHaveLength(1);
  });
  it("preserves missing account-level observations instead of assuming zero quota",()=>{
    for(const patch of [{quota:null},{reportedUnreserved:null},{quota:null,reportedUnreserved:null}]){
      const e=assess({...base(),...patch});
      expect(e.findings).toMatchObject({reportedReservedBudget:null,reconciliationResidual:null,reconciliationState:"not_comparable"});
      expect(e.decision.verdict).toBe("partial_capacity_observations");
    }
  });
  it("reports signed accounting differences rather than capacity or throttling predictions",()=>{
    for(const [unreserved,residual] of [[600,100],[800,-100]]){
      const e=assess({...base(),reportedUnreserved:unreserved});
      expect(e.findings).toMatchObject({reconciliationResidual:residual,reconciliationState:"difference"});
      expect(e.decision.verdict).toBe("reported_budget_review");
      expect(e.impact.estimated_cost_usd).toBeNull();
    }
  });
  it("flags inconsistent supplied budget metadata without subtracting it",()=>{
    const e=assess({...base(),reportedUnreserved:1001});
    expect(e.findings).toMatchObject({reportedReservedBudget:null,reconciliationResidual:null,reconciliationState:"invalid_reported_budget"});
    expect(e.decision.verdict).toBe("reported_budget_review");
  });
  it("does not score wholly unknown rows",()=>{
    expect(assessCapacitySnapshot({...base(),functions:[row("a","unknown",null)]},now)).toMatchObject({kind:"not_scored",findings:{observedReservedUnits:null,exactSelectedReservedUnits:null,counts:{known:0}}});
  });
  it("rejects duplicates, contradictory state/value pairs, and extra fields",()=>{
    const s=base();
    for(const q of [{...s,functions:[s.functions[0],s.functions[0]]},{...s,functions:[row("a","reserved",null)]},{...s,functions:[row("a","unknown",0)]},{...s,functions:[row("a","not_configured",10)]},{...s,functions:[{...s.functions[0],name:"unsupported"}]},{...s,quota:-1},{...s,reportedUnreserved:1.1}]){
      expect(CapacitySnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects invalid scope size and unsupported inventory state",()=>{
    const s=base();
    expect(CapacitySnapshotInput.safeParse({...s,functions:[]}).success).toBe(false);
    expect(CapacitySnapshotInput.safeParse({...s,functions:Array.from({length:33},(_,i)=>row("f"+i,"reserved",1))}).success).toBe(false);
    expect(CapacitySnapshotInput.safeParse({...s,inventoryState:"unavailable"}).success).toBe(false);
    expect(CapacitySnapshotInput.safeParse({...s,allocationBasis:"live_available_capacity"}).success).toBe(false);
    expect(CapacitySnapshotInput.safeParse({...s,allocationBasis:undefined}).success).toBe(false);
  });
  it("retains deterministic evidence and exact integer accounting at the supported boundary",()=>{
    const functions=Array.from({length:32},(_,i)=>row("f"+String(i).padStart(2,"0")+"x".repeat(45),"reserved",1_000_000_000));
    const s={...base(),scopeAlias:"s".repeat(48),functions};
    const e=assess(s);expect(e).toEqual(assess({...s,functions:[...functions].reverse()}));
    expect(e.findings.exactSelectedReservedUnits).toBe(32_000_000_000);
    expect(e.findings.reconciliationResidual).toBe(300-32_000_000_000);
    const checked=prepareQualifiedEnvelope(CAPACITY_SNAPSHOT_TOOL,e,CapacitySnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_LAMBDA_RESERVED_SNAPSHOT "+JSON.stringify({rows:32,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
