import { z } from "zod";
import { requireThat as check, finite, natural, checkWindow, series, histogram } from "./analysis.mjs";
export const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
export const time = z.int().min(0).max(4102444800);
export const base = z.strictObject({scope:id,start:time,end:time,step:z.int().min(60).max(86400),threshold:z.number().nonnegative()});
const coverage=z.enum(["complete","partial","absent"]);
const metricAnswer=z.strictObject({scope:id,window:z.tuple([time,time]),step:z.int(),unit:z.enum(["s","ms","count"]),
  aggregation:z.enum(["fresh_gauge","rollup_mean","sampled_mean","log_count","sampled_p95"]),
  bins:z.array(z.strictObject({at:time,value:z.number().nonnegative().nullable()})).max(64),
  coverage,threshold:z.number(),longestRun:z.int().nonnegative(),
  decision:z.enum(["no_data","observed_sustained","inconclusive","not_sustained"]),sampled:z.boolean(),
  warnings:z.array(z.enum(["upstream_warning","sampling_unknown","log_delivery_unknown"])).max(4)});
export const iso = t=>new Date(t*1000).toISOString();
export const parseTime = t=>{check(typeof t==="string");const v=Date.parse(t)/1000;check(natural(v));return v;};
export async function get(io,path,query={}) {return (await io.get(path,query)).body;}
export async function post(io,path,body) {return (await io.post(path,body)).body;}
function rowNumber(v) {
  if(v===null||["NaN","+Inf","-Inf"].includes(v))return null;
  check(typeof v==="number"||typeof v==="string"&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v));
  const n=Number(v);check(finite(n)&&n>=0);return n;
}
function matrix(body,o,{loki=false}={}) {
  check(body?.status==="success"&&body.data?.resultType==="matrix"&&Array.isArray(body.data.result)&&body.data.result.length<=1);
  const row=body.data.result[0];
  if(row) {
    if(loki)check(row.metric&&Object.keys(row.metric).length===0,"scope_mismatch");
    else check(row.metric?.service===o.scope&&Object.keys(row.metric).every(k=>["service","__name__"].includes(k)),"scope_mismatch");
    check(Array.isArray(row.values)&&row.values.length<=64);
  }
  return {samples:(row?.values??[]).map(v=>{check(Array.isArray(v)&&v.length===2);return [v[0]-(loki?o.step:0),rowNumber(v[1])];}),
    warnings:body.warnings?.length||body.infos?.length?["upstream_warning"]:[]};
}
function entry(provider,description,config,answer,fn,kind="direct") {
  return {name:"obs_"+provider,description,kind,config,answer,async collect(raw,io) {
    const o=config.parse(raw);check(io.scope===o.scope,"scope_mismatch");checkWindow(o,io.now);
    const result=answer.parse(await fn(o,io));
    check(new TextEncoder().encode(JSON.stringify(result)).byteLength<=18500,"response_too_large");
    return result;
  }};
}
export {entry};
function metric(provider,description,config,fn) {return entry(provider,description,config,metricAnswer,fn);}
async function prometheus(o,io,prefix="") {
  // A purpose-built single series gauge, not a percentile or arbitrary PromQL.
  // Exclude stale lookback values; freshness is checked at each evaluation time.
  const selector='hugr_work_latency_seconds{service="'+o.scope+'"}';
  const q=selector+' and (time() - timestamp('+selector+') < '+o.step+')';
  const data=await get(io,prefix+"/api/v1/query_range",{query:q,start:String(o.start),end:String(o.end-o.step),step:String(o.step),timeout:"10s"});
  const {samples,warnings}=matrix(data,o);
  return series(o,samples,{unit:"s",aggregation:"fresh_gauge",warnings});
}
const prom=metric("prometheus","Were three successive fresh latency gauge observations above the threshold, or are observations missing?",base,prometheus);
const grafana=metric("grafana","Does the explicitly selected Prometheus datasource report a sustained latency signal?",base.extend({datasource:id}),async(o,io)=>{
  const ds=await get(io,"/api/datasources/uid/"+o.datasource);
  check(ds?.uid===o.datasource&&ds.type==="prometheus","scope_mismatch");
  return prometheus(o,io,"/api/datasources/proxy/uid/"+o.datasource);
});
const datadog=metric("datadog","Is the configured millisecond latency rollup sustained, or are intervals unobserved?",base,async(o,io)=>{
  // Disable default gauge interpolation: a filled bucket is not an observation.
  check(o.start%o.step===0,"invalid_config");
  const q="avg:hugr.work.latency{service:"+o.scope+"}.rollup(avg,"+o.step+").fill(null)";
  const body=await get(io,"/api/v1/query",{from:String(o.start),to:String(o.end-1),query:q});
  check(body?.status==="ok"&&Array.isArray(body.series)&&body.series.length<=1);
  const row=body.series[0];
  if(row)check(row.metric==="hugr.work.latency"&&row.scope==="service:"+o.scope&&row.interval===o.step*1000&&Array.isArray(row.pointlist),"scope_mismatch");
  // Host instrumentation contract: the named gauge is milliseconds. If the API
  // declares units they must agree. No implicit conversion of other units.
  if(row?.unit?.[0])check(row.unit[0].name==="millisecond"&&!row.unit[1],"incompatible_unit");
  return series(o,(row?.pointlist??[]).map(([t,v])=>[t/1000,rowNumber(v)]),{unit:"ms",aggregation:"rollup_mean"});
});
const loki=metric("loki","Is recorded error-log volume elevated, or are log delivery and observation uncertain?",base,async(o,io)=>{
  const q='sum(count_over_time({service_name="'+o.scope+'",level="error"}['+o.step+'s]))';
  const body=await get(io,"/loki/api/v1/query_range",{query:q,start:iso(o.start+o.step),end:iso(o.end),step:String(o.step)});
  const {samples,warnings}=matrix(body,o,{loki:true});
  return series(o,samples,{unit:"count",aggregation:"log_count",warnings:[...warnings,"log_delivery_unknown"]});
});
const newrelic=metric("newrelic","Does the sampled Transaction mean exceed threshold repeatedly, with nonzero sample counts?",base.extend({account:z.int().positive()}),async(o,io)=>{
  const q="FROM Transaction SELECT average(duration) AS latency, count(*) AS n WHERE appName = '"+o.scope+"' SINCE "+(o.start*1000)+" UNTIL "+(o.end*1000)+" TIMESERIES "+o.step+" seconds";
  const body=await post(io,"/graphql",{query:"query($account: Int!, $nrql: Nrql!) { actor { account(id: $account) { id nrql(query: $nrql) { results } } } }",variables:{account:o.account,nrql:q}});
  const acc=body?.data?.actor?.account;
  check(!body?.errors?.length&&acc?.id===o.account&&Array.isArray(acc.nrql?.results),"scope_mismatch");
  const points=acc.nrql.results.map(r=>{
    check(natural(r.beginTimeSeconds)&&r.endTimeSeconds===r.beginTimeSeconds+o.step&&natural(r.n));
    return [r.beginTimeSeconds,r.n===0?null:rowNumber(r.latency)];
  });
  return series(o,points,{unit:"s",aggregation:"sampled_mean",sampled:true,warnings:["sampling_unknown"]});
});
const honeycomb=metric("honeycomb","Review sustained p95 in a selected completed Honeycomb result; sampling and query provenance remain explicit.",base.extend({dataset:id,resultId:id}),async(o,io)=>{
  const body=await get(io,"/1/query_results/"+o.dataset+"/"+o.resultId);
  check(body?.id===o.resultId,"scope_mismatch");
  check(!body.error,"upstream_failed");
  check(body.complete===true&&Array.isArray(body.data?.series),"incomplete_period");
  // A selected result must also echo the approved absolute query contract.
  const q=body.query;
  check(q?.start_time===o.start&&q.end_time===o.end&&q.granularity===o.step&&
    q.calculations?.length===1&&q.calculations[0].op==="P95"&&q.calculations[0].column==="duration_ms"&&
    q.filters?.length===1&&q.filters[0].column==="service.name"&&q.filters[0].op==="="&&q.filters[0].value===o.scope&&
    !q.breakdowns?.length&&!q.havings?.length&&!q.compare_time_offset_seconds&&
    !q.calculated_fields?.length&&!q.formulas?.length&&!q.usage_mode&&!q.time_range,"scope_mismatch");
  const samples=body.data.series.map(r=>{check(r.data&&Object.keys(r.data).length===1&&Object.hasOwn(r.data,"P95(duration_ms)"));return [parseTime(r.time),rowNumber(r.data["P95(duration_ms)"])];});
  return series(o,samples,{unit:"ms",aggregation:"sampled_p95",sampled:true,warnings:["sampling_unknown"]});
});
const histAnswer=z.strictObject({scope:id,window:z.tuple([time,time]),unit:z.literal("s"),coverage,
  bins:z.array(z.strictObject({at:time,count:z.int().nonnegative(),lower:z.number().nullable(),upper:z.number().nullable()})).max(64),
  missing:z.int().nonnegative(),ambiguous:z.int().nonnegative(),longestProvenRun:z.int().nonnegative(),
  decision:z.enum(["observed_sustained","inconclusive","not_sustained","no_data"])});
function attr(xs,key) {
  check(Array.isArray(xs));const rows=xs.filter(x=>x.key===key);check(rows.length===1);
  return rows[0].value?.stringValue;
}
const intString = s=>{check(typeof s==="string"&&/^\d{1,16}$/.test(s)&&natural(Number(s)));return Number(s);};
function ns(s){check(typeof s==="string"&&/^\d{1,20}$/.test(s));const v=BigInt(s);check(v%1000000000n===0n);return Number(v/1000000000n);}
const otel=entry("opentelemetry","Read selected OTLP JSON delta histograms and prove p95 threshold bounds without estimating a percentile.",base,histAnswer,async(o,io)=>{
  const body=await io.local();
  check(Array.isArray(body?.resourceMetrics)&&body.resourceMetrics.length<=16);
  const bins=new Map();
  for(const rm of body.resourceMetrics) {
    check(attr(rm.resource?.attributes,"service.name")===o.scope,"scope_mismatch");
    check(Array.isArray(rm.scopeMetrics));
    for(const sm of rm.scopeMetrics)for(const m of sm.metrics??[]) {
      if(m.name!=="http.server.request.duration")continue;
      check(m.unit==="s"&&m.histogram?.aggregationTemporality===1,"incompatible_contract");
      for(const p of m.histogram.dataPoints??[]) {
        check((p.attributes??[]).length===0,"scope_mismatch"); // no mixed route/status strata
        const at=ns(p.startTimeUnixNano),end=ns(p.timeUnixNano);
        check(at>=o.start&&end<=o.end&&end-at===o.step&&(at-o.start)%o.step===0,"scope_mismatch");
        check(!bins.has(at),"duplicate_point");
        const h=histogram(p.explicitBounds,p.bucketCounts.map(intString));
        check(h.count===intString(p.count));
        bins.set(at,{at,...h});
      }
    }
  }
  const expected=(o.end-o.start)/o.step;
  let run=0,longest=0,ambiguous=0,missing=0;
  for(let t=o.start;t<o.end;t+=o.step) {
    const h=bins.get(t);
    if(!h||!h.count){missing++;run=0;continue;}
    if(h.lower>o.threshold){run++;longest=Math.max(run,longest);}
    else {run=0;if(h.upper===null||h.upper>o.threshold)ambiguous++;}
  }
  return {scope:o.scope,window:[o.start,o.end],unit:"s",bins:[...bins.values()].sort((a,b)=>a.at-b.at),
    missing,ambiguous,longestProvenRun:longest,coverage:missing===expected?"absent":missing?"partial":"complete",
    decision:longest>=3?"observed_sustained":missing===expected?"no_data":missing||ambiguous?"inconclusive":"not_sustained"};
},"local");
export const metrics={prometheus:prom,grafana,datadog,loki,newrelic,honeycomb,opentelemetry:otel};
