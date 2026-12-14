// Revenue candidate collectors. Only the host owns connection and selection.
// All provider responses are projected before reaching the decision layer.
import { decide } from "./revenue-decisions.mjs";

export class RevenueCollectionFailure extends Error {
  constructor(code) { super(code); this.code=code; }
}
const fail=code=>{throw new RevenueCollectionFailure(code)};
const check=(v,code="invalid_response")=>{if(!v)fail(code)};
const isObj=v=>v&&typeof v==="object"&&!Array.isArray(v);
const integer=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e12;
const timestamp=v=>Number.isSafeInteger(v)&&v>=0&&v<=4102444799;
const currency=v=>typeof v==="string"&&/^[a-z]{3}$/.test(v);
const native=(v,prefix)=>typeof v==="string"&&new RegExp("^(?:"+prefix+")_[A-Za-z0-9_]{1,120}$").test(v);
const id=(v,prefix)=>{check(native(v,prefix));return v};
const mode=(r,s)=>check(r.livemode===s.live,"scope_mismatch");
const at=(v,lo,hi)=>{check(timestamp(v)&&v>=lo&&v<=hi,"scope_mismatch");return v};
const period=(start,end)=>({"created[gte]":String(start),"created[lt]":String(end)});
const knownBrands=new Set(["amex","cartes_bancaires","diners","discover","eftpos_au","jcb","link","mastercard","unionpay","visa"]);
const openStatuses=new Set(["needs_response","under_review"]);
const inquiryStatuses=new Set(["warning_needs_response","warning_under_review","warning_closed","prevented"]);
const refundStates=new Set(["pending","failed","canceled","requires_action"]);
const errors=new Set(["access_denied","not_configured","rate_limited","timeout","read_limit","upstream_failed","scope_mismatch","missing_required","incomplete_pagination","duplicate_identity","response_too_large","unsupported_api_version","invalid_response","conflicting_evidence"]);
export const failureCode=e=>errors.has(e?.code)?e.code:"invalid_response";

async function get(io,path,query={}){
  const {body}=await io.get(path,query);
  check(isObj(body));return body;
}
async function retrieve(io,path,type,expected,s,checkMode=true){
  const b=await get(io,path);check(b.object===type&&b.id===expected,"scope_mismatch");
  if(checkMode)mode(b,s);return b;
}
// Validate the entire cursor sequence, including bounds and duplicate IDs.
// No prefix is ever promoted to complete evidence.
async function list(io,path,query,type,prefix,max,s,{modeRequired=true}={}){
  check(Number.isInteger(max)&&max>0,"read_limit");
  const rows=[],seen=new Set();let cursor;
  for(;;){
    const limit=Math.min(50,max-rows.length);check(limit>0,"read_limit");
    const page=await get(io,path,{...query,limit:String(limit),...(cursor?{starting_after:cursor}:{})});
    check(page.object==="list"&&page.url===path&&Array.isArray(page.data)&&typeof page.has_more==="boolean"&&page.data.length<=limit);
    check(page.data.length>0||(!cursor&&!page.has_more),"incomplete_pagination");
    for(const row of page.data){
      check(isObj(row)&&row.object===type);
      id(row.id,prefix);check(!seen.has(row.id),"duplicate_identity");
      if(modeRequired)mode(row,s);
      seen.add(row.id);rows.push(row);
    }
    if(!page.has_more)return rows;
    check(rows.length<max,"read_limit");
    cursor=rows.at(-1).id;
  }
}

async function disputeRows(io,s){
  const raw=await list(io,"/v1/disputes",period(s.start,s.end),"dispute","du",15,s);
  for(const d of raw){at(d.created,s.start,s.end-1);check(currency(d.currency)&&integer(d.amount)&&d.amount>0&&typeof d.status==="string");}
  return raw.filter(d=>d.currency===s.currency);
}
async function collect10(io,s,alias){
  const raw=await disputeRows(io,s),disputes=[],charges=[];
  for(const d of raw){
    const formal=openStatuses.has(d.status);
    if(formal)id(d.charge,"ch");
    const e=d.evidence_details;
    if(formal)check(isObj(e)&&typeof e.has_evidence==="boolean"&&typeof e.past_due==="boolean"&&integer(e.submission_count),"missing_required");
    disputes.push({id:alias("du",d.id),charge:formal?alias("ch",d.charge):null,created:d.created,amountMinor:d.amount,currency:d.currency,status:d.status,reason:typeof d.reason==="string"&&/^[a-z_]{1,80}$/.test(d.reason)?d.reason:"unknown",dueBy:e?.due_by??null,pastDue:e?.past_due??null,hasEvidence:e?.has_evidence??null,submissionCount:e?.submission_count??null});
  }
  const selected=[...new Set(raw.filter(d=>openStatuses.has(d.status)).map(d=>d.charge))];
  check(selected.length<=8,"read_limit");
  for(const ch of selected){
    const c=await retrieve(io,"/v1/charges/"+ch,"charge",ch,s);
    at(c.created,0,s.observedAt);check(currency(c.currency)&&integer(c.amount_captured)&&typeof c.captured==="boolean"&&typeof c.status==="string");
    const rows=await list(io,"/v1/refunds",{charge:ch},"refund","re|pyr",32,s,{modeRequired:false});
    const refunds=rows.map(r=>{
      check(r.charge===ch&&r.currency===c.currency,"scope_mismatch");
      if(r.livemode!==undefined)mode(r,s);
      at(r.created,c.created,s.observedAt);check(integer(r.amount));
      return {id:alias("re",r.id),charge:alias("ch",ch),created:r.created,amountMinor:r.amount,currency:r.currency,state:r.status==="succeeded"?"confirmed":refundStates.has(r.status)?r.status:"unknown",failureReason:typeof r.failure_reason==="string"&&/^[a-z_]{1,80}$/.test(r.failure_reason)?r.failure_reason:null};
    });
    charges.push({id:alias("ch",ch),created:c.created,capturedMinor:c.amount_captured,currency:c.currency,status:c.status,captured:c.captured,method:c.payment_method_details?.type==="card"?"card":"other",refundsComplete:true,refunds});
  }
  return {scope:s,disputesComplete:true,disputes,charges};
}

async function collect01(io,s,policy,alias){
  const duration=s.end-s.start,baselineStart=s.start-duration;check(baselineStart>=0,"scope_mismatch");
  const raw=await list(io,"/v1/charges",period(baselineStart,s.end),"charge","ch|py",500,s);
  const groups=new Map(),unknownByWindow={baseline:0,recent:0},excludedNonCardByWindow={baseline:0,recent:0};
  const declines=[];
  for(const c of raw){
    at(c.created,baselineStart,s.end-1);check(currency(c.currency));
    if(c.currency!==s.currency)continue;
    const key=c.created<s.start?"baseline":"recent",method=c.payment_method_details?.type;
    const brand=c.payment_method_details?.card?.brand,network=c.outcome?.network_status;
    // card_present, Link without card detail, and unknown method are not
    // confirmed non-card for purposes of a card coverage denominator.
    if(method&&typeof method==="string"&&!["card","card_present","link"].includes(method)){excludedNonCardByWindow[key]++;continue}
    if(method!=="card"||!knownBrands.has(brand)||!["approved_by_network","declined_by_network"].includes(network)){unknownByWindow[key]++;continue}
    if(!groups.has(brand))groups.set(brand,{brand,baseline:{attempts:0,declines:0},recent:{attempts:0,declines:0}});
    const g=groups.get(brand)[key];g.attempts++;
    if(network==="declined_by_network"){g.declines++;if(key==="recent")declines.push(c);}
  }
  const data={scope:s,policy,baselineStart,recentStart:s.start,duration,networkComplete:true,unknownByWindow,excludedNonCardByWindow,groups:[...groups.values()].sort((a,b)=>a.brand.localeCompare(b.brand))};
  const screen=decide("REV-01",data);
  if(screen.reason!=="missing_recovery_population")return data;
  const flagged=new Set(screen.metrics.flaggedBrands);
  const selected=declines.filter(c=>flagged.has(c.payment_method_details.card.brand));
  try{
    for(const c of selected){check(native(c.id,"ch")&&native(c.payment_intent,"pi")&&c.status==="failed","missing_required");}
    const ids=[...new Set(selected.map(c=>c.payment_intent))];check(ids.length<=15,"read_limit");
    const intents=[];let attempts=0;
    for(const pi of ids){
      const p=await retrieve(io,"/v1/payment_intents/"+pi,"payment_intent",pi,s);
      check(p.currency===s.currency,"scope_mismatch");at(p.created,0,s.observedAt);
      check(typeof p.status==="string");
      if(p.latest_charge!==null&&p.latest_charge!==undefined)id(p.latest_charge,"ch");
      const rows=await list(io,"/v1/charges",{payment_intent:pi},"charge","ch",64-attempts,s);
      attempts+=rows.length;
      const mapped=rows.map(c=>{check(c.payment_intent===pi&&c.currency===s.currency,"scope_mismatch");at(c.created,p.created,s.observedAt);check(typeof c.status==="string");return {id:alias("ch",c.id),intent:alias("pi",pi),created:c.created,status:c.status,currency:c.currency};});
      intents.push({id:alias("pi",pi),created:p.created,currency:p.currency,status:p.status,latestCharge:p.latest_charge?alias("ch",p.latest_charge):null,complete:true,attempts:mapped});
    }
    data.recovery={complete:true,flaggedDeclines:selected.map(c=>({charge:alias("ch",c.id),intent:alias("pi",c.payment_intent),brand:c.payment_method_details.card.brand,created:c.created})),intents};
  }catch(e){data.recovery={complete:false,failure:failureCode(e)}}
  return data;
}

async function collect06(io,s,manifest,alias){
  const target=manifest[0].targetPrice,feature=manifest[0].feature;
  const p=await retrieve(io,"/v1/prices/"+target,"price",target,s);
  check(p.currency===s.currency,"scope_mismatch");id(p.product,"prod");
  const featureRows=await list(io,"/v1/products/"+p.product+"/features",{},"product_feature","prodft",100,s);
  const attachedFeatures=featureRows.map(f=>{check(isObj(f.entitlement_feature)&&f.entitlement_feature.object==="entitlements.feature");mode(f.entitlement_feature,s);return alias("feat",id(f.entitlement_feature.id,"feat"));});
  check(new Set(attachedFeatures).size===attachedFeatures.length,"duplicate_identity");
  const activeSubs=[],lines=[],entitlements=[];let lineCount=0;
  for(const m of manifest){
    const subs=await list(io,"/v1/subscriptions",{price:target,customer:m.customer,status:"active"},"subscription","sub",64,s);
    for(const sub of subs){
      check(sub.customer===m.customer&&sub.status==="active","scope_mismatch");
      check(isObj(sub.items)&&sub.items.object==="list"&&sub.items.has_more===false&&Array.isArray(sub.items.data)&&sub.items.data.length===1,"missing_required");
      const item=sub.items.data[0];check(item.object==="subscription_item"&&item.subscription===sub.id&&isObj(item.price)&&item.price.object==="price"&&item.price.id===target&&item.price.product===p.product,"scope_mismatch");mode(item.price,s);
      activeSubs.push({customer:alias("cus",m.customer),subscription:alias("sub",sub.id),item:alias("si",id(item.id,"si")),price:alias("price",target),product:alias("prod",p.product),status:sub.status});
    }
    const invoices=await list(io,"/v1/invoices",{subscription:m.subscription},"invoice","in",24,s);
    for(const inv of invoices){
      check(inv.currency===s.currency&&inv.parent?.type==="subscription_details"&&inv.parent.subscription_details?.subscription===m.subscription,"scope_mismatch");
      if(["draft","void"].includes(inv.status))continue;
      check(["open","paid","uncollectible"].includes(inv.status));
      const finalized=at(inv.status_transitions?.finalized_at,0,s.observedAt);
      const raw=await list(io,"/v1/invoices/"+inv.id+"/lines",{},"line_item","il",96-lineCount,s);
      lineCount+=raw.length;
      for(const l of raw){
        check(l.invoice===inv.id&&l.currency===s.currency,"scope_mismatch");
        const parent=l.parent;
        check(isObj(parent),"missing_required");
        if(parent.type==="invoice_item_details")continue;
        check(parent.type==="subscription_item_details"&&isObj(parent.subscription_item_details),"missing_required");
        const detail=parent.subscription_item_details;
        check(detail.subscription===m.subscription,"scope_mismatch");
        id(detail.subscription_item,"si");if(detail.subscription_item!==m.item)continue;
        check(typeof detail.proration==="boolean"&&Number.isSafeInteger(l.subtotal)&&Math.abs(l.subtotal)<=1e12,"missing_required");
        const pricing=l.pricing;
        const priceRef=pricing?.type==="price_details"?pricing.price_details?.price:null;
        if(priceRef!=null)id(priceRef,"price");
        lines.push({id:alias("il",l.id),subscription:alias("sub",m.subscription),item:alias("si",m.item),at:finalized,type:detail.proration?"adjustment":"regular",price:priceRef?alias("price",priceRef):null,subtotalMinor:l.subtotal,periodStart:l.period?.start??null,periodEnd:l.period?.end??null,quantityDecimal:l.quantity_decimal??null,unitAmountDecimal:pricing?.unit_amount_decimal??null});
      }
    }
    const entries=await list(io,"/v1/entitlements/active_entitlements",{customer:m.customer},"entitlements.active_entitlement","ent",100,s);
    const features=entries.map(e=>{check(e.customer===undefined||e.customer===m.customer,"scope_mismatch");return alias("feat",id(e.feature,"feat"));});
    entitlements.push({customer:alias("cus",m.customer),features:[...new Set(features)].sort()});
  }
  return {scope:s,manifest:manifest.map(m=>({...m,customer:alias("cus",m.customer),subscription:alias("sub",m.subscription),item:alias("si",m.item),targetPrice:alias("price",m.targetPrice),feature:alias("feat",m.feature)})),invoicesComplete:true,lines,subscriptionsComplete:true,activeSubs,mappingComplete:true,priceProduct:alias("prod",p.product),attachedFeatures,entitlementsComplete:true,entitlements,targetPriceTerms:{id:alias("price",p.id),currency:p.currency,type:p.type??null,billingScheme:p.billing_scheme??null,usageType:p.recurring?.usage_type??null,unitAmountMinor:p.unit_amount??null,unitAmountDecimal:p.unit_amount_decimal??null,transformQuantity:p.transform_quantity===null?null:"unsupported",customUnitAmount:p.custom_unit_amount===null?null:"unsupported"}};
}

async function collect04(io,s,policy,alias){
  const raw=await disputeRows(io,s),cache=new Map(),disputes=[];
  for(const d of raw){
    if(inquiryStatuses.has(d.status)){
      disputes.push({id:alias("du",d.id),charge:null,opened:d.created,amountMinor:d.amount,result:d.status,warnings:[],warningsComplete:true});
      continue;
    }
    const ch=id(d.charge,"ch");
    if(!cache.has(ch)){
      const rows=await list(io,"/v1/radar/early_fraud_warnings",{charge:ch},"radar.early_fraud_warning","issfr",32,s);
      cache.set(ch,rows.map(w=>{check(w.charge===ch,"scope_mismatch");at(w.created,0,s.observedAt);return {id:alias("issfr",w.id),charge:alias("ch",ch),created:w.created};}));
    }
    disputes.push({id:alias("du",d.id),charge:alias("ch",ch),opened:d.created,amountMinor:d.amount,result:d.status,warnings:cache.get(ch),warningsComplete:true});
  }
  return {scope:s,policy,disputesComplete:true,disputes};
}

// Account identity is verified under the very same connection before data reads.
// Its extra request is charged to the same 32-read / 60s transport budget.
export async function collectRevenue(config,scope,io,alias){
  try{
    const account=await get(io,"/v1/account");
    check(account.object==="account"&&account.id===config.accountId,"scope_mismatch");
    switch(config.candidate){
      case "REV-10":return await collect10(io,scope,alias);
      case "REV-01":return await collect01(io,scope,config.policy,alias);
      case "REV-06":return await collect06(io,scope,config.manifest,alias);
      case "REV-04":return await collect04(io,scope,config.policy,alias);
      default:fail("invalid_response");
    }
  }catch(error){return {scope,requiredSource:{status:failureCode(error)}};}
}
