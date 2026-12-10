import { describe,it,expect } from "vitest";
import { assessProjectChargeSnapshot,ProjectChargeSnapshotInput,ProjectChargeSnapshotFindings,PROJECT_CHARGE_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type State="complete"|"partial"|"unavailable";
const row=(alias:string,chargeState:State,observedGrossMinor:number|null,observedAddonMinor:number|null,budgetMinor:number|null)=>({alias,chargeState,observedGrossMinor,observedAddonMinor,budgetMinor});
const base=()=>({scopeAlias:"sample",periodStart:100,periodEnd:200,currency:"USD",basis:"nonnegative_gross_charges",selectionState:"complete",
  projects:[row("b","complete",800,0,1000),row("a","complete",1500,400,1000)]});
const assess=(raw:unknown=base())=>{
  const r=assessProjectChargeSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(PROJECT_CHARGE_SNAPSHOT_TOOL,r.envelope,ProjectChargeSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline normalized project charges",()=>{
  it("computes exact gross/budget comparisons without double-counting add-on subsets",()=>{
    const e=assess();
    expect(e.findings).toMatchObject({observedGrossMinor:2300,exactSelectedGrossMinor:2300,observedAddonMinor:400,exactComparableGrossMinor:2300,exactComparableBudgetMinor:2000,aboveBudgetPercent:50});
    expect(e.findings.projects.map(r=>[r.alias,r.check,r.budgetDifferenceMinor])).toEqual([["a","above_budget",500],["b","within_budget",-200]]);
    expect(e.decision).toMatchObject({score:50,confidence:1,verdict:"observed_budget_exceedance"});
  });
  it("preserves observed partial exceedance without putting incomplete charges in the exact denominator",()=>{
    const s=base();s.projects.push(row("c","partial",1200,200,1000),row("d","unavailable",null,null,1000));
    const e=assess(s);
    expect(e.findings).toMatchObject({observedGrossMinor:3500,exactSelectedGrossMinor:null,observedAddonMinor:600,exactComparableGrossMinor:2300,exactComparableBudgetMinor:2000});
    expect(e.findings.counts).toMatchObject({selected:4,complete:2,partial:1,unavailable:1,comparable:2,aboveBudget:1,observedPartialAboveBudget:1,knownAddon:3});
    expect(e.findings.projects[2]).toMatchObject({check:"partial_observed_above_budget",budgetDifferenceMinor:null});
    expect(e.decision).toMatchObject({score:50,confidence:0.5,verdict:"partial_charge_review"});
    expect(e.impact.affected_resources).toEqual(["a","c"]);
  });
  it("distinguishes a measured zero charge from an unavailable charge",()=>{
    const e=assess({...base(),projects:[row("a","complete",0,0,0),row("b","unavailable",null,null,0)]});
    expect(e.findings).toMatchObject({observedGrossMinor:0,exactSelectedGrossMinor:null,observedAddonMinor:0,aboveBudgetPercent:0});
    expect(e.decision).toMatchObject({score:0,confidence:0.5,verdict:"partial_charge_review"});
  });
  it("retains exact observed charges with missing budget, but excludes those rows from comparison",()=>{
    const e=assess({...base(),projects:[row("a","complete",100,10,null),row("b","complete",50,null,50)]});
    expect(e.findings).toMatchObject({observedGrossMinor:150,exactSelectedGrossMinor:150,exactComparableGrossMinor:50,exactComparableBudgetMinor:50,observedAddonMinor:10});
    expect(e.findings.projects[0]).toMatchObject({check:"unknown_budget",budgetDifferenceMinor:null});
    expect(e.decision).toMatchObject({score:0,confidence:0.5});
  });
  it("does not call an observed subset an exact fleet total or a savings estimate",()=>{
    const e=assess({...base(),selectionState:"partial"});
    expect(e.findings.exactSelectedGrossMinor).toBe(2300);
    expect(e.decision.verdict).toBe("partial_charge_review");
    expect(e.impact.estimated_cost_usd).toBeNull();
    expect(e.degraded).toHaveLength(1);
  });
  it("requires at least one complete charge and budget pair",()=>{
    for(const projects of [[row("a","partial",200,0,100)],[row("a","complete",100,null,null)],[row("a","unavailable",null,null,100)]]){
      expect(assessProjectChargeSnapshot({...base(),projects},now)).toMatchObject({kind:"not_scored",findings:{aboveBudgetPercent:null}});
    }
  });
  it("uses strict above-budget comparisons including a zero budget",()=>{
    const e=assess({...base(),projects:[row("a","complete",100,null,100),row("b","complete",1,null,0),row("c","complete",0,null,0)]});
    expect(e.findings.projects.map(r=>r.check)).toEqual(["within_budget","above_budget","within_budget"]);
    expect(e.decision.score).toBe(33.33);
  });
  it("rejects contradictory charge states and impossible add-on subsets",()=>{
    for(const r of [row("a","complete",null,null,100),row("a","partial",null,null,100),row("a","unavailable",0,null,100),row("a","unavailable",null,0,100),row("a","complete",10,11,100),row("a","complete",-1,null,100)]){
      expect(ProjectChargeSnapshotInput.safeParse({...base(),projects:[r]}).success).toBe(false);
    }
  });
  it("rejects invalid interval, duplicate aliases, incompatible basis, extra fields and oversized selection",()=>{
    const s=base();
    for(const q of [{...s,periodEnd:100},{...s,currency:"usd"},{...s,basis:"net_invoice"},{...s,projects:[s.projects[0],s.projects[0]]},{...s,projects:[{...s.projects[0],projectRef:"unsupported"}]},{...s,projects:[]},{...s,projects:Array.from({length:25},(_,i)=>row("p"+i,"complete",1,0,1))}]){
      expect(ProjectChargeSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("retains all 24 maximum-length aliases with exact bounded integer sums",()=>{
    const projects=Array.from({length:24},(_,i)=>row("p"+String(i).padStart(2,"0")+"x".repeat(45),"complete",1_000_000_000_000,999_999_999_999,999_999_999_998));
    const s={...base(),scopeAlias:"s".repeat(48),projects};
    const e=assess(s);expect(e).toEqual(assess({...s,projects:[...projects].reverse()}));
    expect(e.findings.exactSelectedGrossMinor).toBe(24_000_000_000_000);
    expect(e.findings.projects).toHaveLength(24);expect(e.impact.affected_resources).toHaveLength(24);
    const checked=prepareQualifiedEnvelope(PROJECT_CHARGE_SNAPSHOT_TOOL,e,ProjectChargeSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_SUPABASE_CHARGE_SNAPSHOT "+JSON.stringify({rows:24,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
