import test from "node:test";
import assert from "node:assert/strict";
import {collectors,makeCandidateIO} from "./index.mjs";
import {cases,config,start,end,dayEnd,scope,matrix} from "./fixtures.mjs";
import {compareWitness} from "./analysis.mjs";
import {collectTask,bindTask} from "../../tasks/bind.mjs";
import {createLocalServer} from "../../../src/server.ts";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {InMemoryTransport} from "@modelcontextprotocol/sdk/inMemory.js";
const getEntry=name=>collectors["04-observability/"+name];
const origins={datadog:"https://api.datadoghq.com",newrelic:"https://api.newrelic.com",honeycomb:"https://api.honeycomb.io",openai:"https://api.openai.com",anthropic:"https://api.anthropic.com",openrouter:"https://openrouter.ai"};
function mock(name,fixture,override={}) {
  let n=0;const calls=[];
  const io=makeCandidateIO({provider:name,scope,origin:origins[name]??"https://fixture.invalid",localEvidence:fixture.local,now:dayEnd+60,
    fetchImpl:async(url,opts)=>{
      const expected=fixture.requests[n++];assert.ok(expected,"unexpected request");
      assert.equal(opts.method,expected[0]);assert.equal(url.pathname,expected[1]);
      assert.equal(opts.redirect,"error");assert.equal(opts.credentials,"omit");
      calls.push({url:String(url),body:opts.body});
      return Response.json(expected[2]);
    },...override});
  return {io,calls,done:()=>assert.equal(n,fixture.requests.length)};
}
for(const [name,fixture] of Object.entries(cases)) {
  test(name+": fixture, strict contracts, binder",async()=>{
    const entry=getEntry(name);const m=mock(name,fixture);
    assert.equal(entry.config.safeParse({...fixture.config,query:"not allowed"}).success,false);
    const data=await collectTask({id:"04-observability/"+name,entry,kind:entry.kind,options:fixture.config,connection:{}},m.io);
    assert.equal(data.answer.decision,fixture.decision);assert.equal(entry.answer.safeParse(data.answer).success,true);
    assert.equal(entry.answer.safeParse({...data.answer,raw:"not allowed"}).success,false);
    assert.equal(data.sourceSha256.length,64);m.done();
    const tool=bindTask("04-observability/"+name,entry,data);
    const result=await tool.invoke({},new AbortController().signal);
    assert.notEqual(result.isError,true);
    assert.equal(result.structuredContent.findings.answer.decision,fixture.decision);
    assert.throws(()=>bindTask("04-observability/"+name,entry,{...data,answer:{...data.answer,raw:"not allowed"}}),/invalid_observation/);
    if(name==="loki"){assert.equal(data.answer.coverage,"partial");assert.match(m.calls[0].url,/count_over_time/);}
    if(name==="newrelic"){assert.equal(data.answer.coverage,"partial");assert.match(m.calls[0].body,new RegExp(String(start*1000)));}
    if(name==="anthropic"){assert.equal(data.answer.rows[0].input,100);assert.equal(data.answer.unattributedReportedUSD,1.25);assert.equal(data.answer.costCoverage,"partial");}
    if(name==="openai"){assert.equal(data.answer.unattributedReportedUSD,2);assert.equal(data.answer.rows[0].cacheRead,20);}
    if(name==="openrouter"){assert.equal(data.answer.duplicates,1);assert.equal(data.answer.rows[0].byok,true);}
    if(name==="langfuse"){assert.equal(data.answer.distinctTraces,1);assert.equal(data.answer.duplicates,1);assert.match(m.calls[1].url,/cursor=fixture-next/);assert.match(decodeURIComponent(m.calls[0].url),/fields=core,usage,model/);}
  });
}
test("Prometheus to Grafana: collect, compare, then refuse different unit",async()=>{
  const a=await getEntry("prometheus").collect(config,mock("prometheus",{requests:[["GET","/api/v1/query_range",matrix([0.25,0.25,0.25])]]}).io);
  const next={...config,start:end,end:end+180,datasource:"prom"};
  const f={requests:[cases.grafana.requests[0],["GET","/api/datasources/proxy/uid/prom/api/v1/query_range",matrix([0.5,0.5,0.5],{from:end})]]};
  const b=await getEntry("grafana").collect(next,mock("grafana",f).io);
  const contract=x=>({capability:"observability.latency.fresh_gauge.mean.v1",unit:x.unit,grain:String(x.step),timeBasis:"evaluation_utc",aggregation:x.aggregation,scope:x.scope,currency:null});
  const observation=x=>({window:x.window,coverage:x.coverage,value:x.bins.reduce((s,v)=>s+v.value,0)/x.bins.length});
  assert.equal(compareWitness(contract(a),contract(b),observation(a),observation(b)).delta,0.25);
  assert.equal(compareWitness(contract(a),{...contract(b),unit:"ms"},observation(a),observation(b)).state,"refused");
  assert.equal(compareWitness(contract(a),contract(b),observation(a),{...observation(b),window:[end+60,end+240]}).reason,"incompatible_window");
});
test("partial observations and scope mismatch",async()=>{
  const f={requests:[["GET","/api/v1/query_range",matrix([0.4])]]};
  assert.equal((await getEntry("prometheus").collect(config,mock("prometheus",f).io)).coverage,"partial");
  const wrong=matrix();wrong.data.result[0].metric.service="other";
  await assert.rejects(getEntry("prometheus").collect(config,mock("prometheus",{requests:[["GET","/api/v1/query_range",wrong]]}).io),/scope_mismatch/);
  await assert.rejects(getEntry("prometheus").collect(config,mock("prometheus",f,{scope:"other"}).io),/scope_mismatch/);
});
test("cursor cycle fails closed",async()=>{
  const page={data:[],meta:{cursor:"repeat"}};
  const f={requests:[["GET","/api/public/v2/observations",page],["GET","/api/public/v2/observations",page]]};
  await assert.rejects(getEntry("langfuse").collect(cases.langfuse.config,mock("langfuse",f).io),/invalid_pagination/);
});
test("local OTLP rejects cumulative and mixed evidence",async()=>{
  const f=structuredClone(cases.opentelemetry);f.local.resourceMetrics[0].scopeMetrics[0].metrics[0].histogram.aggregationTemporality=2;
  await assert.rejects(getEntry("opentelemetry").collect(config,mock("opentelemetry",f).io),/incompatible_contract/);
});
test("transport failure semantics and bounded response",async()=>{
  for(const [status,code] of [[401,"access_denied"],[403,"access_denied"],[429,"rate_limited"],[404,"not_found"],[500,"upstream_failed"]]){
    const m=mock("prometheus",{requests:[]},{fetchImpl:async()=>new Response("synthetic",{status})});
    await assert.rejects(m.io.get("/api/v1/query_range"),new RegExp(code));
  }
  const bad=mock("prometheus",{requests:[]},{fetchImpl:async()=>new Response("not json")});
  await assert.rejects(bad.io.get("/api/v1/query_range"),/invalid_response/);
  const large=mock("prometheus",{requests:[]},{fetchImpl:async()=>new Response("x".repeat(1024*1024+1))});
  await assert.rejects(large.io.get("/api/v1/query_range"),/response_too_large/);
  await assert.rejects(large.io.get("/api/v1/other"),/invalid_request/);
  const timeout=mock("prometheus",{requests:[]},{requestTimeoutMs:1,fetchImpl:async(_u,{signal})=>{await new Promise(resolve=>setTimeout(resolve,20));signal.throwIfAborted();}});
  await assert.rejects(timeout.io.get("/api/v1/query_range"),/timeout/);
});
test("local cost per work is a twelfth isolated candidate",async()=>{
  const make=(s,work,cost)=>({scope,start:s,end:s+180,work,workComplete:true,costComplete:true,ledgerId:"invoice",
    rows:[{scope,start:s,end:s+180,layer:"provider",kind:"cost",id:"invoice",unit:"USD",value:cost,billed:true}]});
  const entry=getEntry("ai_cost_per_work");
  const o={...config,start:end,end:end+180,before:make(start,10,20),after:make(end,20,60)};
  const data=await collectTask({id:"04-observability/ai_cost_per_work",entry,kind:"local",options:o,connection:{}},makeCandidateIO({provider:"ai_cost_per_work",scope,now:dayEnd}));
  assert.equal(data.answer.change.delta,1);
  assert.equal(data.answer.change.volumeOnly,20);
  assert.ok(bindTask("04-observability/ai_cost_per_work",entry,data));
});
test("isolated MCP server exposes bound snapshot, not upstream selectors",async()=>{
  const entry=getEntry("prometheus");const data=await collectTask({id:"04-observability/prometheus",entry,kind:"direct",options:config,connection:{}},mock("prometheus",cases.prometheus).io);
  const tool=bindTask("04-observability/prometheus",entry,data);
  const server=createLocalServer(new Map([[entry.name,tool]]));
  const client=new Client({name:"observability-fixture",version:"1.0.0"});
  const [ct,st]=InMemoryTransport.createLinkedPair();
  try {
    await server.connect(st);await client.connect(ct);
    const listed=await client.listTools();assert.deepEqual(listed.tools.map(t=>t.name),[entry.name]);
    const result=await client.callTool({name:entry.name,arguments:{}});
    assert.equal(result.structuredContent.findings.answer.decision,"observed_sustained");
    const rejected=await client.callTool({name:entry.name,arguments:{query:"not allowed"}});
    assert.equal(rejected.isError,true);
  } finally {await client.close();await server.close();}
});
test("Datadog gap is not filled and Honeycomb failed or altered query is refused",async()=>{
  const dd=structuredClone(cases.datadog);
  dd.requests[0][2].series[0].pointlist[1][1]=null;
  const m=mock("datadog",dd);
  const result=await getEntry("datadog").collect(dd.config,m.io);
  assert.match(decodeURIComponent(m.calls[0].url),/\.fill\(null\)/);
  assert.equal(result.coverage,"partial");
  assert.equal(result.decision,"inconclusive");
  const failed=structuredClone(cases.honeycomb);
  failed.requests[0][2]={id:"result",complete:true,error:"synthetic failure"};
  await assert.rejects(getEntry("honeycomb").collect(failed.config,mock("honeycomb",failed).io),/upstream_failed/);
  const altered=structuredClone(cases.honeycomb);
  altered.requests[0][2].query.calculated_fields=[{name:"duration_ms",expression:"0"}];
  await assert.rejects(getEntry("honeycomb").collect(altered.config,mock("honeycomb",altered).io),/scope_mismatch/);
});
