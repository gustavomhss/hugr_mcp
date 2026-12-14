// Private host IO. The MCP client cannot supply any connection, URL, token,
// operation, query, local path or scope. All requests below are fixed reads.
import {check, alias, count, isoSeconds} from "./core.mjs";
const cap=1000, maxBytes=2*1024*1024;
const iso=t=>new Date(t*1000).toISOString();
const day=t=>iso(t).slice(0,10);
const numeric=x=>typeof x==="string"&&/^\d{1,20}$/.test(x);
export const directProviders=["posthog","google_analytics","hubspot","salesforce","paddle","mercadopago","shopify","abacatepay","stripe"];
const hostFor={
 posthog:h=>["us.posthog.com","eu.posthog.com"].includes(h),
 google_analytics:h=>h==="analyticsdata.googleapis.com",
 hubspot:h=>h==="api.hubapi.com",
 salesforce:h=>/^[a-z0-9-]+(?:--[a-z0-9-]+)?\.(?:my|sandbox\.my)\.salesforce\.com$/.test(h),
 paddle:h=>["api.paddle.com","sandbox-api.paddle.com"].includes(h),
 mercadopago:h=>h==="api.mercadopago.com",
 shopify:h=>/^[a-z0-9-]+\.myshopify\.com$/.test(h),
 abacatepay:h=>h==="api.abacatepay.com",
 stripe:h=>h==="api.stripe.com"
};
// Call only with operator-owned inputs. Never pass this object to binder/history.
export function prepareCommerceIO(provider,{host,token,scope,now,signal,fetchImpl=fetch}) {
 check(Object.hasOwn(hostFor,provider)&&typeof host==="string"&&hostFor[provider](host)&&alias(scope)&&count(now),"invalid_config");
 check(typeof token==="string"&&/^[!-~]{1,4096}$/.test(token),"not_configured");
 let calls=0, bytes=0, active=false;
 const deadline=AbortSignal.any([AbortSignal.timeout(60000),...(signal?[signal]:[])]);
 const origin="https://"+host;
 async function request(method,path,query={},body) {
   check(!active&&++calls<=32,"read_limit");
   check(typeof path==="string"&&/^\/[A-Za-z0-9_./:-]+$/.test(path)&&!path.includes("//")&&!path.includes(".."),"invalid_request");
   const url=new URL(path,origin); check(url.origin===origin&&url.pathname===path,"invalid_request");
   for(const [k,v] of Object.entries(query)){check(typeof v==="string","invalid_request");url.searchParams.set(k,v);}
   check(url.href.length<=16384,"invalid_request");
   const payload=body===undefined?undefined:JSON.stringify(body);
   check(payload===undefined||Buffer.byteLength(payload)<=32768,"invalid_request");
   const s=AbortSignal.any([deadline,AbortSignal.timeout(15000)]);
   const headers={accept:"application/json",authorization:"Bearer "+token};
   if(provider==="shopify"){delete headers.authorization;headers["X-Shopify-Access-Token"]=token;}
   if(payload!==undefined) headers["content-type"]="application/json";
   active=true;
   try {
     s.throwIfAborted();
     const r=await fetchImpl(url,{method,headers,body:payload,signal:s,redirect:"error",credentials:"omit"});
     if(!r.ok){await r.body?.cancel();throw Error([401,403].includes(r.status)?"access_denied":r.status===429?"rate_limited":r.status===404?"not_found":"upstream_failed");}
     check(r.body&&!(Number(r.headers.get("content-length"))>maxBytes-bytes),"response_too_large");
     const parts=[];
     for await(const chunk of r.body){bytes+=chunk.length;check(bytes<=maxBytes,"response_too_large");parts.push(chunk);}
     s.throwIfAborted();
     try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts)));}catch{throw Error("invalid_response");}
   }catch(e){
     if(s.aborted) throw Error("timeout");
     const known=["access_denied","rate_limited","not_found","upstream_failed","response_too_large","invalid_response"];
     throw Error(known.includes(e.message)?e.message:"upstream_failed");
   }finally{active=false;}
 }
 return {now,scope,provider,live:provider==="paddle"?host==="api.paddle.com":undefined,
   get:(p,q)=>request("GET",p,q),post:(p,b)=>request("POST",p,{},b)};
}
function bounded(body,field){
 check(body&&Array.isArray(body[field])&&body[field].length<=cap);
 return body[field];
}
// This query is intentionally bounded, not a bulk export. A sentinel row
// makes truncation visible. No raw properties or person identifiers returned.
async function posthog(o,io){
 check(numeric(o.project),"invalid_config");
 const ids=o.units.flatMap(u=>u.ids); check(ids.length>0,"invalid_config");
 const query="SELECT toString(uuid), event, toString(properties.checkout_id), toString(timestamp) FROM events WHERE event IN ('checkout_started','checkout_completed') AND properties.checkout_id IN ("+
   ids.map(id=>"'"+id+"'").join(",")+") AND timestamp >= toDateTime("+o.start+", 'UTC') AND timestamp < toDateTime("+o.asOf+", 'UTC') ORDER BY timestamp, uuid LIMIT 1001";
 const b=await io.post("/api/projects/"+o.project+"/query/",{query:{kind:"HogQLQuery",query},name:"HuGR selected checkout evidence",refresh:"force_blocking"});
 check(!b.error&&!b.query_status?.error&&Array.isArray(b.results)&&b.results.length<=1001);
 const rows=b.results.slice(0,cap).map(r=>{
   check(Array.isArray(r)&&r.length===4);
   return {uuid:r[0],event:r[1],properties:{checkout_id:r[2]},timestamp:r[3]};
 });
 return {rows,coverage:b.results.length===1001||b.hasMore===true?"partial":"complete"};
}
// GA reporting data is aggregate. UTC and scope equivalence are host-attested;
// event count is not a unique order count. Pagination must terminate exactly.
async function ga(o,io){
 check(numeric(o.project)&&o.utcAttested===true&&o.start%86400===0&&o.end%86400===0,"invalid_config");
 let offset=0,total=null; const rows=[];
 for(let page=0;page<8;page++){
   const body=await io.post("/v1beta/properties/"+o.project+":runReport",{
     dimensions:[{name:"date"},{name:"eventName"}],metrics:[{name:"eventCount"}],
     dateRanges:[{startDate:day(o.start),endDate:day(o.end-1)}],
     dimensionFilter:{filter:{fieldName:"eventName",inListFilter:{values:["checkout_started","checkout_completed"],caseSensitive:true}}},
     orderBys:[{dimension:{dimensionName:"date"}},{dimension:{dimensionName:"eventName"}}],
     offset:String(offset),limit:"100",keepEmptyRows:true});
   check(count(body.rowCount)&&body.rowCount<=cap&&Array.isArray(body.dimensionHeaders)&&body.dimensionHeaders.map(x=>x.name).join(",")==="date,eventName"&&
     Array.isArray(body.metricHeaders)&&body.metricHeaders.map(x=>x.name).join(",")==="eventCount");
   if(total!==null)check(total===body.rowCount,"conflicting_evidence");total=body.rowCount;
   const pageRows=body.rows??[];check(Array.isArray(pageRows)&&pageRows.length<=100&&offset+pageRows.length<=total);
   rows.push(...pageRows);offset+=pageRows.length;
   if(body.metadata?.subjectToThresholding!==false||body.metadata?.dataLossFromOtherRow===true||body.metadata?.samplingMetadatas?.length)
     return {rows,coverage:"partial"};
   if(offset===total)return {rows,coverage:"complete"};
   check(pageRows.length>0,"invalid_response");
 }
 return {rows,coverage:"partial"};
}
const orderQuery="query SelectedOrder($id: ID!) { order(id:$id) { id displayFinancialStatus } }";
async function selected(provider,o,io) {
 const ids=o.units.flatMap(u=>u.ids);check(ids.length<=32,"read_limit");
 const rows=[];
 for(const id of ids){
   let b;
   if(provider==="hubspot"){
     check(numeric(id),"invalid_config");
     b=await io.get("/crm/v3/objects/deals/"+id,{properties:"dealstage"});
   }else if(provider==="salesforce"){
     check(/^[A-Za-z0-9]{15,18}$/.test(id),"invalid_config");
     b=await io.get("/services/data/v65.0/sobjects/Opportunity/"+id,{fields:"Id,IsClosed,IsWon"});
   }else if(provider==="paddle"){
     check(/^txn_[a-z0-9]{26}$/.test(id),"invalid_config");
     check(io.live===o.live,"scope_mismatch");
     b=(await io.get("/transactions/"+id,{})).data;
   }else if(provider==="mercadopago"){
     check(numeric(id),"invalid_config");
     b=await io.get("/v1/payments/"+id,{});
   }else if(provider==="shopify"){
     check(/^gid:\/\/shopify\/Order\/\d+$/.test(id),"invalid_config");
     const v=await io.post("/admin/api/2026-10/graphql.json",{query:orderQuery,variables:{id}});
     check(!v.errors?.length&&v.data?.order,"invalid_response");b=v.data.order;
   }else if(provider==="abacatepay"){
     check(/^bill_[A-Za-z0-9_-]+$/.test(id),"invalid_config");
     // List by exact authorized ID (no unbounded account scan).
     const v=await io.get("/v2/checkouts/list",{id,limit:"2"});
     check(v.success===true&&v.error===null&&typeof v.pagination?.hasMore==="boolean"&&Array.isArray(v.data)&&v.data.length<=1);
     check(!v.pagination.hasMore,"incomplete_evidence");b=v.data[0];
     if(!b)continue;
   }else if(provider==="stripe"){
     check(/^(ch|py)_[A-Za-z0-9]+$/.test(id),"invalid_config");
     b=await io.get("/v1/charges/"+id,{});
   }else throw Error("invalid_config");
   check(b&&String(provider==="salesforce"?b.Id:b.id)===id,"scope_mismatch");rows.push(b);
 }
 return {rows,coverage:rows.length===ids.length?"complete":"partial"};
}
export async function collectRows(provider,o,io){
 check(io.scope===o.scope&&io.provider===provider,"scope_mismatch");
 if(o.source==="local"){
   // Host explicitly supplies a selected, already decoded export. No arbitrary
   // path/file/URL or driver execution. The provider-specific projector validates
   // its documented fields; coverage and export cutoff remain attestations.
   check(io.snapshot&&io.snapshot.scope===o.scope&&io.snapshot.asOf===o.asOf&&io.snapshot.provider===provider,"scope_mismatch");
   return {rows:bounded(io.snapshot,"rows"),coverage:o.coverageAttested===true?io.snapshot.coverage:"partial"};
 }
 check(directProviders.includes(provider)&&io.now===o.asOf,"invalid_config");
 const r=provider==="posthog"?await posthog(o,io):provider==="google_analytics"?await ga(o,io):await selected(provider,o,io);
 return {...r,coverage:o.coverageAttested===true?r.coverage:"partial"};
}
