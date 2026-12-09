import { describe,it,expect } from "vitest";
import { assessPriceSnapshot, PriceSnapshotInput, PriceSnapshotFindings, PRICE_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const line=()=>({priceId:"price-new",periodStart:200,createdAt:210,currency:"usd",quantity:2,subtotalMinor:2400,basis:"undiscounted_flat_subtotal" as const});
const base=()=>({cutover:200,asOf:300,oldPriceId:"price-old",target:{priceId:"price-new",currency:"usd",unitAmountMinor:1200},items:[
  {id:"item-a",beforePriceId:"price-old",currentPriceId:"price-new",invoice:line()},
  {id:"item-b",beforePriceId:"price-old",currentPriceId:"price-old",invoice:null},
]});
const assess=(s:unknown=base())=>{
  const r=assessPriceSnapshot(s,now);
  if(r.kind!=="validated_candidate")throw Error("expected scored snapshot");
  expect(prepareQualifiedEnvelope(PRICE_SNAPSHOT_TOOL,r.envelope,PriceSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline price migration",()=>{
  it("checks stable baseline/current items and only their eligible invoice line subtotal",()=>{
    const e=assess();
    expect(e.decision).toMatchObject({verdict:"migration_incomplete",score:50,confidence:1});
    expect(e.findings.items).toMatchObject([{id:"item-a",migration:"migrated",invoiceCheck:"matches",expectedSubtotalMinor:2400},{id:"item-b",migration:"still_old",invoiceCheck:"not_supplied"}]);
    expect(e.findings.counts).toEqual({selected:2,assessable:2,migrated:1,invoiceComparable:1,invoiceMatches:1});
  });
  it("does not count a pre-existing target-price item as migrated",()=>{
    const s=base();s.items[1]!.beforePriceId="price-new";s.items[1]!.currentPriceId="price-new";
    const e=assess(s);expect(e.decision).toMatchObject({verdict:"partial_cohort",score:100,confidence:0.5});
    expect(e.findings.items[1]?.migration).toBe("baseline_not_old");
  });
  it("distinguishes a measured zero from an absent migration denominator",()=>{
    const s=base();s.items[0]!.currentPriceId="price-old";
    expect(assess(s).decision.score).toBe(0);
    const q={...s,items:s.items.map(i=>({...i,beforePriceId:null}))};
    const r=assessPriceSnapshot(q,now);
    expect(r).toMatchObject({kind:"not_scored",findings:{migrationPercent:null}});
  });
  it("excludes missing current observations and identifies unexpected prices",()=>{
    const s=base();const q={...s,items:[{...s.items[0]!,currentPriceId:null},{...s.items[1]!,currentPriceId:"price-other"}]};
    const e=assess(q);
    expect(e.decision).toMatchObject({score:0,confidence:0.5,verdict:"partial_cohort"});
    expect(e.findings.items.map(i=>i.migration)).toEqual(["unknown","unexpected_price"]);
  });
  it("reports line mismatches without using invoice total or estimating loss",()=>{
    const s=base();s.items=s.items.slice(0,1);s.items[0]!.invoice!.subtotalMinor=2300;
    const e=assess(s);expect(e.decision).toMatchObject({verdict:"invoice_review_needed",score:100});
    expect(e.findings.items[0]).toMatchObject({invoiceCheck:"amount_mismatch",expectedSubtotalMinor:2400});
    expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("does not compare pre-cutover or unsupported billing lines",()=>{
    for(const patch of [{periodStart:199},{createdAt:199},{basis:"unsupported"}]){
      const s=base();const q={...s,items:[{...s.items[0]!,invoice:{...line(),...patch}}]};
      const e=assess(q);expect(e.findings.counts.invoiceComparable).toBe(0);
      expect(e.findings.items[0]?.expectedSubtotalMinor).toBeNull();
      expect(e.decision.verdict).toBe("observed_price_state_complete");
    }
  });
  it("treats price and currency differences as review conditions not converted amounts",()=>{
    for(const [patch,code] of [[{currency:"eur"},"currency_mismatch"],[{priceId:"price-other"},"price_mismatch"]] as const){
      const s=base();const e=assess({...s,items:[{...s.items[0]!,invoice:{...line(),...patch}}]});
      expect(e.findings.items[0]).toMatchObject({invoiceCheck:code,expectedSubtotalMinor:null});
      expect(e.decision.verdict).toBe("invoice_review_needed");
    }
  });
  it("preserves measured zero-price lines",()=>{
    const s=base();s.items=s.items.slice(0,1);s.target.unitAmountMinor=0;s.items[0]!.invoice!.subtotalMinor=0;
    expect(assess(s).findings.items[0]).toMatchObject({invoiceCheck:"matches",expectedSubtotalMinor:0});
  });
  it("rejects invalid cohort identity, timestamps, and duplicate aliases",()=>{
    const s=base();
    for(const q of [{...s,oldPriceId:s.target.priceId},{...s,cutover:301},{...s,items:[s.items[0],s.items[0]]},
      {...s,items:[{...s.items[0],invoice:{...line(),createdAt:301}}]},
      {...s,items:[{...s.items[0],invoice:{...line(),periodStart:301}}]}]){
      expect(PriceSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects unexpected customer fields, fractional amounts and excessive rows",()=>{
    const s=base();
    expect(PriceSnapshotInput.safeParse({...s,items:[{...s.items[0],customer:"not accepted"}]}).success).toBe(false);
    expect(PriceSnapshotInput.safeParse({...s,target:{...s.target,unitAmountMinor:1.5}}).success).toBe(false);
    expect(PriceSnapshotInput.safeParse({...s,items:Array.from({length:25},(_,i)=>({...s.items[0],id:"row-"+i}))}).success).toBe(false);
  });
  it("is deterministic and stays within the publication budget at the supported bound",()=>{
    const s=base();const old="o".repeat(48),target="n".repeat(48);
    const q={...s,oldPriceId:old,target:{...s.target,priceId:target,unitAmountMinor:1_000_000_000},items:Array.from({length:24},(_,i)=>({
      id:"i"+String(i).padStart(2,"0")+"x".repeat(45),beforePriceId:old,currentPriceId:target,
      invoice:{...line(),priceId:target,quantity:1000,subtotalMinor:1_000_000_000_000},
    }))};
    const a=assess(q);const b=assess({...q,items:[...q.items].reverse()});
    expect(a).toEqual(b);
    expect(a.findings.counts.invoiceMatches).toBe(24);
    console.info("HUGR_STRIPE_PRICE_SNAPSHOT "+JSON.stringify({rows:24,bytes:Buffer.byteLength(JSON.stringify(a),"utf8"),providerCalls:0}));
  });
});
