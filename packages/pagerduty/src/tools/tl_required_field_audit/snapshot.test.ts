import { describe,it,expect } from "vitest";
import { assessFieldSnapshot,FieldSnapshotInput,FieldSnapshotFindings,FIELD_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type State="present"|"missing"|"unknown";
const row=(alias:string,fieldStates:State[],teamAlias:string|null="team")=>({alias,fieldStates,teamAlias});
const base=()=>({scopeAlias:"sample",capturedAt:500,requiredFields:["owner","purpose"],services:[row("b",["present","missing"]),row("a",["present","present"]),row("c",["unknown","present"],null)]});
const assess=(raw:unknown=base())=>{
  const r=assessFieldSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored result");
  expect(prepareQualifiedEnvelope(FIELD_SNAPSHOT_TOOL,r.envelope,FieldSnapshotFindings).ok).toBe(true);return r.envelope;
};
describe("offline required-field presence",()=>{
  it("distinguishes known missing, present and unavailable observations",()=>{
    const e=assess();expect(e.findings.counts).toEqual({selected:6,known:5,present:4,missing:1,unknown:1,servicesSelected:3,servicesWithMissing:1,servicesWithUnknown:1});
    expect(e.decision).toMatchObject({score:20,verdict:"partial_field_observations"});
    expect(e.decision.confidence).toBeCloseTo(5/6);
    expect(e.impact.affected_resources).toEqual(["b"]);
  });
  it("preserves the explicit field-column ordering",()=>{
    const e=assess();
    expect(e.findings.requiredFields).toEqual(["owner","purpose"]);
    expect(e.findings.services).toEqual([row("a",["present","present"]),row("b",["present","missing"]),row("c",["unknown","present"],null)]);
  });
  it("groups counts by supplied team alias without guessing missing ownership",()=>{
    const e=assess();expect(e.findings.teams).toEqual([
      {teamAlias:null,services:1,counts:{selected:2,known:1,present:1,missing:0,unknown:1}},
      {teamAlias:"team",services:2,counts:{selected:4,known:4,present:3,missing:1,unknown:0}},
    ]);
  });
  it("does not score an entirely unavailable selection",()=>{
    const s=base();
    expect(assessFieldSnapshot({...s,services:[row("x",["unknown","unknown"])]},now)).toMatchObject({kind:"not_scored",findings:{missingSharePercent:null,counts:{known:0,unknown:2,missing:0}}});
  });
  it("distinguishes observed zero missing from an unknown pair",()=>{
    const s=base();expect(assess({...s,services:[row("a",["present","present"])]}).decision).toMatchObject({score:0,confidence:1,verdict:"no_missing_fields_observed"});
    expect(assess({...s,services:[row("a",["present","unknown"])]}).decision).toMatchObject({score:0,confidence:0.5,verdict:"partial_field_observations"});
  });
  it("counts multiple missing pairs in a service without duplicating affected aliases",()=>{
    const s=base(),e=assess({...s,services:[row("a",["missing","missing"])]});
    expect(e.findings.counts).toMatchObject({missing:2,servicesWithMissing:1});
    expect(e.impact.affected_resources).toEqual(["a"]);
    expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("rejects duplicate aliases and inconsistent matrix dimensions",()=>{
    const s=base();
    for(const q of [{...s,requiredFields:["x","x"]},{...s,services:[s.services[0],s.services[0]]},{...s,services:[row("a",["present"])]}])
      expect(FieldSnapshotInput.safeParse(q).success).toBe(false);
  });
  it("rejects raw values, malformed state and excessive selection",()=>{
    const s=base();
    for(const q of [{...s,services:[{...s.services[0],values:["private"]}]},{...s,services:[{...s.services[0],fieldStates:["present","secret"]}]},{...s,requiredFields:Array.from({length:13},(_,i)=>"f"+i)},{...s,services:Array.from({length:25},(_,i)=>row("s"+i,["present","missing"]))}])
      expect(FieldSnapshotInput.safeParse(q).success).toBe(false);
  });
  it("is deterministic across reordered service rows",()=>{
    const s=base();expect(assess(s)).toEqual(assess({...s,services:[...s.services].reverse()}));
    expect(assess(s).scope.captured_at).toBe(500);
  });
  it("retains all 288 pair states at the supported bound",()=>{
    const alias=(prefix:string,i:number)=>prefix+String(i).padStart(2,"0")+"x".repeat(45);
    const s={...base(),requiredFields:Array.from({length:12},(_,i)=>alias("f",i)),services:Array.from({length:24},(_,i)=>row(alias("s",i),Array.from({length:12},()=> "missing" as const),alias("t",i)))};
    const e=assess(s);expect(e.findings.counts.missing).toBe(288);expect(e.findings.teams).toHaveLength(24);
    const checked=prepareQualifiedEnvelope(FIELD_SNAPSHOT_TOOL,e,FieldSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_PD_FIELD_SNAPSHOT "+JSON.stringify({services:24,pairs:288,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
