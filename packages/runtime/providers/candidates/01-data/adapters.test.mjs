import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {collectProvider,providers,readCSV,readJSON,declaration} from "./adapters.mjs";
import {analyze,MAX_BYTES,MAX_ROWS} from "./cohort.mjs";
import {fixture,rows,options,csvBytes,jsonBytes} from "./fixtures.mjs";
const run=(p,f)=>collectProvider(p,f.o,f.io);
const expect=(p,f,code)=>assert.rejects(()=>run(p,f),{code});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12, a+" vs "+b);
for(const p of providers)test(p+" projects the same synthetic decision",async()=>{
  const f=fixture(p),a=await run(p,f);
  assert.equal(a.before.numerator,100);assert.equal(a.after.numerator,66);
  assert.equal(a.before.denominator,200);assert.equal(a.after.denominator,300);
  assert.equal(a.comparison.countDelta,-34);
  close(a.comparison.rawDelta,-0.28);close(a.comparison.withinDelta,0);
  close(a.comparison.mixDelta,-0.28);close(a.comparison.volumeDelta,50);
  close(a.comparison.rateRelatedCountDelta,-84);
  assert.equal(a.observations.before.value,100);assert.equal(a.observations.after.value,66);
  assert.equal(a.observations.after.coverage,"complete");
  assert.match(a.evidence,/^[a-f0-9]{64}$/);assert.deepEqual(a.gaps,[]);
  assert.ok(Buffer.byteLength(JSON.stringify(a))<18000);
  assert.equal(declaration(p,f.o,f.io).capability,"work.completed.v1");
  if(p==="postgresql"){
    assert.equal(f.calls.length,1);assert.match(f.calls[0].text,/WHERE scope = \$1.*ANY\(\$4::text\[\]\).*LIMIT 129/);
    assert.deepEqual(f.calls[0].values,["shop",0,120,["fast","slow"]]);
    assert.equal(f.calls[0].query_timeout,10000);
  }else if(p==="mysql"){
    assert.match(f.calls[0].q.sql,/WHERE scope = \?.*LIMIT 129/);
    assert.equal(f.calls[0].values.length,19);assert.deepEqual(f.calls[0].values.slice(0,5),["shop",0,120,"fast","slow"]);
  }else if(p==="rest"||p==="graphql"){
    assert.equal(f.calls.length,2);assert.equal(f.calls[0].request.redirect,"error");
    assert.equal(f.calls[0].request.method,p==="rest"?"GET":"POST");
    if(p==="rest")assert.equal(new URL(f.calls[1].url).searchParams.get("cursor"),"page2");
    else{const body=JSON.parse(f.calls[1].request.body);assert.match(body.query,/^query CohortEvidence/);
      assert.equal(body.variables.after,"page2");assert.equal(body.variables.scope,"shop");}
  }else if(p==="s3"){
    assert.deepEqual(f.calls[0].input,{Bucket:"fixture-bucket",Key:"cohorts.csv",VersionId:"fixture-v1"});
  }else if(p==="bigquery"){
    assert.equal(f.calls[0].maximumBytesBilled,"1000000");assert.equal(f.calls[1].autoPaginate,false);
    assert.deepEqual(f.calls[0].params,{scope:"shop",start:0,end:120,cohorts:["fast","slow"]});
  }else if(p==="snowflake"){
    assert.equal(f.calls[0].binds.length,19);assert.match(f.calls[0].sqlText,/LIMIT 129$/);
  }else if(p==="clickhouse"){
    assert.equal(f.calls[0].clickhouse_settings.readonly,1);assert.equal(f.calls[0].clickhouse_settings.max_bytes_to_read,1000000);
    assert.deepEqual(f.calls[0].query_params,{scope:"shop",start:0,end:120,cohorts:["fast","slow"]});
  }else if(p==="mongodb"){
    assert.deepEqual(f.calls[0].query,{scope:"shop",at:{$gte:0,$lt:120},cohort:{$in:["fast","slow"]}});
    assert.equal(f.calls[0].opts.limit,129);assert.equal(f.calls.at(-1),"close");
  }else if(p==="parquet"){
    assert.deepEqual(f.calls[1].columns,["id","scope","cohort","at","numerator","denominator"]);
    assert.equal(f.calls.at(-1),"close");
  }
});
test("real local file selection, CSV and JSON distinct readers",async()=>{
  const d=mkdtempSync(join(tmpdir(),"hugr-data-fixture-"));
  try{
    for(const p of ["csv","json"]){
      const f=fixture(p),path=join(d,p);
      writeFileSync(path,p==="csv"?csvBytes(rows):jsonBytes(rows));delete f.s.bytes;f.s.path=path;
      assert.equal((await run(p,f)).comparison.countDelta,-34);
    }
  }finally{rmSync(d,{recursive:true,force:true});}
});
test("counterexample: within-cohort regression",()=>{
  const data=structuredClone(rows);data[2].numerator=6;data[3].numerator=29;
  const a=analyze(options("csv"),data);
  close(a.comparison.withinDelta,-0.15);assert.ok(a.comparison.mixDelta<0);
});
test("zero and unknown denominators do not become zero rates; count remains known",()=>{
  const data=structuredClone(rows);data[3].denominator=null;
  let a=analyze(options("json"),data);
  assert.equal(a.comparison.status,"inconclusive");assert.equal(a.comparison.rawDelta,null);
  assert.equal(a.comparison.countDelta,-34);assert.ok(a.gaps.includes("missing_denominator"));
  data[3].denominator=0;data[3].numerator=0;a=analyze(options("json"),data);
  assert.ok(a.gaps.includes("zero_denominator"));assert.equal(a.after.cohorts[1].rate,null);
  assert.equal(a.comparison.withinDelta,null);
});
test("known zero count is not missing",()=>{
  const data=rows.map(r=>({...r,numerator:0}));const a=analyze(options("csv"),data);
  assert.equal(a.observations.after.value,0);assert.equal(a.observations.after.coverage,"complete");
  assert.equal(a.comparison.countDelta,0);
});
test("empty and missing cohort are not complete",()=>{
  const a=analyze(options("csv"),[]);assert.equal(a.observations.before.coverage,"absent");
  assert.equal(a.observations.before.value,null);
  const b=analyze(options("csv"),rows.slice(0,3));assert.ok(b.gaps.includes("missing_cohort"));
  assert.equal(b.observations.after.value,null);
});
test("duplicate keys invalidate totals, even if identical",()=>{
  const a=analyze(options("json"),[...rows,rows[0]]);
  assert.equal(a.duplicateKeys,1);assert.ok(a.gaps.includes("duplicate_key"));
  assert.equal(a.comparison.countDelta,null);assert.equal(a.observations.after.value,null);
});
test("scope and [start,end) boundary",()=>{
  for(const r of [{...rows[0],scope:"other"},{...rows[0],cohort:"other"},{...rows[0],at:120}]){
    assert.throws(()=>analyze(options("csv"),[r]),{code:"scope_mismatch"});
  }
  assert.throws(()=>analyze(options("csv"),[{...rows[0],numerator:101}]),{code:"malformed_row"});
  assert.throws(()=>analyze(options("csv"),[{...rows[0],denominator:undefined}]),{code:"malformed_row"});
  assert.throws(()=>analyze(options("csv"),[{...rows[0],extra:1}]),{code:"invalid_contract"});
});
test("selection expansion fails before driver call",async()=>{
  const f=fixture("postgresql");f.o.semantic.scope="other";
  await expect("postgresql",f,"scope_mismatch");assert.equal(f.calls.length,0);
});
test("source partial and truncation",async()=>{
  const o=options("csv");o.coverage="partial";
  assert.equal((await run("csv",fixture("csv",rows,o))).observations.after.value,null);
  const data=Array.from({length:MAX_ROWS+1},(_,i)=>({...rows[i%4],id:"record"+i}));
  const a=await run("csv",fixture("csv",data));
  assert.ok(a.gaps.includes("truncated"));assert.equal(a.rowsRead,128);assert.equal(a.observations.after.value,null);
});
test("large input byte bound",async()=>{
  const f=fixture("json");f.s.bytes=Buffer.alloc(MAX_BYTES+1);await expect("json",f,"response_too_large");
});
test("strict CSV grammar and JSON member uniqueness",()=>{
  const header="id,scope,cohort,at,numerator,denominator\n";
  const one=readCSV(Buffer.from(header+'"a0",shop,fast,0,1,\n'));
  assert.equal(one.rows[0].denominator,null);assert.equal(one.rows[0].id,"a0");
  for(const tail of ['"unclosed,shop,fast,0,1,2','"a"bad,shop,fast,0,1,2',"a,shop,fast,0,1"])assert.throws(
    ()=>readCSV(Buffer.from(header+tail)),{code:"invalid_response"});
  assert.throws(()=>readJSON(Buffer.from('[{"id":"a","id":"b"}]')),{code:"invalid_response"});
  assert.throws(()=>readJSON(Buffer.from("{oops")),{code:"invalid_response"});
  assert.throws(()=>readJSON(Buffer.from("{}")),{code:"invalid_response"});
});
for(const p of ["rest","graphql"]){
  for(const status of [401,403,429])test(p+" HTTP "+status+" sanitized",async()=>{
    const f=fixture(p);f.s.fetchImpl=async()=>new Response("never leak", {status});
    await expect(p,f,status===429?"rate_limited":"access_denied");
  });
}
test("database denial and driver failure do not leak exception text",async()=>{
  const f=fixture("postgresql");f.s.client.query=async()=>{throw Object.assign(new Error("secret"),{code:"42501"});};
  await expect("postgresql",f,"access_denied");
  f.s.client.query=async()=>{throw Error("secret");};await expect("postgresql",f,"upstream_failed");
});
test("REST cursor cycle rejected; pagination cap inconclusive",async()=>{
  const f=fixture("rest");f.s.fetchImpl=async()=>Response.json({rows:[],nextCursor:"repeat"});
  await expect("rest",f,"pagination_cycle");
  let i=0;f.s.fetchImpl=async()=>Response.json({rows:i===0?rows:[],nextCursor:"p"+(++i)});
  const a=await run("rest",f);assert.equal(i,4);assert.ok(a.gaps.includes("truncated"));assert.equal(a.comparison.countDelta,null);
});
test("GraphQL partial response never complete",async()=>{
  const f=fixture("graphql");f.s.fetchImpl=async()=>Response.json({data:{cohortEvidence:{rows,nextCursor:null}},errors:[{message:"denied"}]});
  await expect("graphql",f,"invalid_response");
});
test("S3 version mismatch and absent metered approval",async()=>{
  const f=fixture("s3");f.s.client.send=async()=>({VersionId:"other"});
  await expect("s3",f,"scope_mismatch");f.s.meteredApproved=false;
  await expect("s3",f,"unbounded_cost");
});
for(const p of ["bigquery","snowflake","clickhouse"])test(p+" budget guard",async()=>{
  const f=fixture(p);if(p==="clickhouse")delete f.s.maxScanBytes;else f.s.maxChargeMinor=Infinity;
  await expect(p,f,"unbounded_cost");assert.equal(f.calls.length,0);
});
test("BigQuery unconsumed next page is partial",async()=>{
  const f=fixture("bigquery");f.s.client.createQueryJob=async()=>[{getQueryResults:async()=>[rows,{pageToken:"more"}]}];
  const a=await run("bigquery",f);assert.ok(a.gaps.includes("truncated"));assert.equal(a.comparison.countDelta,null);
});
test("caller abort before collection and during a hanging read",async()=>{
  const f=fixture("rest"),controller=new AbortController();
  f.io.signal=controller.signal;controller.abort();
  await expect("rest",f,"timeout");assert.equal(f.calls.length,0);
  const g=fixture("rest"),c=new AbortController();g.io.signal=c.signal;
  g.s.fetchImpl=async()=>new Promise((_,reject)=>c.signal.addEventListener("abort",()=>reject(c.signal.reason),{once:true}));
  const promise=run("rest",g);setTimeout(()=>c.abort(),10);
  await assert.rejects(promise,{code:"timeout"});
});
test("same source cannot collect concurrently",async()=>{
  const f=fixture("postgresql");let release;
  f.s.client.query=()=>new Promise(resolve=>{release=()=>resolve({rows});});
  const pending=run("postgresql",f);
  await new Promise(resolve=>setImmediate(resolve));
  await expect("postgresql",f,"busy");release();assert.equal((await pending).comparison.countDelta,-34);
});
test("Parquet real file round trip when optional driver is installed",async t=>{
  let lib;try{lib=await import("parquetjs-lite");}catch(e){if(e.code==="ERR_MODULE_NOT_FOUND"){t.skip("optional parquetjs-lite not installed");return;}throw e;}
  const parquet=lib.default??lib,d=mkdtempSync(join(tmpdir(),"hugr-parquet-")),path=join(d,"cohorts.parquet");
  try{
    const schema=new parquet.ParquetSchema({id:{type:"UTF8"},scope:{type:"UTF8"},cohort:{type:"UTF8"},
      at:{type:"INT64"},numerator:{type:"INT64"},denominator:{type:"INT64",optional:true}});
    const writer=await parquet.ParquetWriter.openFile(schema,path);
    for(const r of rows)await writer.appendRow(r);await writer.close();
    const f=fixture("parquet");delete f.s.parquetDriver;f.s.bytes=readFileSync(path);
    assert.equal((await run("parquet",f)).comparison.countDelta,-34);
  }finally{rmSync(d,{recursive:true,force:true});}
});
