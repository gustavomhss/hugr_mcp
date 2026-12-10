import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessReleaseRateSnapshot,ReleaseRateSnapshotInput,ReleaseRateSnapshotFindings,RELEASE_RATE_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
const obs=(population:number|null,affected:number|null,state:"complete"|"partial"|"unavailable"="complete")=>({population,affected,state});
const row=(alias:string,baseline:ReturnType<typeof obs>,recent:ReturnType<typeof obs>)=>({alias,baseline,recent});
const base=()=>({scopeAlias:"sample",comparisonKey:"same_requests",basis:"request_error_fraction",selectionState:"complete",releaseAlias:"release",releaseAt:250,baselineStart:100,baselineEnd:200,recentStart:300,recentEnd:400,minimumPopulation:100,increaseThresholdBasisPoints:200,rows:[
  row("a",obs(1000,10),obs(1000,30)),row("b",obs(1000,50),obs(2000,60)),
]});
const assess=(raw:unknown=base())=>{
  const r=assessReleaseRateSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(RELEASE_RATE_SNAPSHOT_TOOL,r.envelope,ReleaseRateSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline release error-rate comparison",()=>{
  it("preserves release reference and descriptive before/after request fractions",()=>{
    const e=assess();
    expect(e.scope).toMatchObject({release:"release",release_at:250,baseline_end:200,recent_start:300});
    expect(e.findings.rows.map(r=>[r.deltaBasisPoints,r.check])).toEqual([[200,"observed_increase_at_threshold"],[-200,"observed_below_increase_threshold"]]);
    expect(e.decision).toMatchObject({score:50,confidence:1});
    expect(e.onset.detected).toBe(false);
    expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("accepts a release exactly on either window boundary but not within either window",()=>{
    for(const releaseAt of [200,300])expect(assess({...base(),releaseAt}).scope.release_at).toBe(releaseAt);
    for(const releaseAt of [199,301])expect(ReleaseRateSnapshotInput.safeParse({...base(),releaseAt}).success).toBe(false);
  });
  it("rejects a different basis, overlaps or unequal windows",()=>{
    const s=base();
    for(const q of [{...s,basis:"start_cohort_cancelled_fraction"},{...s,recentStart:199},{...s,recentEnd:401},{...s,releaseAlias:"release with spaces"}]){
      expect(ReleaseRateSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("never converts unavailable counts into no regressions",()=>{
    const s=base();s.rows.push(row("c",obs(null,null,"unavailable"),obs(1000,0)));
    const e=assess(s);
    expect(e.findings.rows[2]).toMatchObject({baselinePercent:null,recentPercent:0,deltaBasisPoints:null,check:"incomplete_observations"});
    expect(e.decision).toMatchObject({score:50,verdict:"partial_rate_comparison"});
    expect(e.decision.confidence).toBeCloseTo(2/3);
  });
  it("uses minimum population in both windows, regardless of error count",()=>{
    const e=assess({...base(),rows:[row("a",obs(100,0),obs(100,10)),row("b",obs(99,0),obs(100,50)),row("c",obs(100,0),obs(99,50))]});
    expect(e.findings.counts).toMatchObject({selected:3,comparable:1,insufficientPopulation:2});
    expect(e.findings.rows[1]?.deltaBasisPoints).toBeNull();
  });
  it("does not score incomplete-only or zero-denominator samples",()=>{
    for(const rows of [[row("a",obs(100,0),obs(100,99,"partial"))],[row("a",obs(0,0),obs(100,1))]]){
      expect(assessReleaseRateSnapshot({...base(),rows},now)).toMatchObject({kind:"not_scored",findings:{increaseSharePercent:null}});
    }
  });
  it("retains partial selection without asserting release approval",()=>{
    const e=assess({...base(),selectionState:"partial"});
    expect(e.decision.verdict).toBe("partial_rate_comparison");
    expect(e.next_actions.every(a=>a.command===""&&a.api_call===""&&!a.mutating)).toBe(true);
    expect(e.impact.summary).toContain("no regression causation");
  });
  it("rejects raw event totals greater than distinct observed request counts",()=>{
    const s=base();
    expect(ReleaseRateSnapshotInput.safeParse({...s,rows:[row("a",obs(100,101),obs(100,1))]}).success).toBe(false);
    expect(ReleaseRateSnapshotInput.safeParse({...s,rows:[{...s.rows[0],eventQuery:"unsupported"}]}).success).toBe(false);
  });
  it("classifies a genuine decrease separately from a threshold-crossing increase",()=>{
    const e=assess({...base(),rows:[row("a",obs(1_000_000_000,1_000_000_000),obs(1_000_000_000,0)),row("b",obs(1_000_000_000,0),obs(1_000_000_000,1_000_000_000))]});
    expect(e.findings.rows.map(r=>r.deltaBasisPoints)).toEqual([-10000,10000]);
    expect(e.decision.score).toBe(50);
  });
  it("retains full maximum-length evidence for 24 distinct selected groups",()=>{
    const rows=Array.from({length:24},(_,i)=>row("r"+String(i).padStart(2,"0")+"x".repeat(45),obs(1_000_000_000,100_000_000),obs(1_000_000_000,900_000_000)));
    const s={...base(),scopeAlias:"s".repeat(48),comparisonKey:"c".repeat(48),releaseAlias:"v".repeat(48),rows};
    const e=assess(s);expect(e).toEqual(assess({...s,rows:[...rows].reverse()}));
    const checked=prepareQualifiedEnvelope(RELEASE_RATE_SNAPSHOT_TOOL,e,ReleaseRateSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_SENTRY_RELEASE_RATE_SNAPSHOT "+JSON.stringify({rows:24,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
    expect(e.findings.rows).toHaveLength(24);
  });
});
