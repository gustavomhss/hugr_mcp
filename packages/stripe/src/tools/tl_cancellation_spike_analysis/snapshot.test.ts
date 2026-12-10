import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessCancellationRateSnapshot,CancellationRateSnapshotInput,CancellationRateSnapshotFindings,CANCELLATION_RATE_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
type State="complete"|"partial"|"unavailable";
const obs=(population:number|null,affected:number|null,state:State="complete")=>({population,affected,state});
const row=(alias:string,baseline:ReturnType<typeof obs>,recent:ReturnType<typeof obs>)=>({alias,baseline,recent});
const base=()=>({scopeAlias:"sample",comparisonKey:"same_cohort",basis:"start_cohort_cancelled_fraction",selectionState:"complete",baselineStart:100,baselineEnd:200,recentStart:300,recentEnd:400,minimumPopulation:10,increaseThresholdBasisPoints:100,rows:[
  row("b",obs(100,2),obs(100,1)),row("a",obs(100,2),obs(100,3)),
]});
const assess=(raw:unknown=base())=>{
  const r=assessCancellationRateSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(CANCELLATION_RATE_SNAPSHOT_TOOL,r.envelope,CancellationRateSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline cohort cancellation rate",()=>{
  it("compares distinct cohort fractions rather than event totals",()=>{
    const e=assess();
    expect(e.findings.rows.map(r=>[r.alias,r.baselinePercent,r.recentPercent,r.deltaBasisPoints,r.check])).toEqual([
      ["a",2,3,100,"observed_increase_at_threshold"],["b",2,1,-100,"observed_below_increase_threshold"],
    ]);
    expect(e.decision).toMatchObject({score:50,confidence:1,verdict:"observed_rate_increase_at_threshold"});
  });
  it("does not confuse a larger population with a higher cancellation rate",()=>{
    const e=assess({...base(),rows:[row("a",obs(100,2),obs(200,4))]});
    expect(e.findings.rows[0]).toMatchObject({baselinePercent:2,recentPercent:2,deltaBasisPoints:0});
    expect(e.decision.score).toBe(0);
  });
  it("distinguishes rates immediately on either side of an exact threshold even when displays round identically",()=>{
    const e=assess({...base(),rows:[row("a",obs(1_000_000_000,20_000_000),obs(1_000_000_000,29_999_999)),row("b",obs(1_000_000_000,20_000_000),obs(1_000_000_000,30_000_000))]});
    expect(e.findings.rows.map(r=>r.deltaBasisPoints)).toEqual([100,100]);
    expect(e.findings.rows.map(r=>r.check)).toEqual(["observed_below_increase_threshold","observed_increase_at_threshold"]);
  });
  it("compares unequal denominators using exact rational arithmetic",()=>{
    const e=assess({...base(),minimumPopulation:1,increaseThresholdBasisPoints:1000,rows:[row("a",obs(3,1),obs(30,13)),row("b",obs(3,1),obs(30,12))]});
    expect(e.findings.rows.map(r=>r.check)).toEqual(["observed_increase_at_threshold","observed_below_increase_threshold"]);
    expect(e.findings.rows[0]?.deltaBasisPoints).toBe(1000);
  });
  it("retains partial and unavailable observations without estimating their rates",()=>{
    const s=base();s.rows.push(row("c",obs(100,2,"partial"),obs(100,5)),row("d",obs(100,1),obs(null,null,"unavailable")));
    const e=assess(s);
    expect(e.findings.rows[2]).toMatchObject({baselinePercent:null,recentPercent:5,deltaBasisPoints:null,check:"incomplete_observations"});
    expect(e.findings.rows[3]?.recentPercent).toBeNull();
    expect(e.findings.counts).toMatchObject({selected:4,comparable:2,incomplete:2});
    expect(e.decision).toMatchObject({score:50,confidence:0.5,verdict:"partial_rate_comparison"});
  });
  it("distinguishes observed zero cancellations from zero or insufficient population",()=>{
    const e=assess({...base(),rows:[row("a",obs(100,0),obs(100,2)),row("b",obs(0,0),obs(100,2)),row("c",obs(9,1),obs(100,2))]});
    expect(e.findings.rows.map(r=>r.baselinePercent)).toEqual([0,null,11.11]);
    expect(e.findings.counts).toMatchObject({comparable:1,insufficientPopulation:2});
    expect(e.decision.score).toBe(100);
  });
  it("refuses a score without comparable denominators",()=>{
    for(const rows of [[row("a",obs(0,0),obs(0,0))],[row("a",obs(100,1,"partial"),obs(100,2))],[row("a",obs(null,null,"unavailable"),obs(100,2))]]){
      expect(assessCancellationRateSnapshot({...base(),rows},now)).toMatchObject({kind:"not_scored",findings:{increaseSharePercent:null}});
    }
  });
  it("does not interpret complete selected comparisons as fleet totals",()=>{
    const e=assess({...base(),selectionState:"partial"});
    expect(e.decision).toMatchObject({confidence:1,verdict:"partial_rate_comparison"});
    expect(e.impact.estimated_cost_usd).toBeNull();
    expect(e.degraded).toHaveLength(1);
  });
  it("rejects invalid intervals, basis, counts, states, duplicate aliases and extra fields",()=>{
    const s=base();
    for(const q of [{...s,baselineEnd:301},{...s,recentEnd:401},{...s,baselineEnd:100},{...s,basis:"request_error_fraction"},{...s,minimumPopulation:0},{...s,increaseThresholdBasisPoints:0},{...s,rows:[s.rows[0],s.rows[0]]},{...s,rows:[row("a",obs(100,101),obs(100,1))]},{...s,rows:[row("a",obs(100,0,"unavailable"),obs(100,1))]},{...s,rows:[row("a",obs(null,0),obs(100,1))]},{...s,rows:[{...s.rows[0],subscriptionId:"unsupported"}]},{...s,rows:[]}]){
      expect(CancellationRateSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("retains 24 maximum-length aliases and all observations at the supported boundary",()=>{
    const rows=Array.from({length:24},(_,i)=>row("r"+String(i).padStart(2,"0")+"x".repeat(45),obs(1_000_000_000,100_000_000),obs(1_000_000_000,900_000_000)));
    const s={...base(),scopeAlias:"s".repeat(48),comparisonKey:"c".repeat(48),rows};
    const e=assess(s);expect(e).toEqual(assess({...s,rows:[...rows].reverse()}));
    expect(e.findings.rows).toHaveLength(24);expect(e.impact.affected_resources).toHaveLength(24);
    const checked=prepareQualifiedEnvelope(CANCELLATION_RATE_SNAPSHOT_TOOL,e,CancellationRateSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_STRIPE_CANCELLATION_SNAPSHOT "+JSON.stringify({rows:24,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
    expect(CancellationRateSnapshotInput.safeParse({...s,rows:[...rows,row("extra",obs(100,1),obs(100,2))]}).success).toBe(false);
  });
});
