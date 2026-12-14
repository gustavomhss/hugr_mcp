// Entirely synthetic. No real customer, account, credential, or ticket text.
export const start=1700000000, split=start+60, end=start+120, asOf=end+60;
export const ts=t=>new Date(t*1000).toISOString();
export const unit=(alias,ids,created=start+1,reference="paid",expectedMinor=1000,segment="web")=>({alias,ids,created,reference,expectedMinor,segment});
export const options=(units,more={})=>({scope:"synthetic-shop",start,split,end,asOf,units,source:"local",live:false,coverageAttested:true,...more});
export const local=(provider,o,rows,coverage="complete")=>({provider,scope:o.scope,now:o.asOf,snapshot:{provider,scope:o.scope,asOf:o.asOf,coverage,rows}});
export const event=(provider,id,key,name,at)=>{
 if(provider==="posthog")return {uuid:id,event:name,properties:{checkout_id:key},timestamp:ts(at)};
 if(provider==="mixpanel")return {event:name,properties:{$insert_id:id,checkout_id:key,time:at}};
 if(provider==="amplitude")return {uuid:id,event_type:name,event_properties:{checkout_id:key},event_time:ts(at)};
 throw Error("fixture");
};
export function analyticsFixture(provider){
 const units=[unit("A",["a"]),unit("B",["b"],start+2,"unpaid"),unit("C",["c"],split+1),
 unit("D",["d"],split+2,"paid")];
 const rows=[event(provider,"e1","a","checkout_started",start+2),event(provider,"e2","a","checkout_completed",start+3),
 event(provider,"e3","b","checkout_started",start+3),event(provider,"e4","c","checkout_started",split+2),
 event(provider,"e5","c","checkout_completed",split+3),event(provider,"e6","d","checkout_started",split+4)];
 return {o:options(units.map(u=>({...u,referenceAt:u.created+60})),{followupSeconds:60}),rows};
}
export function paymentFixture(provider){
 const o=options([unit("A",["first","second"]),unit("B",["third"],split+1,"unpaid")]);
 if(provider==="paddle")return {o,rows:[
 {id:"first",payments:[{payment_attempt_id:"t1",status:"error",created_at:ts(start+2),captured_at:null}]},
 {id:"second",payments:[{payment_attempt_id:"t2",status:"captured",created_at:ts(start+3),captured_at:ts(start+4)}]},
 {id:"third",payments:[{payment_attempt_id:"t3",status:"error",created_at:ts(split+2),captured_at:null}]}]};
 if(provider==="mercadopago"){o.units[0].ids=["1","2"];o.units[1].ids=["3"];return {o,rows:[
 {id:1,status:"rejected",date_created:ts(start+2),live_mode:false},
 {id:2,status:"approved",date_created:ts(start+3),date_approved:ts(start+4),live_mode:false},
 {id:3,status:"rejected",date_created:ts(split+2),live_mode:false}]};}
 if(provider==="shopify"){o.units[0].ids=["gid://shopify/Order/1","gid://shopify/Order/2"];o.units[1].ids=["gid://shopify/Order/3"];return {o,rows:[
 {id:o.units[0].ids[0],displayFinancialStatus:"PENDING"},{id:o.units[0].ids[1],displayFinancialStatus:"PAID"},
 {id:o.units[1].ids[0],displayFinancialStatus:"REFUNDED"}]};}
 if(provider==="abacatepay")return {o,rows:[
 {id:"first",status:"EXPIRED",devMode:true,createdAt:ts(start+1),paidAmount:null},
 {id:"second",status:"PAID",devMode:true,createdAt:ts(start+3),paidAmount:1000},
 {id:"third",status:"PENDING",devMode:true,createdAt:ts(split+2),paidAmount:null}]};
 throw Error("fixture");
}
export function relationshipFixture(provider){
 const o=options([unit("A",["1"]),unit("B",["2"],split+1,"unpaid")],{stageMap:{stage_active:"open",stage_won:"won"}});
 const rows=provider==="hubspot"?[{id:"1",properties:{dealstage:"stage_active"}},{id:"2",properties:{dealstage:"stage_won"}}]:
 provider==="salesforce"?[{Id:"1",IsClosed:false,IsWon:false},{Id:"2",IsClosed:true,IsWon:true}]:
 provider==="intercom"?[{id:"1",state:"open"},{id:"2",state:"closed"}]:
 [{id:1,status:"pending"},{id:2,status:"solved"}];
 return {o,rows};
}
export function gaFixture(){
 const a=start-start%86400, b=a+86400,c=b+86400;
 const o=options([unit("A",["1"],a+1),unit("B",["2"],b+1)],{start:a,split:b,end:c,asOf:c+60,utcAttested:true,project:"123"});
 const row=(at,event,n)=>({dimensionValues:[{value:ts(at).slice(0,10).replaceAll("-","")},{value:event}],metricValues:[{value:String(n)}]});
 return {o,rows:[row(a,"checkout_started",2),row(a,"checkout_completed",1),row(b,"checkout_started",3),row(b,"checkout_completed",2)]};
}
export function portableFixture(provider){
 const ids=provider==="stripe"?["ch_A","ch_B"]:["bill_A","bill_B"];
 const units=[unit("order-A",[ids[0]],start+1,"paid",1200),unit("order-B",[ids[1]],split+1,"paid",2300)];
 const o=options(units,{brlAttested:true,oneTimeAttested:true,noAdjustmentsAttested:true});
 const rows=units.map(u=>provider==="stripe"?
 {id:u.ids[0],object:"charge",created:u.created,livemode:false,status:"succeeded",currency:"brl",amount:u.expectedMinor,
 amount_captured:u.expectedMinor,amount_refunded:0,paid:true,captured:true,disputed:false,metadata:{order_alias:u.alias}}:
 {id:u.ids[0],externalId:u.alias,createdAt:ts(u.created),devMode:true,status:"PAID",amount:u.expectedMinor,
 paidAmount:u.expectedMinor,customerFee:null});
 return {o,rows};
}
