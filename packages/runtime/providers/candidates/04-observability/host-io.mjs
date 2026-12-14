// Host-only connection constructor. Never accept origin, headers, provider,
 // localEvidence or scope from an MCP tool call. No automatic credentials.
import { CollectionFailure } from "../../transport.mjs";
import { requireThat as check } from "./analysis.mjs";
const fixed={
  datadog:["https://api.datadoghq.com","https://api.us3.datadoghq.com","https://api.us5.datadoghq.com","https://api.datadoghq.eu","https://api.ap1.datadoghq.com","https://api.ap2.datadoghq.com","https://api.uk1.datadoghq.com"],
  newrelic:["https://api.newrelic.com","https://api.eu.newrelic.com"],
  honeycomb:["https://api.honeycomb.io","https://api.eu1.honeycomb.io"],
  openai:["https://api.openai.com"],anthropic:["https://api.anthropic.com"],openrouter:["https://openrouter.ai"]
};
const custom=new Set(["grafana","prometheus","loki","langfuse"]);
const local=new Set(["opentelemetry","ai_cost_per_work"]);
const paths={
  datadog:/^\/api\/v1\/query$/,
  grafana:/^\/api\/datasources\/(?:uid\/[A-Za-z0-9_-]{1,100}|proxy\/uid\/[A-Za-z0-9_-]{1,100}\/api\/v1\/query_range)$/,
  prometheus:/^\/api\/v1\/query_range$/,
  loki:/^\/loki\/api\/v1\/query_range$/,
  honeycomb:/^\/1\/query_results\/[A-Za-z0-9_-]{1,100}\/[A-Za-z0-9_-]{1,100}$/,
  newrelic:/^\/graphql$/,
  openai:/^\/v1\/organization\/(?:usage\/completions|costs)$/,
  anthropic:/^\/v1\/organizations\/(?:usage_report\/messages|cost_report)$/,
  openrouter:/^\/api\/v1\/generation$/,
  langfuse:/^\/api\/public\/v2\/observations$/
};
const fail=code=>{throw new CollectionFailure(code);};
const MAX_BYTES=1024*1024, MAX_TOTAL=4*MAX_BYTES;
async function boundedJSON(response,budget) {
  if(!response.ok){
    await response.body?.cancel();
    fail([401,403].includes(response.status)?"access_denied":response.status===429?"rate_limited":response.status===404?"not_found":"upstream_failed");
  }
  if(!response.body)fail("invalid_response");
  if(Number(response.headers.get("content-length"))>MAX_BYTES){await response.body.cancel();fail("response_too_large");}
  const reader=response.body.getReader();const chunks=[];let size=0;
  try {
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;budget.bytes+=value.byteLength;
      if(size>MAX_BYTES||budget.bytes>MAX_TOTAL){await reader.cancel();fail("response_too_large");}
      chunks.push(value);
    }
    const bytes=Buffer.concat(chunks);
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  } catch(error) {
    if(error instanceof CollectionFailure)throw error;
    fail("invalid_response");
  } finally {reader.releaseLock();}
}
export function makeCandidateIO({provider,scope,origin,headers={},localEvidence,now=Math.floor(Date.now()/1000),signal,
  fetchImpl=fetch,requestTimeoutMs=10000,totalTimeoutMs=60000}) {
  check(typeof scope==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(scope),"invalid_config");
  check(Number.isSafeInteger(now)&&now>=0,"invalid_config");
  if(local.has(provider)){
    if(provider==="opentelemetry") {
      check(localEvidence!==undefined,"not_configured");
      const raw=JSON.stringify(localEvidence);
      check(Buffer.byteLength(raw)<=MAX_BYTES,"response_too_large");
      return {scope,now,async local(){return JSON.parse(raw);}};
    }
    return {scope,now};
  }
  check(Object.hasOwn(fixed,provider)||custom.has(provider),"invalid_config");
  const url=new URL(origin);
  check(url.origin===origin&&!url.username&&!url.password&&(url.protocol==="https:"||
    custom.has(provider)&&url.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(url.hostname)),"invalid_config");
  if(Object.hasOwn(fixed,provider))check(fixed[provider].includes(origin),"invalid_config");
  check(Number.isSafeInteger(requestTimeoutMs)&&requestTimeoutMs>0&&requestTimeoutMs<=15000&&
    Number.isSafeInteger(totalTimeoutMs)&&totalTimeoutMs>0&&totalTimeoutMs<=60000,"invalid_config");
  const auth=new Headers(headers);
  auth.set("accept","application/json");
  // Prevent caller-supplied transport overrides. Auth headers remain private.
  for(const h of ["host","content-length","connection","transfer-encoding","cookie"])check(!auth.has(h),"invalid_config");
  const deadline=AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(totalTimeoutMs)]);
  const budget={bytes:0};let calls=0,active=false;
  async function request(method,path,query,body) {
    if(!paths[provider].test(path)||method!==(provider==="newrelic"?"POST":"GET"))fail("invalid_request");
    if(++calls>32||active)fail("read_limit");
    const target=new URL(path,origin);
    if(target.origin!==origin||target.pathname!==path)fail("invalid_request");
    for(const [k,v] of Object.entries(query??{})){
      for(const item of Array.isArray(v)?v:[v]){
        if(typeof item!=="string"||item.length>4096)fail("invalid_request");target.searchParams.append(k,item);
      }
    }
    if(target.href.length>8192)fail("invalid_request");
    let payload;const requestHeaders=new Headers(auth);
    if(method==="POST"){
      payload=JSON.stringify(body);
      if(!payload||Buffer.byteLength(payload)>8192)fail("invalid_request");
      requestHeaders.set("content-type","application/json");
    }
    const abort=AbortSignal.any([deadline,AbortSignal.timeout(requestTimeoutMs)]);
    active=true;
    try{
      abort.throwIfAborted();
      const res=await fetchImpl(target,{method,headers:requestHeaders,body:payload,signal:abort,redirect:"error",credentials:"omit"});
      const data=await boundedJSON(res,budget);
      abort.throwIfAborted();
      // Partial-page indicators on endpoints with no declared cursor contract.
      if(res.headers.has("content-range")||res.status===206)fail("response_too_large");
      return {body:data};
    }catch(error){
      if(abort.aborted)fail("timeout");
      if(error instanceof CollectionFailure)throw error;
      fail("upstream_failed");
    }finally{active=false;}
  }
  return {scope,now,get:(path,q={})=>request("GET",path,q),post:(path,body)=>request("POST",path,{},body)};
}
