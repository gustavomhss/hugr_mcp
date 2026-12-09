import { describe,it,expect } from "vitest";
import { assessBalanceSnapshot, BalanceSnapshotInput, BalanceSnapshotFindings, BALANCE_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const posting=(id:string,kind:"payment"|"refund"|"transfer"|"payout"|"fee"|"adjustment"|"other",grossMinor:number,feeMinor=0,at=110)=>({id,kind,at,grossMinor,feeMinor,netMinor:grossMinor-feeMinor});
const base=()=>({windowStart:100,windowEnd:200,basis:"normalized_total_ledger" as const,currencies:[
  {currency:"usd",state:"complete" as const,openingMinor:1000,closingMinor:1700,entries:[
    posting("payment","payment",1000,100),posting("payout","payout",-150),posting("transfer","transfer",-50),
  ]},
]});
const assess=(s:unknown=base())=>{
  const r=assessBalanceSnapshot(s,now);if(r.kind!=="validated_candidate")throw Error("expected scored snapshot");
  expect(prepareQualifiedEnvelope(BALANCE_SNAPSHOT_TOOL,r.envelope,BalanceSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline balance reconciliation",()=>{
  it("counts each net posting once, including transfers and payouts",()=>{
    const e=assess();expect(e.findings.currencies[0]).toMatchObject({observedNetMinor:700,expectedClosingMinor:1700,residualMinor:0,result:"reconciled"});
    expect(e.decision).toMatchObject({score:100,confidence:1,verdict:"observed_balances_reconcile"});
  });
  it("retains signed residual without inventing loss or cause",()=>{
    const s=base();s.currencies[0]!.closingMinor=1600;
    const e=assess(s);expect(e.findings.currencies[0]).toMatchObject({residualMinor:-100,result:"unreconciled"});
    expect(e.decision).toMatchObject({score:0,verdict:"residual_observed"});
    expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("keeps negative balances and fee reversals exact",()=>{
    const s=base();s.currencies[0]={currency:"usd",state:"complete",openingMinor:-100,closingMinor:-140,entries:[posting("refund","refund",-50,-10)]};
    expect(assess(s).findings.currencies[0]).toMatchObject({observedNetMinor:-40,residualMinor:0});
  });
  it("does not net residuals across currencies",()=>{
    const s=base();s.currencies[0]!.closingMinor=1600;
    const e=assess({...s,currencies:[...s.currencies,{currency:"eur",state:"complete",openingMinor:0,closingMinor:100,entries:[]}]});
    expect(e.findings.currencies.map(c=>[c.currency,c.residualMinor])).toEqual([["eur",100],["usd",-100]]);
    expect(e.decision.score).toBe(0);
  });
  it("preserves partial observations without claiming a complete residual",()=>{
    const s=base();const q={...s,currencies:[...s.currencies,{currency:"eur",state:"partial",openingMinor:0,closingMinor:100,entries:[posting("partial","payment",20)]}]};
    const e=assess(q);
    expect(e.findings.currencies[0]).toMatchObject({currency:"eur",observedNetMinor:20,expectedClosingMinor:null,residualMinor:null,result:"insufficient"});
    expect(e.decision).toMatchObject({score:100,confidence:0.5,verdict:"partial_reconciliation"});
  });
  it("distinguishes unavailable and known empty streams",()=>{
    const s=base();
    const q={...s,currencies:[{currency:"usd",state:"unavailable",openingMinor:0,closingMinor:0,entries:[]}]};
    expect(assessBalanceSnapshot(q,now)).toMatchObject({kind:"not_scored",findings:{currencies:[{observedNetMinor:null,residualMinor:null}]}});
    expect(assess({...q,currencies:[{...q.currencies[0],state:"complete"}]}).findings.currencies[0]).toMatchObject({observedNetMinor:0,residualMinor:0,result:"reconciled"});
  });
  it("does not score absent opening or closing boundaries",()=>{
    const s=base();
    for(const patch of [{openingMinor:null},{closingMinor:null}]){
      expect(assessBalanceSnapshot({...s,currencies:[{...s.currencies[0],...patch}]},now)).toMatchObject({kind:"not_scored",findings:{currencies:[{residualMinor:null}]}});
    }
  });
  it("rejects duplicated posting IDs even across currencies",()=>{
    const s=base();const q={...s,currencies:[...s.currencies,{...s.currencies[0],currency:"eur"}]};
    expect(BalanceSnapshotInput.safeParse(q).success).toBe(false);
    expect(BalanceSnapshotInput.safeParse({...s,currencies:[s.currencies[0],s.currencies[0]]}).success).toBe(false);
  });
  it("requires a half-open time window and exact minor-unit net identity",()=>{
    const s=base(),c=s.currencies[0]!;
    for(const entries of [[posting("out","payment",10,0,200)],[posting("before","payment",10,0,99)],[{...posting("bad","payment",10),netMinor:9}],[posting("fraction","fee",1.5)]]){
      expect(BalanceSnapshotInput.safeParse({...s,currencies:[{...c,entries}]}).success).toBe(false);
    }
    expect(BalanceSnapshotInput.safeParse({...s,windowEnd:100}).success).toBe(false);
    expect(assess({...s,currencies:[{...c,openingMinor:0,closingMinor:10,entries:[posting("first","payment",10,0,100)]}]}).decision.score).toBe(100);
  });
  it("rejects inconsistent unavailable source and excessive postings",()=>{
    const s=base(),c=s.currencies[0]!;
    expect(BalanceSnapshotInput.safeParse({...s,currencies:[{...c,state:"unavailable"}]}).success).toBe(false);
    expect(BalanceSnapshotInput.safeParse({...s,currencies:[{...c,entries:Array.from({length:41},(_,i)=>posting("row-"+i,"payment",1))}]}).success).toBe(false);
  });
  it("is deterministic and bounded at the largest supported posting set",()=>{
    const s=base(),c=s.currencies[0]!;
    const entries=Array.from({length:40},(_,i)=>posting("i"+String(i).padStart(2,"0")+"x".repeat(45),"payment",1_000_000_000_000,0,100+i));
    const q={...s,currencies:[{...c,openingMinor:0,closingMinor:1_000_000_000_000,entries}]};
    const a=assess(q),b=assess({...q,currencies:[{...q.currencies[0],entries:[...entries].reverse()}]});
    expect(a).toEqual(b);
    expect(a.findings.currencies[0]?.observedNetMinor).toBe(40_000_000_000_000);
    console.info("HUGR_STRIPE_BALANCE_SNAPSHOT "+JSON.stringify({rows:40,bytes:Buffer.byteLength(JSON.stringify(a),"utf8"),providerCalls:0}));
  });
});
