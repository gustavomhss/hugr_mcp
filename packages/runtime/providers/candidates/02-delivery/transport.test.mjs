import test from "node:test";
import assert from "node:assert/strict";
import { createIO } from "./transport.mjs";

const path="/repos/demo/app/deployments/10/statuses";
const fake="synthetic-only-not-a-credential";
const make=(fetchImpl,extra={})=>createIO("github",{token:fake},{fetchImpl,...extra});
const response=body=>new Response(JSON.stringify(body),{headers:{"content-type":"application/json"}});
test("read-only bounded GitHub request and no redirect",async()=>{
 const calls=[];const io=make(async(url,init)=>{calls.push([url.href,init]);return response([])});
 await io.get(path,{page:"1",per_page:"20"});
 assert.equal(calls[0][0],"https://api.github.com"+path+"?page=1&per_page=20");
 assert.equal(calls[0][1].method,"GET");assert.equal(calls[0][1].redirect,"error");
 assert.equal(calls[0][1].credentials,"omit");
 assert.throws(()=>io.get("/repos/demo/app/actions/runs/1/rerun"),{message:"invalid_request"});
 assert.throws(()=>io.get(path,{url:"https://example.invalid"}),{message:"invalid_request"});
});
for(const [status,error] of [[401,"access_denied"],[403,"access_denied"],[404,"not_found"],[429,"rate_limited"],[503,"upstream_failed"]])
 test("HTTP "+status+" safe error",async()=>{
  const io=make(async()=>new Response(fake,{status}));
  await assert.rejects(()=>io.get(path),{message:error});
 });
test("malformed JSON",async()=>assert.rejects(()=>make(async()=>new Response("not json")).get(path),{message:"invalid_response"}));
test("oversized stream",async()=>assert.rejects(()=>make(async()=>new Response("x".repeat(512*1024+1))).get(path),{message:"response_too_large"}));
test("aborted request",async()=>{
 const controller=new AbortController();controller.abort();
 const io=createIO("github",{token:fake,signal:controller.signal},{fetchImpl:async()=>{throw Error("must_not_call")}});
 await assert.rejects(()=>io.get(path),{message:"timeout"});
});
test("request budget and no retry",async()=>{
 let calls=0;const io=make(async()=>{calls++;return response([])});
 for(let i=0;i<32;i++)await io.get(path);
 await assert.rejects(()=>io.get(path),{message:"read_limit"});
 assert.equal(calls,32);
});
test("only fixed GraphQL read operation",async()=>{
 const io=createIO("linear",{token:fake},{fetchImpl:async(url,init)=>{
  assert.equal(url.href,"https://api.linear.app/graphql");
  assert.equal(init.method,"POST");const p=JSON.parse(init.body);
  assert.match(p.query,/^query Issue/);assert.deepEqual(p.variables,{id:"demo"});
  return response({data:{issue:null}});
 }});
 await io.graph("linearIssue",{id:"demo"});
 await assert.rejects(()=>io.graph("arbitraryMutation",{id:"demo"}),{message:"invalid_request"});
});
test("Kubernetes host origin is HTTPS only",()=>assert.throws(()=>createIO("kubernetes",{token:fake,kubernetesOrigin:"http://cluster.invalid"}),{message:"invalid_config"}));

test("explicit public GitHub read omits authorization",async()=>{
 const io=createIO("github",{publicGitHub:true},{fetchImpl:async(url,init)=>{
  assert.equal(url.origin,"https://api.github.com");
  assert.equal(init.method,"GET");
  assert.equal(Object.hasOwn(init.headers,"authorization"),false);
  assert.equal(init.credentials,"omit");
  assert.equal(init.redirect,"error");
  return response([]);
 }});
 assert.deepEqual((await io.get(path,{page:"1",per_page:"20"})).body,[]);
});
test("public mode is explicit, GitHub-only and incompatible with a token",()=>{
 const fetchImpl=async()=>{throw Error("must_not_call")};
 for(const [provider,options] of [["github",{publicGitHub:true,token:fake}],["gitlab",{publicGitHub:true}],["github",{publicGitHub:"true"}]])
  assert.throws(()=>createIO(provider,options,{fetchImpl}),{message:"invalid_config"});
 for(const provider of ["github","gitlab"])
  assert.throws(()=>createIO(provider,{publicGitHub:false},{fetchImpl}),{message:"not_configured"});
});
test("public GitHub access denial has no implicit authenticated fallback",async()=>{
 let calls=0;
 const io=createIO("github",{publicGitHub:true},{fetchImpl:async(url,init)=>{
  calls++;assert.equal(Object.hasOwn(init.headers,"authorization"),false);
  return new Response("synthetic denial",{status:403});
 }});
 await assert.rejects(()=>io.get(path),{message:"access_denied"});
 assert.equal(calls,1);
});
