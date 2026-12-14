import { createHash } from "node:crypto";
import { z } from "zod";
import { id,time,base,entry,get,iso,parseTime } from "./metrics.mjs";
import { requireThat as check, natural, finite, sum, reconcileAI, costChange } from "./analysis.mjs";
const model=z.string().regex(/^[A-Za-z0-9_.:/-]{1,128}$/).nullable();
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const count=z.int().nonnegative().nullable();
const num=z.number().nullable();
const cov=z.enum(["complete","partial","absent"]);
const interval=z.tuple([time,time]);
const usageRow=z.strictObject({key:z.string().regex(/^[a-f0-9]{64}$/),window:interval,model,
  input:count,output:count,cacheRead:count,cacheWrite:count,requests:count,
  costUSD:num,costKind:z.enum(["none","provider_reported","gateway_reported","trace_estimate"]),byok:z.boolean().nullable()});
const reportAnswer=z.strictObject({scope:id,window:interval,layer:z.enum(["provider","gateway","trace"]),
  usageCoverage:cov,costCoverage:cov,rows:z.array(usageRow).max(64),duplicates:z.int().nonnegative(),
  distinctTraces:count,unattributedReportedUSD:num,decision:z.enum(["review_coverage","compare_usage","review_cache","no_data","review_duplicates","review_byok"]),
  limitations:z.array(z.enum(["not_invoice","completions_only","legacy_priority_cost_excluded","selected_ids_only",
    "byok_upstream_cost_unknown","trace_estimate_not_billed","no_customer_attribution","finality_host_attested","no_model_cost_join"])).max(8)});
const daily=base.extend({step:z.literal(86400),closedThrough:time});
const blank=(key,window,m=null)=>({key:hash(key),window,model:m,input:null,output:null,cacheRead:null,cacheWrite:null,
  requests:null,costUSD:null,costKind:"none",byok:null});
function optionalCount(x){if(x===undefined||x===null)return null;check(natural(x));return x;}
function requiredCount(x){check(natural(x));return x;}
function usd(x) {check(finite(x));return x;}
function centsToUSD(x) {
  check(typeof x==="string"&&/^-?\d{1,14}(?:\.\d{1,10})?$/.test(x));
  return Number(x)/100;
}
function report(o,layer,rows,usageCoverage,costCoverage,limitations,duplicates=0,distinctTraces=null) {
  check(rows.length<=64,"response_too_large");
  const unique=new Set();
  for(const r of rows){check(!unique.has(r.key),"duplicate_row");unique.add(r.key);}
  const unassigned=rows.filter(r=>r.costKind==="provider_reported"&&r.model===null&&r.costUSD!==null);
  return {scope:o.scope,window:[o.start,o.end],layer,usageCoverage,costCoverage,rows,duplicates,distinctTraces,
    unattributedReportedUSD:unassigned.length?sum(unassigned.map(r=>r.costUSD)):null,
    decision:!rows.length?"no_data":duplicates?"review_duplicates":rows.some(r=>r.byok===true)?"review_byok":usageCoverage!=="complete"||costCoverage!=="complete"?"review_coverage":
      rows.some(r=>r.cacheRead!==null&&r.input>0&&r.cacheRead/r.input<0.1)?"review_cache":"compare_usage",
    limitations};
}
// Cursor loop: never substitute a short page for a terminal cursor; fail on
// repeated cursors or cap. No raw response, headers or cursor is retained.
async function pages(io,path,params,mode="provider") {
  const out=[],seen=new Set();let cursor;
  for(let n=0;n<8;n++) {
    const body=await get(io,path,{...params,...(cursor?{[mode==="trace"?"cursor":"page"]:cursor}:{})});
    check(Array.isArray(body?.data)&&body.data.length<=100);
    out.push(...body.data);check(out.length<=128,"read_limit");
    if(mode==="trace"){
      check(body.meta&&Object.hasOwn(body.meta,"cursor"));
      cursor=body.meta.cursor;
      if(cursor===null)return out;
    }else{
      check(typeof body.has_more==="boolean");
      if(!body.has_more){check(body.next_page==null);return out;}
      cursor=body.next_page;
    }
    check(typeof cursor==="string"&&cursor.length>0&&cursor.length<=2048&&!seen.has(cursor),"invalid_pagination");seen.add(cursor);
  }
  check(false,"read_limit");
}
function dailyRows(o,buckets,anthropic,project) {
  check(o.start%86400===0&&o.end%86400===0,"invalid_config");
  const seen=new Set();const rows=[];
  for(const b of buckets) {
    const start=anthropic?parseTime(b.starting_at):b.start_time,end=anthropic?parseTime(b.ending_at):b.end_time;
    check(natural(start)&&start>=o.start&&end<=o.end&&start%86400===0&&end===start+86400,"scope_mismatch");
    check(!seen.has(start),"duplicate_bucket");seen.add(start);
    check(Array.isArray(b.results)&&b.results.length<=64);
    for(const r of b.results)rows.push(project(r,[start,end]));
    check(rows.length<=64,"response_too_large");
  }
  // Empty/missing records are not asserted zero. The host must also attest
  // ingestion closure; a complete page traversal is not billing finality.
  const coverage=!rows.length?"absent":seen.size===(o.end-o.start)/86400&&
    buckets.every(b=>b.results.length>0)&&o.closedThrough>=o.end?"complete":"partial";
  return {rows,coverage};
}
async function openai(o,io) {
  check(o.start%86400===0&&o.end%86400===0,"invalid_config");
  const params={start_time:String(o.start),end_time:String(o.end),bucket_width:"1d",limit:"7"};
  const usage=dailyRows(o,await pages(io,"/v1/organization/usage/completions",{...params,group_by:"model"}),false,(r,w)=>{
    const m=model.parse(r.model??null);
    const x=blank(["usage",w,m],w,m);
    x.input=requiredCount(r.input_tokens);x.output=requiredCount(r.output_tokens);
    x.cacheRead=optionalCount(r.input_cached_tokens);x.cacheWrite=optionalCount(r.input_cache_write_tokens);
    x.requests=requiredCount(r.num_model_requests);
    check((x.cacheRead??0)+(x.cacheWrite??0)<=x.input);
    return x;
  });
  const cost=dailyRows(o,await pages(io,"/v1/organization/costs",params),false,(r,w)=>{
    check(r.amount?.currency==="usd"&&r.project_id==null&&r.line_item==null,"incompatible_contract");
    return {...blank(["cost",w],w),costUSD:usd(r.amount.value),costKind:"provider_reported"};
  });
  return report(o,"provider",[...usage.rows,...cost.rows],usage.coverage,cost.coverage,
    ["not_invoice","completions_only","no_customer_attribution","finality_host_attested","no_model_cost_join"]);
}
async function anthropic(o,io) {
  check(o.start%86400===0&&o.end%86400===0,"invalid_config");
  const params={starting_at:iso(o.start),ending_at:iso(o.end),bucket_width:"1d",limit:"7"};
  const usage=dailyRows(o,await pages(io,"/v1/organizations/usage_report/messages",{...params,"group_by[]":"model"}),true,(r,w)=>{
    const m=model.parse(r.model??null),x=blank(["usage",w,m],w,m);
    x.cacheRead=requiredCount(r.cache_read_input_tokens);
    x.cacheWrite=requiredCount(r.cache_creation?.ephemeral_1h_input_tokens)+requiredCount(r.cache_creation?.ephemeral_5m_input_tokens);
    x.input=requiredCount(r.uncached_input_tokens)+x.cacheRead+x.cacheWrite;x.output=requiredCount(r.output_tokens);
    check(natural(x.input)&&natural(x.cacheWrite));
    return x;
  });
  const cost=dailyRows(o,await pages(io,"/v1/organizations/cost_report",{...params,"group_by[]":"description"}),true,(r,w)=>{
    check(r.currency==="usd"||r.currency==="USD","incompatible_contract");
    check(r.description===null||typeof r.description==="string"&&r.description.length<=512);
    const m=model.parse(r.model??null);
    return {...blank(["cost",w,r.description??null],w,m),costUSD:centsToUSD(r.amount),costKind:"provider_reported"};
  });
  // The legacy cost endpoint omits Priority Tier, even if pagination finishes.
  return report(o,"provider",[...usage.rows,...cost.rows],usage.coverage,cost.coverage==="absent"?"absent":"partial",
    ["not_invoice","legacy_priority_cost_excluded","no_customer_attribution","finality_host_attested","no_model_cost_join"]);
}
const routerConfig=base.extend({generationIds:z.array(z.string().regex(/^gen-[A-Za-z0-9_-]{1,120}$/)).min(1).max(24)});
async function openrouter(o,io) {
  const rows=[];const seen=new Set();let duplicates=0,byok=false;
  for(const g of o.generationIds) {
    if(seen.has(g)){duplicates++;continue;}seen.add(g);
    const r=(await get(io,"/api/v1/generation",{id:g}))?.data;
    check(r?.id===g,"scope_mismatch");
    const at=Math.floor(Date.parse(r.created_at)/1000);
    check(natural(at)&&at>=o.start&&at<o.end,"scope_mismatch");
    check(typeof r.is_byok==="boolean");
    const x=blank(["generation",g],[at,at+1],model.parse(r.model));
    x.input=optionalCount(r.native_tokens_prompt);x.output=optionalCount(r.native_tokens_completion);
    x.cacheRead=optionalCount(r.native_tokens_cached);x.requests=1;x.byok=r.is_byok;byok||=r.is_byok;
    if(r.total_cost!=null){x.costUSD=usd(r.total_cost);x.costKind="gateway_reported";}
    check(x.cacheRead===null||x.input!==null&&x.cacheRead<=x.input);
    rows.push(x);
  }
  return report(o,"gateway",rows,"partial","partial",
    ["not_invoice","selected_ids_only","no_customer_attribution",...(byok?["byok_upstream_cost_unknown"]:[])],duplicates);
}
const traceConfig=base.extend({project:id});
async function langfuse(o,io) {
  const all=await pages(io,"/api/public/v2/observations",{fromStartTime:iso(o.start),toStartTime:iso(o.end),type:"GENERATION",fields:"core,usage,model",limit:"32"},"trace");
  const rows=[],seen=new Map(),traces=new Set();let duplicates=0;
  for(const r of all) {
    check(r.projectId===o.project&&r.type==="GENERATION","scope_mismatch");
    check(typeof r.id==="string"&&r.id.length<=128&&typeof r.traceId==="string"&&r.traceId.length<=128);
    const at=Math.floor(Date.parse(r.startTime)/1000);check(natural(at)&&at>=o.start&&at<o.end,"scope_mismatch");
    const x=blank(["observation",r.id],[at,at+1],model.parse(r.model??r.providedModelName??null));
    x.input=optionalCount(r.inputUsage);x.output=optionalCount(r.outputUsage);x.requests=1;
    if(r.totalCost!=null){x.costUSD=usd(r.totalCost);x.costKind="trace_estimate";}
    const fingerprint=hash([x,r.traceId]);
    if(seen.has(r.id)){check(seen.get(r.id)===fingerprint,"duplicate_conflict");duplicates++;continue;}
    seen.set(r.id,fingerprint);traces.add(r.traceId);rows.push(x);
  }
  return report(o,"trace",rows,rows.length?"partial":"absent",rows.some(r=>r.costUSD!==null)?"partial":"absent",
    ["trace_estimate_not_billed","no_customer_attribution"],duplicates,traces.size);
}
export const ai={
  openai:entry("openai","Separate organization completion usage, cache and cost report coverage.",daily,reportAnswer,openai),
  anthropic:entry("anthropic","Separate Claude Console usage and legacy cost with cache creation and missing Priority Tier charges.",daily,reportAnswer,anthropic),
  openrouter:entry("openrouter","Deduplicate selected gateway generations; retain native token and gateway charge observations without summing upstream costs.",routerConfig,reportAnswer,openrouter),
  langfuse:entry("langfuse","Review generation trace coverage and observed usage; estimates cannot substitute for bills.",traceConfig,reportAnswer,langfuse)
};
const reconciliationRow=z.strictObject({scope:id,start:time,end:time,layer:z.enum(["provider","gateway","trace","estimate"]),
  kind:z.enum(["usage","cost"]),id:z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/),unit:z.enum(["USD","token","request"]),value:z.number(),billed:z.boolean()});
const reconciliationInput=z.strictObject({scope:id,start:time,end:time,work:z.int().nonnegative(),workComplete:z.boolean(),costComplete:z.boolean(),
  ledgerId:z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/),rows:z.array(reconciliationRow).max(128)});
const reconcileAnswer=z.strictObject({scope:id,window:interval,duplicates:z.int(),conflicts:z.int(),
  byLayer:z.array(z.strictObject({layer:z.enum(["provider","gateway","trace","estimate"]),
    rows:z.array(z.strictObject({id:z.string().max(128),kind:z.enum(["usage","cost"]),unit:z.enum(["USD","token","request"]),
      start:time,end:time,value:z.number(),billed:z.boolean()})).max(128)})).length(4),
  billedUSD:num,costPerWork:num,work:z.int(),matched:z.int(),tokenMismatch:z.int(),windowMismatch:z.int(),
  unmatchedGateway:z.int(),unmatchedTrace:z.int(),decision:z.enum(["conflict","inconclusive","matched_ledger"]),
  limitations:z.array(z.enum(["layers_not_additive","no_customer_attribution","trace_count_not_invoice"])).length(3)});
const changeAnswer=z.strictObject({decision:z.enum(["refused","inconclusive","unit_cost_increased","unit_cost_decreased","unit_cost_unchanged"]),delta:num,volumeOnly:num});
const compositeConfig=base.extend({before:reconciliationInput,after:reconciliationInput});
export const costPerWork=entry("ai_cost_per_work","Does cost per completed work unit rise after excluding duplicate evidence and missing ledger windows?",compositeConfig,
  z.strictObject({before:reconcileAnswer,after:reconcileAnswer,change:changeAnswer}),async(o)=>{
    check(o.before.scope===o.scope&&o.after.scope===o.scope&&o.before.end===o.after.start&&o.after.start===o.start&&o.after.end===o.end&&
      o.before.end-o.before.start===o.end-o.start,"scope_mismatch");
    const before=reconcileAI(o.before,o.before.rows),after=reconcileAI(o.after,o.after.rows);
    return {before,after,change:costChange(before,after)};
  },"local");
