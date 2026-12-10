import { describe,it,expect } from "vitest";
import { assessAlertFrequencySnapshot,AlertFrequencySnapshotInput,AlertFrequencySnapshotFindings,ALERT_FREQUENCY_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type State="complete"|"partial"|"unavailable";
const row=(alias:string,state:State,observedIncidents:number|null)=>({alias,state,observedIncidents});
const base=()=>({scopeAlias:"sample",windowStart:100,windowEnd:200,basis:"distinct_rule_attributed_incidents",selectionState:"complete",reviewAtLeastIncidents:5,
  rules:[row("b","complete",0),row("a","complete",6),row("c","partial",7)]});
const assess=(raw:unknown=base())=>{
  const r=assessAlertFrequencySnapshot(raw,now);
  if(r.kind!=="validated_candidate")throw Error("expected validated report");
  expect(prepareQualifiedEnvelope(ALERT_FREQUENCY_SNAPSHOT_TOOL,r.envelope,AlertFrequencySnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline Sentry selected alert incident frequency",()=>{
  it("compares only complete counts, keeping partial lower bounds separate",()=>{
    const e=assess();
    expect(e.findings.rules.map(r=>[r.alias,r.review])).toEqual([["a","complete_at_or_above_threshold"],["b","complete_below_threshold"],["c","partial_observed_at_or_above_threshold"]]);
    expect(e.findings.counts).toMatchObject({selected:3,complete:2,partial:1,comparable:2,atOrAboveThreshold:1,partialObservedAbove:1});
    expect(e.decision).toMatchObject({score:50,verdict:"partial_alert_counts"});
    expect(e.decision.confidence).toBeCloseTo(2/3);
  });
  it("treats a known zero as observed zero only within the selected window",()=>{
    const e=assess({...base(),rules:[row("a","complete",0)]});
    expect(e.findings).toMatchObject({observedCompleteIncidents:0,counts:{selected:1,observedZero:1,atOrAboveThreshold:0}});
    expect(e.decision).toMatchObject({score:0,confidence:1,verdict:"observed_below_incident_threshold"});
  });
  it("counts threshold equality as a review and one fewer as below",()=>{
    const e=assess({...base(),rules:[row("a","complete",5),row("b","complete",4)]});
    expect(e.findings.rules.map(r=>r.review)).toEqual(["complete_at_or_above_threshold","complete_below_threshold"]);
    expect(e.decision.score).toBe(50);
  });
  it("preserves partial lower bounds without converting them into exact totals",()=>{
    const e=assess({...base(),rules:[row("a","complete",3),row("b","partial",100),row("c","partial",1)]});
    expect(e.findings).toMatchObject({observedCompleteIncidents:3,counts:{comparable:1,partial:2,partialObservedAbove:1}});
    expect(e.decision.score).toBe(0);
    expect(e.impact.affected_resources).toEqual(["b"]);
  });
  it("keeps unavailable separate from observed zero and partial counts",()=>{
    const e=assess({...base(),rules:[row("a","unavailable",null),row("b","complete",0)]});
    expect(e.findings.counts).toMatchObject({selected:2,comparable:1,unavailable:1,observedZero:1});
    expect(e.decision.confidence).toBe(0.5);
  });
  it("refuses wholly incomplete evidence instead of publishing a zero count",()=>{
    for(const rules of [[row("a","partial",0)],[row("a","unavailable",null)]]){
      expect(assessAlertFrequencySnapshot({...base(),rules},now)).toMatchObject({kind:"not_scored",findings:{atOrAboveSharePercent:null,counts:{comparable:0}}});
    }
  });
  it("declares partial selection without asserting a global noise rate",()=>{
    const e=assess({...base(),selectionState:"partial",rules:[row("a","complete",5)]});
    expect(e.decision).toMatchObject({score:100,confidence:1,verdict:"partial_alert_counts"});
    expect(e.impact.summary).toContain("notification noise");
    expect(e.degraded).toHaveLength(1);
  });
  it("rejects duplicate aliases, conflicting states and unrecognized fields",()=>{
    const s=base();
    for(const q of [{...s,rules:[s.rules[0],s.rules[0]]},{...s,rules:[row("a","unavailable",0)]},{...s,rules:[row("a","complete",null)]},{...s,rules:[row("a","partial",-1)]},{...s,rules:[{...s.rules[0],ruleName:"unsupported"}]},{...s,basis:"raw_notifications"}]){
      expect(AlertFrequencySnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects an empty or oversized selection and invalid windows/thresholds",()=>{
    const s=base();
    for(const q of [{...s,rules:[]},{...s,rules:Array.from({length:33},(_,i)=>row("a"+i,"complete",1))},{...s,windowEnd:100},{...s,reviewAtLeastIncidents:0},{...s,reviewAtLeastIncidents:1.1}]){
      expect(AlertFrequencySnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("retains 32 maximum-length aliases and exact bounded count totals",()=>{
    const rules=Array.from({length:32},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),"complete",1_000_000_000));
    const s={...base(),scopeAlias:"s".repeat(48),rules};
    const e=assess(s);expect(e).toEqual(assess({...s,rules:[...rules].reverse()}));
    expect(e.findings.observedCompleteIncidents).toBe(32_000_000_000);
    expect(e.impact.affected_resources).toHaveLength(32);
    const checked=prepareQualifiedEnvelope(ALERT_FREQUENCY_SNAPSHOT_TOOL,e,AlertFrequencySnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_SENTRY_ALERT_FREQUENCY_SNAPSHOT "+JSON.stringify({rows:32,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
