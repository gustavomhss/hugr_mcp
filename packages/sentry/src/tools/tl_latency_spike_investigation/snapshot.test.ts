import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessLatencySnapshot,LatencySnapshotInput,LatencySnapshotFindings,LATENCY_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
const obs=(quantileMs:number|null,sampleCount:number|null=100,state:"complete"|"partial"|"unavailable"="complete")=>({state,sampleCount,quantileMs});
const row=(alias:string,baseline:ReturnType<typeof obs>,recent:ReturnType<typeof obs>)=>({alias,baseline,recent});
const base=()=>({scopeAlias:"sample",comparisonKey:"same_workload",quantile:"p95",selectionState:"complete",baselineStart:100,baselineEnd:200,recentStart:300,recentEnd:400,minimumSamples:10,increaseThresholdPercent:25,rows:[row("b",obs(100),obs(90)),row("a",obs(100),obs(125))]});
const assess=(raw:unknown=base())=>{
  const r=assessLatencySnapshot(raw,now);
  if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(LATENCY_SNAPSHOT_TOOL,r.envelope,LatencySnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline normalized latency quantile comparison",()=>{
  it("compares supplied quantiles rather than averaging them",()=>{
    const e=assess();
    expect(e.findings.rows.map(r=>[r.alias,r.deltaMs,r.relativeIncreasePercent,r.check])).toEqual([["a",25,25,"increase_at_threshold"],["b",-10,-10,"below_increase_threshold"]]);
    expect(e.decision).toMatchObject({score:50,confidence:1});
  });
  it("classifies exactly before display rounding",()=>{
    const e=assess({...base(),rows:[row("a",obs(1_000_000),obs(1_249_999)),row("b",obs(1_000_000),obs(1_250_000))]});
    expect(e.findings.rows.map(r=>r.relativeIncreasePercent)).toEqual([25,25]);
    expect(e.findings.rows.map(r=>r.check)).toEqual(["below_increase_threshold","increase_at_threshold"]);
  });
  it("retains an absolute change but refuses relative comparison from zero baseline",()=>{
    const s=base();s.rows.push(row("c",obs(0),obs(25)));
    const e=assess(s);
    expect(e.findings.rows[2]).toMatchObject({deltaMs:25,relativeIncreasePercent:null,check:"zero_baseline"});
    expect(e.findings.counts).toMatchObject({selected:3,comparable:2,zeroBaseline:1});
  });
  it("preserves unknown, partial and insufficient samples",()=>{
    const s=base();s.rows.push(row("c",obs(30,100,"partial"),obs(50)),row("d",obs(null,null,"unavailable"),obs(20)),row("e",obs(10,9),obs(20)),row("f",obs(null,0),obs(20)));
    const e=assess(s);
    expect(e.findings.counts).toMatchObject({selected:6,comparable:2,incomplete:2,insufficientSamples:2});
    expect(e.decision.confidence).toBeCloseTo(1/3);
    expect(e.findings.rows.slice(2).every(r=>r.relativeIncreasePercent===null)).toBe(true);
  });
  it("distinguishes observed zero recent latency from absent observations",()=>{
    const e=assess({...base(),rows:[row("a",obs(100),obs(0))]});
    expect(e.findings.rows[0]).toMatchObject({deltaMs:-100,relativeIncreasePercent:-100});
    expect(e.decision.score).toBe(0);
  });
  it("refuses wholly unscorable samples",()=>{
    for(const rows of [[row("a",obs(0),obs(1))],[row("a",obs(null,0),obs(10))],[row("a",obs(10,100,"partial"),obs(10))]]){
      expect(assessLatencySnapshot({...base(),rows},now)).toMatchObject({kind:"not_scored",findings:{increaseSharePercent:null}});
    }
  });
  it("keeps partial scope explicit and makes no causal or fleet inference",()=>{
    const e=assess({...base(),selectionState:"partial",quantile:"p99"});
    expect(e.decision).toMatchObject({confidence:1,verdict:"partial_quantile_comparison"});
    expect(e.findings.quantile).toBe("p99");
    expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("rejects inconsistent sample counts, unsupported fields and units",()=>{
    const s=base();
    for(const rows of [[row("a",obs(1,0),obs(10))],[row("a",obs(null,100),obs(10))],[row("a",obs(1,100,"unavailable"),obs(10))],[row("a",obs(-1),obs(10))],[row("a",obs(1.5),obs(10))],[{...s.rows[0],query:"unsupported"}]]){
      expect(LatencySnapshotInput.safeParse({...s,rows}).success).toBe(false);
    }
  });
  it("rejects unequal, overlapping, reversed windows, duplicates and invalid thresholds",()=>{
    const s=base();
    for(const q of [{...s,recentEnd:401},{...s,recentStart:150},{...s,baselineEnd:100},{...s,quantile:"mean"},{...s,minimumSamples:0},{...s,increaseThresholdPercent:0},{...s,rows:[s.rows[0],s.rows[0]]},{...s,rows:[]}])expect(LatencySnapshotInput.safeParse(q).success).toBe(false);
  });
  it("retains all 24 maximum-length aliases and bounded extreme measurements",()=>{
    const rows=Array.from({length:24},(_,i)=>row("r"+String(i).padStart(2,"0")+"x".repeat(45),obs(1,1_000_000_000),obs(86_400_000,1_000_000_000)));
    const s={...base(),scopeAlias:"s".repeat(48),comparisonKey:"c".repeat(48),rows};
    const e=assess(s);expect(e).toEqual(assess({...s,rows:[...rows].reverse()}));
    expect(e.findings.rows).toHaveLength(24);expect(e.impact.affected_resources).toHaveLength(24);
    const checked=prepareQualifiedEnvelope(LATENCY_SNAPSHOT_TOOL,e,LatencySnapshotFindings);if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_SENTRY_LATENCY_SNAPSHOT "+JSON.stringify({rows:24,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
    expect(LatencySnapshotInput.safeParse({...s,rows:[...rows,row("extra",obs(1),obs(2))]}).success).toBe(false);
  });
});
