import assert from "node:assert/strict";
import { test } from "node:test";
import { investigateRevenue, revenuePlan, revenueNames, revenueApiVersion } from "./revenue.mjs";
import { collectRevenue } from "./revenue-collector.mjs";
import { decide } from "./revenue-decisions.mjs";

import { config, scope, NOW, manifest, mock, alias, actions } from "../test/revenue-fixtures.mjs";

for(const [candidate,action] of Object.entries(actions)){
  test(candidate+" direct collector with mock API pagination",async()=>{
    const m=mock(candidate);
    const input=await collectRevenue(config(candidate),scope,m.io,alias);
    const answer=decide(candidate,input);
    assert.equal(answer.state,"observed");assert.equal(answer.action,action);
    assert(m.calls.length<=32);assert.equal(m.calls[0].path,"/v1/account");
    if(candidate==="REV-01"){assert.equal(answer.metrics.recentAtBaselineWeights,0.13);assert.equal(answer.queue.recovered,1);assert.equal(answer.queue.failedOnly,1);assert.equal(m.calls.filter(x=>x.path==="/v1/charges"&&!x.query.payment_intent).length,4);}
  });
  test(candidate+" actual transport, host plan and MCP observation",async()=>{
    const m=mock(candidate);const c=config(candidate);
    const plan=revenuePlan(c);assert.equal(plan.providerAccess,"not_checked");assert.equal(plan.questions[0].name,revenueNames[candidate]);
    const registry=await investigateRevenue(c,{fetchImpl:m.fetchImpl,env:{STRIPE_SECRET_KEY:"synthetic_read_only"},clock:()=>NOW*1000});
    assert.deepEqual([...registry.keys()],[revenueNames[candidate]]);
    const tool=registry.get(revenueNames[candidate]);
    assert.equal(tool.descriptor.annotations.readOnlyHint,true);
    const report=await tool.invoke({},new AbortController().signal);
    assert(!report.isError,JSON.stringify(report));
    assert.deepEqual(JSON.parse(report.content[0].text),report.structuredContent);
    const f=report.structuredContent.findings;
    assert.equal(f.answer.action,action);assert.equal(f.coverage,"complete");assert.equal(f.causality,"not_established");
    assert.equal(f.evidence.readCount,m.calls.length);assert.equal(f.evidence.accountVerified,true);
    assert(!JSON.stringify(report).includes("synthetic_read_only"));
    assert(!JSON.stringify(report).includes("acct_TEST"));
    const invalid=await tool.invoke({accountId:"acct_OTHER"},new AbortController().signal);
    assert.equal(JSON.parse(invalid.content[0].text).error,"invalid_arguments");
  });
}
test("account mismatch stops before financial reads",async()=>{
  const m=mock("REV-10",{"/v1/account":()=>({object:"account",id:"acct_OTHER"})});
  const registry=await investigateRevenue(config("REV-10"),{fetchImpl:m.fetchImpl,env:{STRIPE_SECRET_KEY:"synthetic"},clock:()=>NOW*1000});
  const report=await registry.get(revenueNames["REV-10"]).invoke({},new AbortController().signal);
  assert.equal(report.structuredContent.findings.answer.reason,"scope_mismatch");assert.equal(m.calls.length,1);
});
test("API version mismatch fails closed",async()=>{
  const registry=await investigateRevenue(config("REV-10"),{fetchImpl:async()=>new Response(JSON.stringify({object:"account",id:"acct_TEST"}),{headers:{"stripe-version":"wrong"}}),env:{STRIPE_SECRET_KEY:"synthetic"},clock:()=>NOW*1000});
  const report=await registry.get(revenueNames["REV-10"]).invoke({},new AbortController().signal);
  assert.equal(report.structuredContent.findings.answer.reason,"unsupported_api_version");
});
test("429 is an unavailable refund source, never zero",async()=>{
  const m=mock("REV-10",{"/v1/refunds":()=>new Response("{}",{status:429})});
  const registry=await investigateRevenue(config("REV-10"),{fetchImpl:m.fetchImpl,env:{STRIPE_SECRET_KEY:"synthetic"},clock:()=>NOW*1000});
  const report=await registry.get(revenueNames["REV-10"]).invoke({},new AbortController().signal);
  assert.equal(report.structuredContent.findings.answer.reason,"rate_limited");assert.equal(report.structuredContent.findings.answer.action,null);
});
test("repeated cursor identity rejects partial financial collection",async()=>{
  const repeatedRefund=()=>({object:"list",url:"/v1/refunds",data:[{object:"refund",id:"re_A",charge:"ch_A",amount:7000,status:"succeeded",currency:"usd",created:scope.start+20}],has_more:true});
  const m=mock("REV-10",{"/v1/refunds":repeatedRefund});
  const answer=decide("REV-10",await collectRevenue(config("REV-10"),scope,m.io,alias));
  assert.equal(answer.reason,"duplicate_identity");assert.equal(answer.action,null);
  assert.deepEqual(m.calls.filter(c=>c.path==="/v1/refunds").map(c=>c.query.starting_after),[undefined,"re_A"]);
  const transport=mock("REV-10",{"/v1/refunds":repeatedRefund});
  const registry=await investigateRevenue(config("REV-10"),{fetchImpl:transport.fetchImpl,env:{STRIPE_SECRET_KEY:"synthetic"},clock:()=>NOW*1000});
  const report=await registry.get(revenueNames["REV-10"]).invoke({},new AbortController().signal);
  const findings=report.structuredContent.findings;
  assert.equal(findings.coverage,"partial");assert.equal(findings.answer.reason,"duplicate_identity");assert.equal(findings.answer.action,null);
  assert.deepEqual(transport.calls.filter(c=>c.path==="/v1/refunds").map(c=>c.query.starting_after),[undefined,"re_A"]);
});
test("snapshot expiry prevents cached deadline recommendations",async()=>{
  let clock=NOW;const m=mock("REV-10");
  const registry=await investigateRevenue(config("REV-10"),{fetchImpl:m.fetchImpl,env:{STRIPE_SECRET_KEY:"synthetic"},clock:()=>clock*1000});
  clock+=300;const report=await registry.get(revenueNames["REV-10"]).invoke({},new AbortController().signal);
  assert.equal(JSON.parse(report.content[0].text).error,"snapshot_expired");
});
test("host rejects mixed modes and unapproved config fields before network",()=>{
  assert.throws(()=>revenuePlan({...config("REV-10"),live:true}));
  assert.throws(()=>revenuePlan({...config("REV-10"),endpoint:"https://example.invalid"}));
  assert.throws(()=>revenuePlan({...config("REV-06"),manifest:[...manifest,{...manifest[0],targetPrice:"price_B"}]}));
});
