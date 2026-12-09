import { describe,it,expect } from "vitest";
import { assessArtifactSnapshot,ArtifactSnapshotInput,ArtifactSnapshotFindings,ARTIFACT_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type State="measured"|"not_found"|"unavailable"|"size_unknown";
const row=(id:string,sizeBytes:number|null,state:State="measured",tag:string|null=null)=>({id,sizeBytes,state,tag});
const base=()=>({scopeAlias:"selected-sample",cacheStatus:"unknown",largeThresholdBytes:100,samples:[row("b",101,"measured","assets"),row("a",100,"measured","assets"),row("c",0)]});
const assess=(input:unknown=base())=>{
  const r=assessArtifactSnapshot(input,now);
  if(r.kind!=="validated_candidate")throw Error("expected scored sample");
  expect(prepareQualifiedEnvelope(ARTIFACT_SNAPSHOT_TOOL,r.envelope,ArtifactSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline artifact storage sample",()=>{
  it("sums measured unique aliases, with strict threshold and valid zero size",()=>{
    const e=assess();
    expect(e.findings).toMatchObject({observedTotalBytes:201,observedMeanBytes:67,largeSharePercent:33.33,counts:{selected:3,measured:3,large:1}});
    expect(e.findings.samples.map(r=>[r.id,r.overThreshold])).toEqual([["a",false],["b",true],["c",false]]);
    expect(e.impact.affected_resources).toEqual(["b"]);
  });
  it("groups only measured sizes by supplied tag",()=>{
    const e=assess();
    expect(e.findings.tagBreakdown).toEqual([{tag:null,measured:1,observedBytes:0},{tag:"assets",measured:2,observedBytes:201}]);
  });
  it("retains missing evidence and computes coverage of the selected sample",()=>{
    const s=base();s.samples.push(row("d",null,"not_found","assets"),row("e",null,"unavailable"),row("f",null,"size_unknown"));
    const e=assess(s);
    expect(e.findings).toMatchObject({observedTotalBytes:201,counts:{selected:6,measured:3,large:1}});
    expect(e.decision).toMatchObject({confidence:0.5,verdict:"partial_sample"});
    expect(e.findings.samples.slice(3).every(r=>r.overThreshold===null)).toBe(true);
    expect(e.findings.tagBreakdown).toHaveLength(2);
  });
  it("distinguishes unavailable sizes from measured zero",()=>{
    const s=base();
    expect(assessArtifactSnapshot({...s,samples:[row("x",null,"unavailable")]},now)).toMatchObject({kind:"not_scored",findings:{observedTotalBytes:null,observedMeanBytes:null,largeSharePercent:null}});
    expect(assess({...s,samples:[row("x",0)]}).findings).toMatchObject({observedTotalBytes:0,observedMeanBytes:0,largeSharePercent:0});
  });
  it("does not infer zero storage or cost from cache disabled",()=>{
    const e=assess({...base(),cacheStatus:"disabled"});
    expect(e.findings.observedTotalBytes).toBe(201);
    expect(e.impact.estimated_cost_usd).toBeNull();
    expect(e.decision.rationale.join(" ")).toContain("does not establish billed storage");
  });
  it("keeps tag grouping safe for unusual but valid aliases",()=>{
    const s=base();
    const e=assess({...s,samples:[row("a",10,"measured","constructor"),row("b",20,"measured","__proto__")]});
    expect(e.findings.tagBreakdown).toHaveLength(2);
    expect(e.findings.tagBreakdown.map(r=>r.observedBytes)).toEqual([20,10]);
  });
  it("rejects duplicate aliases and contradictory state-size pairs",()=>{
    const s=base();
    for(const samples of [[s.samples[0],s.samples[0]],[row("a",null)],[row("a",0,"not_found")],[row("a",1,"unavailable")]]){
      expect(ArtifactSnapshotInput.safeParse({...s,samples}).success).toBe(false);
    }
  });
  it("rejects fractional/negative sizes, invalid thresholds and extra provider fields",()=>{
    const s=base();
    for(const input of [{...s,samples:[row("a",-1)]},{...s,samples:[row("a",1.5)]},{...s,largeThresholdBytes:0},{...s,token:"unsupported"}]){
      expect(ArtifactSnapshotInput.safeParse(input).success).toBe(false);
    }
  });
  it("rejects empty samples and excessive sample count",()=>{
    const s=base();
    expect(ArtifactSnapshotInput.safeParse({...s,samples:[]}).success).toBe(false);
    expect(ArtifactSnapshotInput.safeParse({...s,samples:Array.from({length:51},(_,i)=>row("x"+i,1))}).success).toBe(false);
  });
  it("is deterministic and bounded for 50 distinct large samples and tags",()=>{
    const s=base(),id=(n:number)=>"a"+String(n).padStart(2,"0")+"x".repeat(45);
    const input={...s,samples:Array.from({length:50},(_,i)=>row(id(i),1_000_000_000_000,"measured",id(i)))};
    const a=assess(input),b=assess({...input,samples:[...input.samples].reverse()});
    expect(a).toEqual(b);
    expect(a.findings.observedTotalBytes).toBe(50_000_000_000_000);
    const checked=prepareQualifiedEnvelope(ARTIFACT_SNAPSHOT_TOOL,a,ArtifactSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThanOrEqual(20000);
    console.info("HUGR_VERCEL_ARTIFACT_SNAPSHOT "+JSON.stringify({rows:50,inputBytes:Buffer.byteLength(JSON.stringify(input)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
