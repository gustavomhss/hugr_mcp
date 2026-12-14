// Test-only shared provider pages for source and extracted-package tests.
import assert from "node:assert/strict";
const revenueApiVersion="2026-09-30.endive";
const START=1700000000, END=1700000200, NOW=1700000500;
const base={version:1,kind:"revenue",service:"checkout",environment:"test",accountAlias:"shop",accountId:"acct_TEST",accountWide:true,live:false,currency:"usd",start:START,end:END,apiVersion:revenueApiVersion};
const scope={service:base.service,environment:base.environment,accountAlias:base.accountAlias,selection:"accountWide",live:false,currency:"usd",start:START,end:END,observedAt:NOW};
const manifest=[{customer:"cus_A",subscription:"sub_A",item:"si_A",targetPrice:"price_A",feature:"feat_A",changeAt:START,targetPeriodStart:START,targetPeriodEnd:END,expectedInvoiceFinalizedBy:END,expectedEntitlementAt:END,unitMinor:1000,quantity:2}];
const config=candidate=>({...base,candidate,...(candidate==="REV-06"?{manifest}:candidate==="REV-04"?{policy:{minLostMinor:100,leadSeconds:600,minimumDecidedPerGroup:3,concentrationGapBps:2000}}:candidate==="REV-01"?{policy:{minimumAttemptsPerBrand:20,minimumKnownCoverageBps:9000,thresholdBps:500,minimumRecentExcess:1,maturitySeconds:300}}:{})});
const dispute=(id,charge,amount,status="needs_response")=>({object:"dispute",id,charge,amount,status,currency:"usd",livemode:false,created:START+100,reason:"credit_not_processed",evidence_details:{due_by:NOW+600,past_due:false,has_evidence:false,submission_count:0}});
const rawCharge=(id,pi,created,status="succeeded",brand="visa")=>({object:"charge",id,payment_intent:pi,created,currency:"usd",livemode:false,status,captured:status==="succeeded",amount_captured:status==="succeeded"?10000:0,payment_method_details:{type:"card",card:{brand}},outcome:{network_status:status==="failed"?"declined_by_network":"approved_by_network"}});
const chargeRows=[];
for(const [window,brand,n,d] of [[START-200,"visa",80,0],[START-200,"mastercard",20,5],[START,"visa",20,2],[START,"mastercard",80,20]]){
  for(let k=0;k<n;k++){
    const flagged=window===START&&brand==="visa"&&k<2;
    chargeRows.push(rawCharge("ch_"+chargeRows.length,flagged?"pi_"+k:null,window+k+1,k<d?"failed":"succeeded",brand));
  }
}
chargeRows.sort((a,b)=>b.created-a.created||a.id.localeCompare(b.id));
const flagged=chargeRows.filter(c=>c.payment_intent);
const piRows=Object.fromEntries(flagged.map(c=>{
  const extra=c.payment_intent==="pi_0"?rawCharge("ch_recovered",c.payment_intent,c.created+100):null;
  return [c.payment_intent,{intent:{object:"payment_intent",id:c.payment_intent,created:c.created-1,livemode:false,currency:"usd",status:extra?"succeeded":"requires_payment_method",latest_charge:extra?.id??c.id},attempts:extra?[extra,c]:[c]}];
}));
const portfolio=Array.from({length:6},(_,k)=>dispute("du_"+k,"ch_"+k,[900,200,300,100,200,300][k],k===0||k===3?"lost":"won"));
const warnings=Object.fromEntries(portfolio.map((d,k)=>[d.charge,k<3?[{object:"radar.early_fraud_warning",id:"issfr_"+k,charge:d.charge,created:d.created-600,livemode:false}]:[]]));
function rawRoute(candidate,path,query){
  if(path==="/v1/account")return {object:"account",id:base.accountId};
  if(candidate==="REV-10"){
    if(path==="/v1/disputes")return [dispute("du_A","ch_A",6000)];
    if(path==="/v1/charges/ch_A")return rawCharge("ch_A","pi_A",START-100);
    if(path==="/v1/refunds"){
      assert.equal(query.charge,"ch_A");
      return [{object:"refund",id:"re_A",charge:"ch_A",amount:7000,status:"succeeded",currency:"usd",created:START+20}];
    }
  }
  if(candidate==="REV-01"){
    if(path==="/v1/charges"){
      if(query.payment_intent)return piRows[query.payment_intent].attempts;
      assert.equal(query["created[gte]"],String(START-200));assert.equal(query["created[lt]"],String(END));return chargeRows;
    }
    if(path.startsWith("/v1/payment_intents/"))return piRows[path.split("/").at(-1)].intent;
  }
  if(candidate==="REV-06"){
    if(path==="/v1/prices/price_A")return {object:"price",id:"price_A",livemode:false,currency:"usd",product:"prod_A",type:"recurring",billing_scheme:"per_unit",recurring:{usage_type:"licensed"},unit_amount:1000,unit_amount_decimal:"1000",transform_quantity:null,custom_unit_amount:null};
    if(path==="/v1/products/prod_A/features")return [{object:"product_feature",id:"prodft_A",livemode:false,entitlement_feature:{object:"entitlements.feature",id:"feat_A",livemode:false}}];
    if(path==="/v1/subscriptions"){
      assert.equal(query.customer,"cus_A");assert.equal(query.price,"price_A");assert.equal(query.status,"active");
      return [{object:"subscription",id:"sub_A",livemode:false,customer:"cus_A",status:"active",items:{object:"list",has_more:false,data:[{object:"subscription_item",id:"si_A",subscription:"sub_A",price:{object:"price",id:"price_A",product:"prod_A",livemode:false}}]}}];
    }
    if(path==="/v1/invoices"){
      assert.equal(query.subscription,"sub_A");
      return [{object:"invoice",id:"in_A",livemode:false,currency:"usd",status:"paid",parent:{type:"subscription_details",subscription_details:{subscription:"sub_A"}},status_transitions:{finalized_at:START+50}}];
    }
    if(path==="/v1/invoices/in_A/lines")return [{object:"line_item",id:"il_A",invoice:"in_A",livemode:false,currency:"usd",subtotal:2000,parent:{type:"subscription_item_details",subscription_item_details:{subscription:"sub_A",subscription_item:"si_A",proration:false}},pricing:{type:"price_details",price_details:{price:"price_A"},unit_amount_decimal:"1000"},quantity_decimal:"2",period:{start:START,end:END}}];
    if(path==="/v1/entitlements/active_entitlements"){assert.equal(query.customer,"cus_A");return [];}
  }
  if(candidate==="REV-04"){
    if(path==="/v1/disputes")return portfolio;
    if(path==="/v1/radar/early_fraud_warnings")return warnings[query.charge];
  }
  throw new Error("unexpected simulated path "+path);
}
function page(path,query,rows){
  const limit=Number(query.limit);assert(limit>=1&&limit<=50);
  let from=0;
  if(query.starting_after){from=rows.findIndex(x=>x.id===query.starting_after)+1;assert(from>0);}
  return {object:"list",url:path,data:rows.slice(from,from+limit),has_more:from+limit<rows.length};
}
function mock(candidate,overrides={}){
  const calls=[];
  const body=(path,query)=>{
    const value=rawRoute(candidate,path,query);
    return Array.isArray(value)?page(path,query,value):value;
  };
  const fetchImpl=async (url,init)=>{
    assert.equal(url.origin,"https://api.stripe.com");
    assert.equal(init.method,"GET");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
    assert.equal(init.headers["Stripe-Version"],revenueApiVersion);
    assert(init.headers.authorization.startsWith("Basic "));
    const path=url.pathname,query=Object.fromEntries(url.searchParams);
    calls.push({path,query});
    const overridden=overrides[path];
    const value=overridden?overridden(path,query,body):body(path,query);
    if(value instanceof Response)return value;
    return new Response(JSON.stringify(value),{status:200,headers:{"stripe-version":revenueApiVersion}});
  };
  return {calls,fetchImpl,io:{get:async (path,query={})=>{calls.push({path,query});return {body:overrides[path]?overrides[path](path,query,body):body(path,query)}}}};
}
const alias=(kind,id)=>kind+"_"+id;
const actions={"REV-10":"prepare_refund_record","REV-01":"review_unrecovered","REV-06":"review_entitlement","REV-04":"review_warning_workflow"};

export {config,scope,NOW,manifest,mock,alias,actions};
