// All records, destinations and provider responses are synthetic.
import {readFileSync} from "node:fs";
import {Readable} from "node:stream";
export const rows=JSON.parse(readFileSync(new URL("./cohorts.json",import.meta.url),"utf8"));
export const semantic={capability:"work.completed.v1",unit:"count",grain:"cohort_record",
  timeBasis:"completed_at_utc",aggregation:"sum_disjoint_records",scope:"shop",currency:null};
export const options=provider=>({source:"fixture-"+provider,semantic:{...semantic},
  before:[0,60],after:[60,120],cohorts:["fast","slow"],coverage:"complete"});
export const csvBytes=data=>Buffer.from("id,scope,cohort,at,numerator,denominator\r\n"+
  data.map(r=>[r.id,r.scope,r.cohort,r.at,r.numerator,r.denominator??""].join(",")).join("\r\n")+
  (data.length?"\r\n":""));
export const jsonBytes=data=>Buffer.from(JSON.stringify(data));
export function fixture(provider,data=rows,o=options(provider)){
  const calls=[], s={provider,selection:structuredClone(o),client:{},readOnly:true,serverLimits:true,
    meteredApproved:true,maxChargeMinor:1,costGuard:true,isolatedDecoder:true};
  const reply=()=>structuredClone(data);
  if(provider==="postgresql")s.client.query=async q=>{calls.push(q);return {rows:reply()};};
  if(provider==="mysql")s.client.execute=async(q,values)=>{calls.push({q,values});return [reply(),[]];};
  if(provider==="csv")s.bytes=data===rows?readFileSync(new URL("./cohorts.csv",import.meta.url)):csvBytes(data);
  if(provider==="json")s.bytes=jsonBytes(data);
  if(provider==="parquet"){
    // The 12-byte marker is deliberately NOT a real Parquet file. This fixture
    // exercises the driver contract; the separate optional test writes real Parquet.
    s.bytes=Buffer.from("PAR1....PAR1");
    s.parquetDriver={ParquetReader:{openBuffer:async bytes=>{
      calls.push({open:bytes.length});let i=0;
      return {getRowCount:()=>data.length,getSchema:()=>({fields:Object.fromEntries(
        ["id","scope","cohort","at","numerator","denominator"].map(k=>[k,{}]))}),
        getCursor:columns=>{calls.push({columns});return {next:async()=>i<data.length?structuredClone(data[i++]):null};},
        close:async()=>{calls.push("close");}};
    }}};
  }
  if(provider==="rest"||provider==="graphql"){
    s.endpoint="https://fixture.invalid/cohorts";s.operation="cohortEvidence";
    s.fetchImpl=async(url,request)=>{
      calls.push({url:String(url),request});
      const after=provider==="graphql"?JSON.parse(request.body).variables.after:url.searchParams.get("cursor");
      const nextCursor=after===null&&data.length>2?"page2":null;
      const page={rows:after===null?reply().slice(0,2):reply().slice(2),nextCursor};
      return Response.json(provider==="graphql"?{data:{cohortEvidence:page}}:page);
    };
  }
  if(provider==="s3"){
    Object.assign(s,{bucket:"fixture-bucket",key:"cohorts.csv",versionId:"fixture-v1",format:"csv",
      GetObjectCommand:class{constructor(input){this.input=input;}}});
    s.client.send=async(command,opts)=>{
      calls.push({input:command.input,opts});
      const bytes=csvBytes(data);
      return {VersionId:s.versionId,ContentLength:bytes.length,Body:Readable.from([bytes])};
    };
  }
  if(provider==="bigquery"){
    Object.assign(s,{maximumBytesBilled:1000000,project:"fixture-project",dataset:"fixture",location:"US"});
    s.client.createQueryJob=async q=>{calls.push(q);return [{getQueryResults:async opts=>{
      calls.push(opts);return [reply(),null,{jobComplete:true}];},cancel:async()=>{calls.push("cancel");}}];};
  }
  if(provider==="snowflake"){
    s.client.execute=q=>{calls.push(q);queueMicrotask(()=>q.complete(null,{},reply()));return {cancel:cb=>cb()};};
  }
  if(provider==="clickhouse"){
    s.maxScanBytes=1000000;
    s.client.query=async q=>{calls.push(q);return {json:async()=>reply()};};
  }
  if(provider==="mongodb"){
    s.collection={find:(query,opts)=>{calls.push({query,opts});return {
      toArray:async()=>reply(),close:async()=>{calls.push("close");}};}};
  }
  return {o,io:{now:120,source:s},s,calls};
}
