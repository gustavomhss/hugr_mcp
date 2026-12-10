import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessRefundReviewSnapshot,RefundReviewSnapshotInput,RefundReviewSnapshotFindings,REFUND_REVIEW_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
type State="complete"|"partial"|"unavailable";
const row=(alias:string,capturedMinor:number|null,expectedRefundMinor:number|null,observedConfirmedMinor:number|null,observedPendingMinor:number|null,refundState:State="complete")=>({alias,capturedMinor,expectedRefundMinor,observedConfirmedMinor,observedPendingMinor,refundState});
const base=()=>({scopeAlias:"sample",capturedAt:500,currency:"USD",basis:"disjoint_confirmed_and_pending_refunds",selectionState:"complete",cases:[
  row("b",1000,500,500,0),row("a",1000,700,300,400),
]});
const assess=(raw:unknown=base())=>{
  const r=assessRefundReviewSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(REFUND_REVIEW_SNAPSHOT_TOOL,r.envelope,RefundReviewSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline normalized refund accounting evidence",()=>{
  it("does not count pending amounts as confirmed refunds",()=>{
    const e=assess();
    expect(e.findings.cases.map(r=>[r.alias,r.check,r.confirmedDifferenceMinor])).toEqual([["a","confirmed_below_expectation",-400],["b","confirmed_matches_expectation",0]]);
    expect(e.findings).toMatchObject({observedComparableConfirmedMinor:800,observedComparablePendingMinor:400,comparableExpectedMinor:1200,differenceSharePercent:50});
    expect(e.decision).toMatchObject({score:50,confidence:1,verdict:"observed_refund_difference"});
  });
  it("keeps above- and below-expectation cases separate even when net differences cancel",()=>{
    const e=assess({...base(),cases:[row("a",1000,500,600,0),row("b",1000,500,400,0)]});
    expect(e.findings.counts).toMatchObject({matched:0,above:1,below:1,comparable:2});
    expect(e.findings.observedComparableConfirmedMinor).toBe(e.findings.comparableExpectedMinor);
    expect(e.decision.score).toBe(100);
  });
  it("preserves contradictory supplied totals without scoring them",()=>{
    const s=base();s.cases.push(row("c",100,101,0,0),row("d",100,50,80,21));
    const e=assess(s);
    expect(e.findings.cases.slice(2).map(r=>[r.check,r.confirmedDifferenceMinor])).toEqual([["inconsistent_amounts",null],["inconsistent_amounts",null]]);
    expect(e.findings.counts).toMatchObject({selected:4,comparable:2,inconsistent:2,below:1});
    expect(e.decision).toMatchObject({score:50,confidence:0.5,verdict:"partial_refund_review"});
    expect(e.impact.affected_resources).toEqual(["a","c","d"]);
  });
  it("retains partial, unavailable and unknown expectation observations without exact comparisons",()=>{
    const s=base();s.cases.push(row("c",1000,600,700,0,"partial"),row("d",1000,100,null,null,"unavailable"),row("e",null,100,0,0),row("f",1000,null,0,0));
    const e=assess(s);
    expect(e.findings.counts).toMatchObject({selected:6,comparable:2,incomplete:4});
    expect(e.findings.cases.slice(2).every(r=>r.confirmedDifferenceMinor===null)).toBe(true);
    expect(e.findings.observedComparableConfirmedMinor).toBe(800);
  });
  it("distinguishes a measured zero from missing amounts",()=>{
    const e=assess({...base(),cases:[row("a",0,0,0,0),row("b",0,0,null,null,"unavailable")]});
    expect(e.findings.counts).toMatchObject({matched:1,comparable:1,incomplete:1});
    expect(e.findings.observedComparableConfirmedMinor).toBe(0);
    expect(e.decision).toMatchObject({score:0,confidence:0.5});
  });
  it("refuses a score without any comparable case",()=>{
    for(const cases of [[row("a",100,101,0,0)],[row("a",100,50,0,0,"partial")],[row("a",100,0,null,null,"unavailable")]]){
      expect(assessRefundReviewSnapshot({...base(),cases},now)).toMatchObject({kind:"not_scored",findings:{differenceSharePercent:null}});
    }
  });
  it("does not extrapolate partial selections or establish a payment obligation",()=>{
    const e=assess({...base(),selectionState:"partial"});
    expect(e.decision).toMatchObject({confidence:1,verdict:"partial_refund_review"});
    expect(e.impact.estimated_cost_usd).toBeNull();
    expect(e.next_actions.every(a=>a.command===""&&a.api_call===""&&!a.mutating)).toBe(true);
  });
  it("rejects contradictory observation state/amount combinations and invalid minor units",()=>{
    const s=base();
    for(const r of [row("a",100,100,null,0),row("a",100,100,0,null,"partial"),row("a",100,100,0,0,"unavailable"),row("a",100,-1,0,0),row("a",100,50,0,0.1)]){
      expect(RefundReviewSnapshotInput.safeParse({...s,cases:[r]}).success).toBe(false);
    }
  });
  it("rejects incompatible basis, raw provider fields, duplicate aliases, and excessive selection",()=>{
    const s=base();
    for(const q of [{...s,basis:"mixed"},{...s,currency:"usd"},{...s,cases:[s.cases[0],s.cases[0]]},{...s,cases:[{...s.cases[0],chargeId:"unsupported"}]},{...s,cases:[]},{...s,cases:Array.from({length:25},(_,i)=>row("a"+i,100,0,0,0))}]){
      expect(RefundReviewSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("retains 24 maximum-length selected aliases and exact bounded integer totals",()=>{
    const cases=Array.from({length:24},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),1_000_000_000_000,1_000_000_000_000,999_999_999_999,1));
    const s={...base(),scopeAlias:"s".repeat(48),cases};
    const e=assess(s);expect(e).toEqual(assess({...s,cases:[...cases].reverse()}));
    expect(e.findings.comparableExpectedMinor).toBe(24_000_000_000_000);
    expect(e.findings.cases).toHaveLength(24);
    const checked=prepareQualifiedEnvelope(REFUND_REVIEW_SNAPSHOT_TOOL,e,RefundReviewSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_STRIPE_REFUND_SNAPSHOT "+JSON.stringify({rows:24,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
