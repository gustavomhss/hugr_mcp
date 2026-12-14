// Host-injected clients/resources only. No connection strings or destinations in MCP input.
import {createReadStream} from "node:fs";
import {need,fail,exact,compatible} from "./composer.mjs";
import {analyze,digest,validateOptions,MAX_ROWS,MAX_BYTES,MAX_PAGES,TIMEOUT} from "./cohort.mjs";
const N=MAX_ROWS+1;
const cols=["id","scope","cohort","at","numerator","denominator"];
const select=cols.join(", ");
const marks=Array(16).fill("?").join(",");
const params=o=>[o.semantic.scope,o.before[0],o.after[1]];
const padded=o=>[...params(o),...o.cohorts,...Array(16-o.cohorts.length).fill(null)];
const safeCodes=new Set(["invalid_contract","invalid_config","invalid_response","malformed_row",
  "scope_mismatch","window_mismatch","unsupported_metric","not_configured","access_denied","not_found",
  "rate_limited","timeout","response_too_large","row_limit","pagination_cycle","upstream_failed",
  "unbounded_cost","invalid_semantics","invalid_window","busy"]);
function sanitized(e,signal) {
  if(signal.aborted || ["AbortError","TimeoutError"].includes(e?.name)) return "timeout";
  if(safeCodes.has(e?.code)) return e.code;
  const code=e?.code, status=e?.status ?? e?.statusCode ?? e?.$metadata?.httpStatusCode;
  if([401,403].includes(status)||[13,18,"42501","28P01","ER_ACCESS_DENIED_ERROR","AccessDenied"].includes(code)) return "access_denied";
  if(status===429||["TooManyRequests","Throttling","ThrottlingException","rateLimitExceeded"].includes(code)) return "rate_limited";
  if(status===404||["NoSuchKey","NoSuchVersion"].includes(code)) return "not_found";
  if(["ETIMEDOUT","QUERY_TIMEOUT","57014"].includes(code)) return "timeout";
  if(code==="ERR_MODULE_NOT_FOUND") return "not_configured";
  return "upstream_failed";
}
const active=new WeakSet();let activeCount=0;
async function bounded(fn,signal,source) {
  signal.throwIfAborted();
  need(!active.has(source)&&activeCount<4,"busy");
  active.add(source);activeCount++;
  const work=Promise.resolve().then(()=>{signal.throwIfAborted();return fn(signal);})
    .finally(()=>{active.delete(source);activeCount--;});
  let abort;
  const stopped=new Promise((_,reject)=>{
    abort=()=>reject(Object.assign(new Error("timeout"),{code:"timeout"}));
    signal.addEventListener("abort",abort,{once:true});
    if(signal.aborted) abort();
  });
  try {const v=await Promise.race([work,stopped]);
    signal.throwIfAborted(); return v;
  } finally {signal.removeEventListener("abort",abort);}
}
function sourceFor(provider,o,io) {
  const s=io?.source;
  need(s?.provider===provider && s.selection && Number.isSafeInteger(io.now) &&
    o.after[1]<=io.now,"not_configured");
  const a=validateOptions(s.selection);
  need(a.source===o.source && compatible(a.semantic,o.semantic) &&
    a.before.every((v,i)=>v===o.before[i]) && a.after.every((v,i)=>v===o.after[i]) &&
    a.coverage===o.coverage && a.cohorts.length===o.cohorts.length &&
    a.cohorts.every(c=>o.cohorts.includes(c)),"scope_mismatch");
  return s;
}
function checkRows(rows) {
  need(Array.isArray(rows),"invalid_response");
  // Driver results are bounded by LIMIT and checked again here. Never truncate
  // silently: the extra witness row changes coverage.
  need(rows.length<=N,"row_limit");
  need(Buffer.byteLength(JSON.stringify(rows,(_,v)=>typeof v==="bigint"?String(v):v))<=MAX_BYTES,"response_too_large");
  return {rows,truncated:rows.length>MAX_ROWS};
}
async function streamBytes(body,signal,limit=MAX_BYTES) {
  need(body && typeof body[Symbol.asyncIterator]==="function","invalid_response");
  let size=0; const chunks=[];
  for await(const chunk of body) {
    signal.throwIfAborted();
    need(typeof chunk==="string" || chunk instanceof Uint8Array,"invalid_response");
    const b=Buffer.from(chunk); size+=b.length;
    need(size<=limit,"response_too_large"); chunks.push(b);
  }
  return Buffer.concat(chunks);
}
async function localBytes(s,signal) {
  if(s.bytes!==undefined) {
    need(s.bytes instanceof Uint8Array && s.bytes.length<=MAX_BYTES,"response_too_large");
    return Buffer.from(s.bytes);
  }
  need(typeof s.path==="string" && s.path.length>0,"not_configured");
  return streamBytes(createReadStream(s.path,{signal}),signal);
}
const utf8=b=>{try{return new TextDecoder("utf-8",{fatal:true}).decode(b);}catch{fail("invalid_response");}};
export function parseUniqueJSON(text) {
  try {
    const value=JSON.parse(text);
    // JSON.parse normally keeps the last repeated object member. Detect and
    // reject duplicate members before accepting the parsed representation.
    const tokens=/"(?:\\.|[^"\\])*"|[{}\[\]:,]|true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
    const stack=[]; let previous=null, m;
    while((m=tokens.exec(text))) {
      const t=m[0];
      if(t==="{") stack.push(new Set());
      else if(t==="[") stack.push(null);
      else if(t==="}"||t==="]") stack.pop();
      else if(t===":") {
        const set=stack.at(-1), key=JSON.parse(previous);
        need(set instanceof Set&&!set.has(key),"invalid_response");set.add(key);
      }
      previous=t;
    }
    return value;
  }catch{fail("invalid_response");}
}
export function readCSV(bytes) {
  const s=utf8(bytes); const rows=[]; let record=[],field="",state="start",header=false;
  function cell(){record.push(field);field="";state="start";}
  function line(){
    cell();
    if(!header){need(record.length===cols.length&&record.every((v,i)=>v===cols[i]),"invalid_response");header=true;}
    else {
      need(record.length===cols.length,"invalid_response");
      if(rows.length<N){const r=Object.fromEntries(cols.map((k,i)=>[k,record[i]]));
        if(r.denominator==="")r.denominator=null;rows.push(r);}
    }
    record=[];
  }
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(state==="quoted"){
      if(c==='"'){if(s[i+1]==='"'){field+='"';i++;}else state="closed";}
      else field+=c;
      continue;
    }
    if(c===","){cell();continue;}
    if(c==="\n"||c==="\r"){
      if(c==="\r"){need(s[i+1]==="\n","invalid_response");i++;}
      line();continue;
    }
    if(c==='"'){need(state==="start","invalid_response");state="quoted";continue;}
    need(state!=="closed","invalid_response");
    state="plain";field+=c;
  }
  need(state!=="quoted","invalid_response");
  if(record.length||field.length||state!=="start")line();
  need(header,"invalid_response");
  return {rows,truncated:rows.length>MAX_ROWS};
}
export function readJSON(bytes) {
  const rows=parseUniqueJSON(utf8(bytes));need(Array.isArray(rows),"invalid_response");
  return {rows:rows.slice(0,N),truncated:rows.length>MAX_ROWS};
}
async function readParquet(bytes,s,signal) {
  need(bytes.length>=12 && bytes.subarray(0,4).toString()==="PAR1" &&
    bytes.subarray(-4).toString()==="PAR1","invalid_response");
  // Decoder isolation (memory/CPU) is an explicit host prerequisite. The
  // optional library is not part of the stable runtime dependency graph.
  need(s.isolatedDecoder===true,"not_configured");
  const lib=s.parquetDriver ?? await import("parquetjs-lite");
  const Reader=lib.ParquetReader ?? lib.default?.ParquetReader;
  need(Reader?.openBuffer,"not_configured");
  const reader=await Reader.openBuffer(bytes);
  try {
    const count=Number(reader.getRowCount());
    need(Number.isSafeInteger(count)&&count>=0,"invalid_response");
    const fields=reader.getSchema()?.fields;
    need(fields&&cols.every(c=>Object.hasOwn(fields,c)),"invalid_response");
    const cursor=reader.getCursor(cols),rows=[];
    while(rows.length<N){signal.throwIfAborted();const r=await cursor.next();if(r===null)break;rows.push({...r,denominator:Object.hasOwn(r,"denominator")?r.denominator:null});}
    need(rows.length===Math.min(count,N),"invalid_response");
    return {...checkRows(rows),truncated:count>MAX_ROWS};
  }finally{await reader.close();}
}
async function decode(format,bytes,s,signal){
  if(format==="csv")return readCSV(bytes);
  if(format==="json")return readJSON(bytes);
  if(format==="parquet")return readParquet(bytes,s,signal);
  fail("invalid_config");
}
const pgSQL="SELECT "+select+" FROM hugr_cohort_evidence WHERE scope = $1 AND at >= $2 AND at < $3 AND cohort = ANY($4::text[]) ORDER BY id LIMIT 129";
const mysqlSQL="SELECT "+select+" FROM hugr_cohort_evidence WHERE scope = ? AND at >= ? AND at < ? AND cohort IN ("+marks+") ORDER BY id LIMIT 129";
const snowSQL="SELECT "+cols.map(c=>c+' AS "'+c+'"').join(", ")+" FROM hugr_cohort_evidence WHERE scope = ? AND at >= ? AND at < ? AND cohort IN ("+marks+") ORDER BY id LIMIT 129";
const bqSQL="SELECT "+select+" FROM `hugr_cohort_evidence` WHERE scope=@scope AND at>=@start AND at<@end AND cohort IN UNNEST(@cohorts) ORDER BY id LIMIT 129";
const chSQL="SELECT "+select+" FROM hugr_cohort_evidence WHERE scope={scope:String} AND at>={start:UInt64} AND at<{end:UInt64} AND cohort IN {cohorts:Array(String)} ORDER BY id LIMIT 129";
const named=o=>({scope:o.semantic.scope,start:o.before[0],end:o.after[1],cohorts:o.cohorts});
function readonly(s){need(s.readOnly===true&&s.serverLimits===true&&s.client,"not_configured");}
function paid(s){need(s.meteredApproved===true&&Number.isSafeInteger(s.maxChargeMinor)&&s.maxChargeMinor>0&&
  s.maxChargeMinor<=10000&&s.costGuard===true,"unbounded_cost");}
async function postgres(s,o){
  readonly(s);
  const r=await s.client.query({text:pgSQL,values:[...params(o),o.cohorts],query_timeout:TIMEOUT});
  return checkRows(r.rows);
}
async function mysql(s,o){
  readonly(s);
  const [rows]=await s.client.execute({sql:mysqlSQL,timeout:TIMEOUT},padded(o));
  return checkRows(rows);
}
async function bigquery(s,o,signal){
  readonly(s);paid(s);
  need(Number.isSafeInteger(s.maximumBytesBilled)&&s.maximumBytesBilled>0&&s.maximumBytesBilled<=1000000000&&
    typeof s.project==="string"&&typeof s.dataset==="string"&&typeof s.location==="string","unbounded_cost");
  const [job]=await s.client.createQueryJob({query:bqSQL,params:named(o),useLegacySql:false,
    maximumBytesBilled:String(s.maximumBytesBilled),jobTimeoutMs:TIMEOUT,
    defaultDataset:{projectId:s.project,datasetId:s.dataset},location:s.location});
  const cancel=()=>{Promise.resolve().then(()=>job.cancel()).catch(()=>{});};
  signal.addEventListener("abort",cancel,{once:true});if(signal.aborted)cancel();
  try{
    signal.throwIfAborted();
    const [rows,nextQuery,apiResponse]=await job.getQueryResults({autoPaginate:false,maxResults:N,timeoutMs:TIMEOUT});
    return {...checkRows(rows),truncated:rows.length>MAX_ROWS||Boolean(nextQuery)||Boolean(apiResponse?.pageToken)||
      apiResponse?.jobComplete===false};
  }finally{signal.removeEventListener("abort",cancel);}
}
async function snowflake(s,o,signal){
  readonly(s);paid(s);
  return new Promise((resolve,reject)=>{
    let statement, done=false;
    const abort=()=>{if(!done)statement?.cancel?.(()=>{});};
    signal.addEventListener("abort",abort,{once:true});
    const cleanup=()=>{done=true;signal.removeEventListener("abort",abort);};
    try{
      statement=s.client.execute({sqlText:snowSQL,binds:padded(o),streamResult:false,
        complete(err,_,rows){cleanup();if(err)reject(err);else{try{resolve(checkRows(rows));}catch(e){reject(e);}}}});
      if(signal.aborted)abort();
    }catch(e){cleanup();reject(e);}
  });
}
async function clickhouse(s,o,signal){
  readonly(s);
  need(Number.isSafeInteger(s.maxScanBytes)&&s.maxScanBytes>0&&s.maxScanBytes<=1000000000,"unbounded_cost");
  if(s.metered===true)paid(s);
  const response=await s.client.query({query:chSQL,query_params:named(o),format:"JSONEachRow",
    abort_signal:signal,clickhouse_settings:{readonly:1,max_execution_time:10,max_result_rows:N,
      result_overflow_mode:"throw",max_bytes_to_read:s.maxScanBytes,read_overflow_mode:"throw"}});
  return checkRows(await response.json());
}
async function mongodb(s,o,signal){
  readonly(s);
  need(s.collection?.find,"not_configured");
  const cursor=s.collection.find({scope:o.semantic.scope,at:{$gte:o.before[0],$lt:o.after[1]},
    cohort:{$in:o.cohorts}},{projection:{_id:0,...Object.fromEntries(cols.map(k=>[k,1]))},
      sort:{id:1},limit:N,maxTimeMS:TIMEOUT,signal});
  try{return checkRows(await cursor.toArray());}finally{await cursor.close();}
}
const gql="query CohortEvidence($scope:String!,$start:Int!,$end:Int!,$cohorts:[String!]!,$first:Int!,$after:String){cohortEvidence(scope:$scope,start:$start,end:$end,cohorts:$cohorts,first:$first,after:$after){rows{id scope cohort at numerator denominator} nextCursor}}";
async function http(s,o,signal,graphql){
  need(s.readOnly===true&&s.operation==="cohortEvidence","not_configured");
  const base=new URL(s.endpoint);
  need(base.protocol==="https:"&&!base.username&&!base.password&&!base.hash&&!base.search,"invalid_config");
  if(graphql)need(o.after[1]<=2147483647,"invalid_window");
  let cursor=null,remaining=MAX_BYTES;const seen=new Set(),rows=[];
  for(let page=0;page<MAX_PAGES;page++){
    const url=new URL(base),first=Math.min(64,N-rows.length);
    const headers={...s.headers,accept:"application/json"};
    let body;
    if(graphql){headers["content-type"]="application/json";
      body=JSON.stringify({query:gql,variables:{...named(o),first,after:cursor}});}
    else{
      for(const [k,v] of Object.entries(named(o)))for(const x of Array.isArray(v)?v:[v])url.searchParams.append(k,String(x));
      url.searchParams.set("limit",String(first));if(cursor!==null)url.searchParams.set("cursor",cursor);
    }
    const r=await (s.fetchImpl??fetch)(url,{method:graphql?"POST":"GET",headers,body,
      redirect:"error",credentials:"omit",signal});
    if(!r.ok){await r.body?.cancel?.();throw Object.assign(new Error("upstream_failed"),{status:r.status});}
    if(Number(r.headers?.get("content-length"))>remaining){await r.body?.cancel?.();fail("response_too_large");}
    const bytes=await streamBytes(r.body,signal,remaining);remaining-=bytes.length;
    let p=parseUniqueJSON(utf8(bytes));
    if(graphql){need(!Object.hasOwn(p,"errors")&&p.data?.cohortEvidence,"invalid_response");p=p.data.cohortEvidence;}
    exact(p,["rows","nextCursor"]);
    need(Array.isArray(p.rows)&&p.rows.length<=first,"invalid_response");
    rows.push(...p.rows);
    cursor=p.nextCursor;
    if(cursor===null)return {...checkRows(rows),truncated:rows.length>MAX_ROWS};
    need(typeof cursor==="string"&&/^[A-Za-z0-9_.=-]{1,256}$/.test(cursor),"invalid_response");
    need(!seen.has(cursor),"pagination_cycle");seen.add(cursor);
    if(rows.length>=N)break;
  }
  return {...checkRows(rows),truncated:true};
}
async function s3(s,o,signal){
  readonly(s);paid(s);
  need(typeof s.bucket==="string"&&typeof s.key==="string"&&typeof s.versionId==="string"&&s.versionId.length>0,
    "not_configured");
  const Command=s.GetObjectCommand??(await import("@aws-sdk/client-s3")).GetObjectCommand;
  const r=await s.client.send(new Command({Bucket:s.bucket,Key:s.key,VersionId:s.versionId}),{abortSignal:signal});
  need(r.VersionId===s.versionId,"scope_mismatch");
  if(r.ContentLength!==undefined)need(Number.isSafeInteger(r.ContentLength)&&r.ContentLength>=0&&r.ContentLength<=MAX_BYTES,"response_too_large");
  const bytes=await streamBytes(r.Body,signal);
  if(r.ContentLength!==undefined)need(bytes.length===r.ContentLength,"invalid_response");
  return decode(s.format,bytes,s,signal);
}
export const providers=Object.freeze(["postgresql","mysql","rest","graphql","csv","json","parquet","s3","bigquery","snowflake","clickhouse","mongodb"]);
const operations={
  postgresql:postgres,mysql,rest:(s,o,signal)=>http(s,o,signal,false),
  graphql:(s,o,signal)=>http(s,o,signal,true),
  csv:async(s,o,signal)=>decode("csv",await localBytes(s,signal),s,signal),
  json:async(s,o,signal)=>decode("json",await localBytes(s,signal),s,signal),
  parquet:async(s,o,signal)=>decode("parquet",await localBytes(s,signal),s,signal),
  s3,bigquery,snowflake,clickhouse,mongodb
};
export async function collectProvider(provider,options,io){
  need(providers.includes(provider),"invalid_config");
  const o=structuredClone(validateOptions(options)),s=sourceFor(provider,o,io);
  const signal=AbortSignal.any([AbortSignal.timeout(TIMEOUT),...(io.signal?[io.signal]:[])]);
  try{
    if(s.metered===true)paid(s);
    const r=await bounded(sig=>operations[provider](s,o,sig),signal,s);
    return analyze(o,r.rows,r.truncated);
  }catch(e){fail(sanitized(e,signal));}
}

/** Explicit metadata owned by the selected adapter; never generated from a tool name. */
export function declaration(provider,options,io) {
  need(providers.includes(provider),"invalid_config");
  const o=validateOptions(options),s=sourceFor(provider,o,io);
  const metered=["s3","bigquery","snowflake"].includes(provider)||s.metered===true;
  if(metered)paid(s);
  return {name:"candidate_"+provider+"_cohort_shift",id:"01-data/"+provider+"_cohort",
    ...structuredClone(o.semantic),population:digest({scope:o.semantic.scope,cohorts:[...o.cohorts].sort()}),
    cost:{requests:["rest","graphql"].includes(provider)?MAX_PAGES:
      provider==="bigquery"?3:provider==="snowflake"?2:1,
      bytes:MAX_BYTES,millis:TIMEOUT,chargeMinor:metered?s.maxChargeMinor:0}};
}
