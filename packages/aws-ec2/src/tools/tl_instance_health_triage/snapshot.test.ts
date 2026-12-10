import { describe,it,expect } from "vitest";
import { assessEc2StatusSnapshot,Ec2StatusSnapshotInput,Ec2StatusSnapshotFindings,EC2_STATUS_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type Status="ok"|"impaired"|"unknown";
type Instance="running"|"not_running"|"unknown";
const row=(alias:string,instanceState:Instance,systemCheck:Status,guestCheck:Status,storageCheck:Status)=>({alias,instanceState,systemCheck,guestCheck,storageCheck});
const base=()=>({scopeAlias:"sample",capturedAt:500,selectionState:"complete",observations:[
  row("b","running","impaired","ok","unknown"),row("a","running","ok","ok","ok"),row("c","running","unknown","unknown","ok"),
]});
const assess=(raw:unknown=base())=>{
  const r=assessEc2StatusSnapshot(raw,now);
  if(r.kind!=="validated_candidate")throw Error("expected validated report");
  expect(prepareQualifiedEnvelope(EC2_STATUS_SNAPSHOT_TOOL,r.envelope,Ec2StatusSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline selected EC2 normalized status checks",()=>{
  it("separates observed impairment, all-ok and incomplete running observations",()=>{
    const e=assess();
    expect(e.findings.observations.map(r=>[r.alias,r.check])).toEqual([["a","observed_selected_checks_ok"],["b","observed_impaired_check"],["c","checks_incomplete"]]);
    expect(e.findings.counts).toMatchObject({selected:3,comparable:2,impaired:1,observedOk:1,incomplete:1});
    expect(e.decision).toMatchObject({score:50,verdict:"partial_check_observations"});
    expect(e.decision.confidence).toBeCloseTo(2/3);
  });
  it("does not lose a known impairment when another check is unknown",()=>{
    const e=assess({...base(),observations:[row("a","running","unknown","impaired","unknown")]});
    expect(e.decision).toMatchObject({score:100,confidence:1,verdict:"observed_impaired_checks"});
    expect(e.impact.affected_resources).toEqual(["a"]);
  });
  it("does not turn not-running into impaired or healthy",()=>{
    const e=assess({...base(),observations:[row("a","not_running","impaired","impaired","impaired"),row("b","running","ok","ok","ok")]});
    expect(e.findings.counts).toMatchObject({selected:2,comparable:1,notRunning:1,impaired:0,observedOk:1});
    expect(e.decision).toMatchObject({score:0,confidence:0.5,verdict:"partial_check_observations"});
  });
  it("keeps unknown instance state distinct from unknown checks",()=>{
    const e=assess({...base(),observations:[row("a","unknown","ok","ok","ok"),row("b","running","ok","ok","ok")]});
    expect(e.findings.counts).toMatchObject({unknownState:1,incomplete:0,comparable:1});
    expect(e.impact.affected_resources).toEqual([]);
  });
  it("returns insufficient evidence for non-comparable-only selected states",()=>{
    for(const observations of [[row("a","not_running","ok","ok","ok")],[row("a","unknown","ok","ok","ok")],[row("a","running","unknown","unknown","unknown")]]){
      expect(assessEc2StatusSnapshot({...base(),observations},now)).toMatchObject({kind:"not_scored",findings:{impairedSharePercent:null,counts:{comparable:0}}});
    }
  });
  it("retains measured zero impaired checks distinct from missing evidence",()=>{
    const e=assess({...base(),observations:[row("a","running","ok","ok","ok")]});
    expect(e.decision).toMatchObject({score:0,confidence:1,verdict:"no_impaired_selected_checks_observed"});
    expect(e.onset.detected).toBe(false);
    expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("does not extrapolate a partial declared selection",()=>{
    const e=assess({...base(),selectionState:"partial",observations:[row("a","running","ok","ok","ok")]});
    expect(e.decision).toMatchObject({confidence:1,verdict:"partial_check_observations"});
    expect(e.degraded).toHaveLength(1);
  });
  it("rejects duplicate aliases, invalid states and unrecognized provider fields",()=>{
    const s=base();
    for(const q of [{...s,observations:[s.observations[0],s.observations[0]]},{...s,observations:[{...s.observations[0],systemCheck:"healthy"}]},{...s,observations:[{...s.observations[0],instanceState:"terminated"}]},{...s,observations:[{...s.observations[0],instanceId:"i-secret"}]},{...s,selectionState:"unknown"}]){
      expect(Ec2StatusSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("enforces a bounded nonempty selection",()=>{
    const s=base();
    expect(Ec2StatusSnapshotInput.safeParse({...s,observations:[]}).success).toBe(false);
    expect(Ec2StatusSnapshotInput.safeParse({...s,observations:Array.from({length:25},(_,i)=>row("a"+i,"running","ok","ok","ok"))}).success).toBe(false);
  });
  it("preserves 24 distinct maximum-length aliases and all observed impaired checks",()=>{
    const observations=Array.from({length:24},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),"running","impaired","unknown","unknown"));
    const s={...base(),scopeAlias:"s".repeat(48),observations};
    const e=assess(s);expect(e).toEqual(assess({...s,observations:[...observations].reverse()}));
    expect(e.decision.score).toBe(100);expect(e.impact.affected_resources).toHaveLength(24);
    const checked=prepareQualifiedEnvelope(EC2_STATUS_SNAPSHOT_TOOL,e,Ec2StatusSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_EC2_STATUS_SNAPSHOT "+JSON.stringify({rows:24,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
