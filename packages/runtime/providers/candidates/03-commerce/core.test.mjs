import test from "node:test";
import assert from "node:assert/strict";
import {analyze,portable,validateSelection} from "./core.mjs";
import {collectRows,decodeEventExport} from "./reads.mjs";
import {analyticsFixture,paymentFixture,relationshipFixture,gaFixture,portableFixture,local,start,split,end,asOf,ts,event,unit,options} from "./fixtures.mjs";
for(const provider of ["posthog","mixpanel","amplitude"]){
 test(provider+" cohort decision, duplicate and missing instrumentation",()=>{
   const {o,rows}=analyticsFixture(provider);
   validateSelection(o,asOf);
   const a=analyze(provider,o,[...rows,rows[0]],"complete");
   assert.equal(a.duplicates,1);assert.equal(a.missingCompletion,1);assert.equal(a.paidDelta,0.5);
   assert.equal(a.withinMix,0.5);assert.equal(a.decision,"check_instrumentation");
   assert.equal(analyze(provider,o,rows,"partial").paidDelta,null);
   assert.throws(()=>analyze(provider,o,[...rows,event(provider,"e1","b","checkout_started",start+5)],"complete"),/conflicting_evidence/);
 });
}
test("fixed mix separates composition from within-segment movement",()=>{
 const units=[unit("a",["a"],start+1,"paid",1000,"A"),unit("b",["b"],start+1,"paid",1000,"A"),
 unit("c",["c"],start+1,"unpaid",1000,"B"),unit("d",["d"],split+1,"paid",1000,"A"),
 unit("e",["e"],split+1,"unpaid",1000,"B"),unit("f",["f"],split+1,"unpaid",1000,"B")];
 const rows=units.flatMap(u=>[event("posthog","s"+u.alias,u.alias,"checkout_started",u.created),
 ...(u.reference==="paid"?[event("posthog","p"+u.alias,u.alias,"checkout_completed",u.created+1)]:[])]);
 const a=analyze("posthog",options(units.map(u=>({...u,referenceAt:u.created+60})),{followupSeconds:60}),rows,"complete");
 assert.equal(a.withinMix,0);assert.equal(a.decision,"inspect_mix");assert.ok(a.mixDelta<0);
});
for(const provider of ["hubspot","salesforce","intercom","zendesk"]){
 test(provider+" state disagreement and missing/foreign records",()=>{
  const {o,rows}=relationshipFixture(provider);
  const a=analyze(provider,o,rows,"complete");assert.equal(a.paidOpen,1);
  assert.equal(a.wonWithoutPaid,["hubspot","salesforce"].includes(provider)?1:0);
  assert.equal(a.decision,"review_state_disagreement");
  assert.equal(analyze(provider,o,rows.slice(0,1),"complete").decision,"inconclusive");
  assert.throws(()=>analyze(provider,o,[...rows,rows[0]],"complete"),/conflicting_evidence/);
  const foreign=provider==="salesforce"?{...rows[0],Id:"foreign"}:{...rows[0],id:"foreign"};
  assert.throws(()=>analyze(provider,o,[foreign],"complete"),/scope_mismatch/);
 });
}
for(const provider of ["paddle","mercadopago","shopify","abacatepay"]){
 test(provider+" selected attempt/status diagnostic",()=>{
   const {o,rows}=paymentFixture(provider);
   const a=analyze(provider,o,rows,"complete");assert.equal(a.paid,1);
   assert.equal(a.mixed,["paddle","mercadopago"].includes(provider)?1:0);
   assert.equal(a.expiredWithPaid,provider==="abacatepay"?1:0);
   assert.equal(a.recovered,0);
   assert.equal(analyze(provider,o,[],"absent").decision,"inconclusive");
 });
}
test("recovery requires separate timed observation of a terminal failure",()=>{
 const {o,rows}=paymentFixture("mercadopago");
 o.units[0].timeline={failedId:"1",paidId:"2",failedAt:start+2,paidAt:start+4};
 const a=analyze("mercadopago",o,rows,"complete");assert.equal(a.recovered,1);assert.equal(a.decision,"inspect_observed_recovery");
 o.units[0].timeline.paidAt=start+1;
 assert.throws(()=>analyze("mercadopago",o,rows,"complete"),/invalid_config/);
});
test("GA counts are not unique conversions; explicit zero versus missing",()=>{
 const {o,rows}=gaFixture();
 const a=analyze("google_analytics",o,rows,"complete");assert.equal(a.periods[1].eventsCompleted,2);
 assert.equal(a.decision,"review_event_volume_not_conversion");
 assert.equal(analyze("google_analytics",o,[],"complete").periods[0].eventsCompleted,0);
 assert.equal(analyze("google_analytics",o,[],"absent").decision,"inconclusive");
 assert.equal(analyze("google_analytics",o,[],"absent").periods[0].eventsCompleted,null);
 assert.throws(()=>analyze("google_analytics",o,[...rows,rows[0]],"complete"),/conflicting_evidence/);
});
test("portable BRL face value: same independent order universe, not generic gross captures",()=>{
 const s=portableFixture("stripe"),a=portableFixture("abacatepay");
 const sr=portable("stripe",s.o,s.rows,"complete"),ar=portable("abacatepay",a.o,a.rows,"complete");
 assert.deepEqual(sr,ar);assert.equal(sr.value,3500);assert.equal(sr.decision,"comparable");
 s.rows[0].amount_captured=600;
 assert.equal(portable("stripe",s.o,s.rows,"complete").value,null);
 a.rows[0].status="PENDING";a.rows[0].paidAmount=null;
 assert.equal(portable("abacatepay",a.o,a.rows,"complete").value,null);
});
test("portability rejects currency, refunds, wrong scope and absent data",()=>{
 const s=portableFixture("stripe"),a=portableFixture("abacatepay");
 assert.equal(portable("stripe",s.o,[],"absent").value,null);
 s.rows[0].currency="usd";assert.equal(portable("stripe",s.o,s.rows,"complete").value,null);
 s.rows[0].currency="brl";s.rows[0].amount_refunded=1;
 assert.equal(portable("stripe",s.o,s.rows,"complete").value,null);
 a.o.brlAttested=false;assert.equal(portable("abacatepay",a.o,a.rows,"complete").value,null);
 a.o.brlAttested=true;a.rows[0].externalId="other-order";
 assert.equal(portable("abacatepay",a.o,a.rows,"complete").decision,"incompatible_cohort");
 assert.throws(()=>portable("stripe",s.o,[{...s.rows[0],id:"other"}],"complete"),/scope_mismatch/);
});
test("host scope and selected records",async()=>{
 const {o,rows}=analyticsFixture("posthog"),io=local("posthog",o,rows);
 assert.equal((await collectRows("posthog",o,io)).rows.length,rows.length);
 await assert.rejects(()=>collectRows("posthog",o,{...io,scope:"other"}),/scope_mismatch/);
 assert.throws(()=>validateSelection({...o,end:end+1},asOf),/invalid_config/);
 assert.throws(()=>analyze("posthog",o,[{}],"complete"),/invalid_response/);
});
test("PostHog fixed query, capped results and no arbitrary query input",async()=>{
 const {o,rows}=analyticsFixture("posthog");o.source="api";o.project="123";
 let calls=0;
 const io={scope:o.scope,now:o.asOf,provider:"posthog",post:async(path,body)=>{
  calls++;assert.equal(path,"/api/projects/123/query/");assert.ok(body.query.query.includes("LIMIT 1001"));
  assert.ok(!body.query.query.includes("distinct_id"));
  return {results:rows.map(r=>[r.uuid,r.event,r.properties.checkout_id,r.timestamp])};
 }};
 const result=await collectRows("posthog",o,io);assert.equal(calls,1);assert.equal(result.coverage,"complete");
 io.post=async()=>({results:Array.from({length:1001},()=>["e","checkout_started","a",ts(start+2)])});
 assert.equal((await collectRows("posthog",o,io)).coverage,"partial");
});
test("AbacatePay exact selected ID, missing row and unexpected pagination",async()=>{
 const {o,rows}=portableFixture("abacatepay");o.source="api";
 const io={scope:o.scope,now:o.asOf,provider:"abacatepay",get:async(path,query)=>{
  assert.equal(path,"/v2/checkouts/list");assert.equal(query.limit,"2");
  return {success:true,error:null,pagination:{hasMore:false},data:rows.filter(r=>r.id===query.id)};
 }};
 assert.equal((await collectRows("abacatepay",o,io)).rows.length,2);
 io.get=async()=>({success:true,error:null,pagination:{hasMore:false},data:[]});
 assert.equal((await collectRows("abacatepay",o,io)).coverage,"partial");
 io.get=async()=>({success:true,error:null,pagination:{hasMore:true},data:[]});
 await assert.rejects(()=>collectRows("abacatepay",o,io),/incomplete_evidence/);
});
test("GA paginated response terminates on rowCount and thresholding is partial",async()=>{
 const {o,rows}=gaFixture();o.source="api";let i=0;
 const base={dimensionHeaders:[{name:"date"},{name:"eventName"}],metricHeaders:[{name:"eventCount"}],rowCount:4,metadata:{subjectToThresholding:false}};
 const io={scope:o.scope,now:o.asOf,provider:"google_analytics",post:async(path,b)=>{
  assert.equal(path,"/v1beta/properties/123:runReport");assert.equal(b.offset,String(i*2));
  return {...base,rows:rows.slice(i*2,++i*2)};
 }};
 assert.equal((await collectRows("google_analytics",o,io)).rows.length,4);
 io.post=async()=>({...base,rows:rows.slice(0,2),metadata:{subjectToThresholding:true}});
 assert.equal((await collectRows("google_analytics",o,io)).coverage,"partial");
});

test("equal-age cutoff rejects unequal reference maturity and excludes late completion",()=>{
 const {o,rows}=analyticsFixture("posthog");
 rows.push(event("posthog","late","d","checkout_completed",o.units[3].referenceAt));
 assert.equal(analyze("posthog",o,rows,"complete").missingCompletion,1);
 o.units[0].referenceAt+=1;
 assert.throws(()=>analyze("posthog",o,rows,"complete"),/invalid_config/);
});

test("Mixpanel API export fixed selected scope, timestamp unit, sanitized JSONL and limit",async()=>{
 const {o,rows}=analyticsFixture("mixpanel");o.source="api";o.project="123";o.utcAttested=true;
 const io={scope:o.scope,now:o.asOf,provider:"mixpanel",getText:async(path,q)=>{
  assert.equal(path,"/api/2.0/export");
  assert.equal(q.project_id,"123");assert.equal(q.time_in_ms,"false");
  assert.equal(q.limit,"1001");assert.ok(q.where.includes('properties["checkout_id"] == "a"'));
  return rows.map(r=>JSON.stringify({...r,properties:{...r.properties,irrelevant:"private fixture"}})).join("\n");
 }};
 const r=await collectRows("mixpanel",o,io);
 assert.equal(r.coverage,"complete");assert.deepEqual(r.rows,rows);
 io.getText=async()=>JSON.stringify({...rows[0],properties:{...rows[0].properties,checkout_id:"foreign"}});
 await assert.rejects(()=>collectRows("mixpanel",o,io),/scope_mismatch/);
 io.getText=async()=>Array.from({length:1001},()=>JSON.stringify(rows[0])).join("\n");
 assert.equal((await collectRows("mixpanel",o,io)).coverage,"partial");
});
test("Amplitude selected JSONL export and incomplete upload coverage",async()=>{
 const {o,rows}=analyticsFixture("amplitude");
 const io=local("amplitude",o,rows);
 delete io.snapshot.rows;
 io.snapshot.jsonl=rows.map(r=>JSON.stringify({...r,device_id:"private fixture"})).join("\n");
 io.snapshot.coverage="partial";
 const r=await collectRows("amplitude",o,io);
 assert.deepEqual(r.rows,rows);assert.equal(r.coverage,"partial");
 assert.equal(analyze("amplitude",o,r.rows,r.coverage).paidDelta,null);
 io.snapshot.jsonl="{";
 await assert.rejects(()=>collectRows("amplitude",o,io),/invalid_response/);
});
test("support accepts metadata only; ticket content fails closed",async()=>{
 for(const p of ["intercom","zendesk"]){
  const {o,rows}=relationshipFixture(p);
  const io=local(p,o,rows);
  assert.equal((await collectRows(p,o,io)).coverage,"complete");
  io.snapshot.rows=[{...rows[0],description:"private fixture"}];
  await assert.rejects(()=>collectRows(p,o,io),/invalid_response/);
 }
});
test("export input has a hard byte budget",()=>{
 const {o}=analyticsFixture("mixpanel");
 assert.throws(()=>decodeEventExport("mixpanel","x".repeat(2097153),o),/invalid_response/);
});

test("Paddle pending attempt cannot be called a terminal failure",()=>{
 const {o,rows}=paymentFixture("paddle");
 rows[2].payments.push({payment_attempt_id:"retry",status:"action_required",created_at:ts(split+3),captured_at:null});
 const r=analyze("paddle",o,rows,"complete");
 assert.equal(r.failedOnly,0);assert.equal(r.pending,1);
 rows[2].payments[1].status="unknown";
 assert.equal(analyze("paddle",o,rows,"complete").decision,"inconclusive");
});
for(const provider of ["hubspot","salesforce","paddle","mercadopago","shopify","stripe"]){
 test(provider+" selected API read request and returned-ID refusal",async()=>{
   const f=provider==="stripe"?portableFixture(provider):["hubspot","salesforce"].includes(provider)?relationshipFixture(provider):paymentFixture(provider);
   const {o,rows}=f;o.source="api";
   if(provider==="paddle"){
    rows.forEach((r,i)=>{const id="txn_"+String(i+1).padStart(26,"0");o.units.forEach(u=>u.ids=u.ids.map(x=>x===r.id?id:x));r.id=id;});
   }
   if(provider==="salesforce"){
    rows.forEach((r,i)=>{const id=String(i+1).padStart(18,"0");o.units.forEach(u=>u.ids=u.ids.map(x=>x===r.Id?id:x));r.Id=id;});
   }
   const idOf=r=>String(provider==="salesforce"?r.Id:r.id);
   const pathFor={
    hubspot:id=>"/crm/v3/objects/deals/"+id,salesforce:id=>"/services/data/v65.0/sobjects/Opportunity/"+id,
    paddle:id=>"/transactions/"+id,mercadopago:id=>"/v1/payments/"+id,stripe:id=>"/v1/charges/"+id
   };
   let calls=0,wrong=false;
   const io={provider,scope:o.scope,now:o.asOf,live:o.live,
    get:async(path,q)=>{
      const r=rows[calls++];assert.equal(path,pathFor[provider](idOf(r)));
      if(provider==="hubspot")assert.equal(q.properties,"dealstage");
      if(provider==="salesforce")assert.equal(q.fields,"Id,IsClosed,IsWon");
      const data=wrong?{...r,[provider==="salesforce"?"Id":"id"]:"wrong"}:r;
      return provider==="paddle"?{data}:data;
    },
    post:async(path,b)=>{
      assert.equal(path,"/admin/api/2026-10/graphql.json");
      assert.equal(b.variables.id,idOf(rows[calls]));
      assert.ok(b.query.includes("displayFinancialStatus"));
      return {data:{order:wrong?{...rows[calls++],id:"wrong"}:rows[calls++]}};
    }};
   const actual=await collectRows(provider,o,io);
   assert.equal(actual.coverage,"complete");assert.deepEqual(actual.rows,rows);
   calls=0;wrong=true;
   await assert.rejects(()=>collectRows(provider,o,io),/scope_mismatch/);
 });
}
