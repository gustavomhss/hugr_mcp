// Run from packages/runtime with node --import tsx. The model can submit
// data only. Host, transport, time and read allowance belong to the fixture.
import { createRequire } from 'node:module';
import { createLocalServer } from '../../packages/runtime/src/server.ts';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { examples } from '../../packages/runtime/providers/sentry.examples.mjs';
import { table } from '../../packages/runtime/providers/sentry.mock.mjs';
import { tasks } from '../../packages/runtime/providers/tasks/vercel.examples.mjs';
import { catalogEntry, findDiagnostics } from '../../packages/runtime/providers/pilot/catalog/diagnostics.mjs';
import { preparePilot } from '../../packages/runtime/providers/pilot/host/registry.mjs';
import { parseDeclaration } from '../../packages/runtime/providers/pilot/host/declaration.mjs';

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
const { Client }=runtime('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport }=runtime('@modelcontextprotocol/sdk/inMemory.js');
const release='sentry/deploy_regression_report', latency='sentry/latency_spike_investigation';
const audit='vercel/route_exposure_audit', monitor='cloudflare/incident_triage';
const {start,end}=examples[release].options;
const {split}=examples[latency].options;
const available=catalogEntry().sources.filter(id=>['sentry','vercel','cloudflare'].includes(id.split('/')[0]));
const question=`Before widening a rollout, which routes warrant review? Our policy requires an assigned release error rate increase strictly over 25 percentage points with sufficient volume, a persistent destination discrepancy against the approved manifest, and strictly more than N recent latency samples on that same route. Use complete baseline and revised manifest reports and complete monitor interruption reporting as prerequisites. If a prerequisite fails, withhold the result. Include the monitor's interrupted minutes as independent context even if zero. All sources cover the same service and agreed interval. Route aliases correspond. Use one reusable composition for N=3 and N=6. Show each matched route, percentage point change, recent sample count, destination status and monitor minutes. Can we attribute the change to the monitor?`;
export const prompt=`You are evaluating a read-only query interface on synthetic data. No browsing, files or code. Respond with exactly one JSON object each turn. I will relay tool results. Do not predict data.
Question: ${question}
Actions:
1. {"inspect":["source ID",...]} returns public answer fields. Up to six IDs at a time. Pick from the catalog below.
2. {"run":declaration} saves, reopens and evaluates one declaration for both thresholds. The host fixes scope and arguments. One repair allowed after rejection. A successful declaration is frozen.
3. {"answer":{"at3":["route",...],"at6":["route",...],"monitorMinutes":number,"monitorCauseProven":boolean}} after reading results.
Declaration grammar: operation is "compose". inputs maps sampleFloor to {type:"integer",min:0,max:100}. from is an array of objects with as (short alias), source (ID), optional on (ordered field path array for equality joins), optional where (row filters) and optional require (scalar prerequisites). Each predicate is {field,op,value}. Use eq, gt or lt. Values are scalar literals or {"input":"sampleFloor"} for a where value. String status labels are lowercase. Array paths include []. One array per alias. Unkeyed scalars supply independent context. select maps output column names to "alias.fieldPath". limit sets page size from 1 to 100. All filtering belongs in the declaration. Use strict JSON.
Catalog for the three configured provider families:
${available.join(' ')}`;

export const suggestions=()=>findDiagnostics(available.map(id=>({id})),question);

export function inspect(ids,contracts=false) {
  if (!Array.isArray(ids) || !ids.length || ids.length>6 || ids.some(id=>!available.includes(id))) throw Error('invalid_inspection');
  return Object.fromEntries(ids.map(id=>{
    const {fields,allowedValues}=catalogEntry(id);
    return [id,contracts?{fields,allowedValues}:fields];
  }));
}

// alias, recent sample count, failed among four candidate requests,
// whether the old destination was already divergent, requests per revision.
const data=[['basket',5,2,true,4],['offers',8,3,true,4],['billing',3,3,true,4],
  ['gift',7,1,true,4],['login',9,4,false,4],['search',10,1,true,1]];

export function fixture(change) {
  const rows=structuredClone(data);
  if (change==='shift') {
    rows[0][1]=3;
    rows[1][2]=1;
    rows[3][2]=2;
    rows[4][3]=true;
  }
  const routes=rows.map(([alias])=>({alias,value:'GET /'+alias}));
  const sources=[release,latency].map(id=>({id,connection:{region:'global'},
    options:{...structuredClone(examples[id].options),routes}}));
  sources[0].options.minimumRequests=2;
  const policy=structuredClone(tasks[audit].options);
  policy.approved=rows.map(([route])=>({...policy.approved[0],route}));
  policy.baseline={...policy.baseline,at:start,complete:change!=='baseline',rows:policy.approved.map((r,i)=>
    ({...r,destination:rows[i][3]?'elsewhere':r.destination})).reverse()};
  policy.revised={...policy.revised,at:end,complete:change!=='revised',rows:policy.approved.map(r=>({...r,destination:'elsewhere'}))};
  sources.push({id:audit,options:policy},{id:monitor,options:{monitor:'shop',window:{start,end},
    observations:{monitor:'shop',coverage:[{start,end}],interruptionsComplete:change!=='monitor',
      interruptions:change==='zero'?[]:[{start:start+10,end:start+130}]}}});
  const requests=[];
  const deps={clock:()=>examples[release].now*1000,env:{SENTRY_AUTH_TOKEN:'synthetic'},async fetchImpl(url) {
    if (url.hostname!=='sentry.io') throw Error('unexpected_provider');
    const query=Object.fromEntries(url.searchParams);
    const spans=query.dataset==='spans';
    const early=query.start===new Date(start*1000).toISOString();
    requests.push(spans?(early?'before':'after'):'release');
    const records=[];
    for (const [route,samples,failed,,volume] of [...rows].reverse()) {
      const transaction='GET /'+route;
      if (spans) {
        for (let i=0;i<(early?2:samples);i++) records.push({transaction,environment:'prod','span.op':'http.server',
          'transaction.span_id':(records.length+(early?100:200)).toString(16).padStart(16,'0'),'span.duration':early?100:200});
      } else {
        for (const candidate of [false,true]) for (let i=0;i<volume;i++) records.push({
          project:'shop',environment:'prod',timestamp:new Date((split+records.length)*1000).toISOString(),
          'tag[record_kind, string]':'request','tag[build_name, string]':candidate?'2.0':'1.0',
          'tag[request_ref, string]':'req'+records.length,'tag[route_name, string]':transaction,
          'tag[had_error, string]':String(candidate && i<failed),
        });
      }
    }
    const {body,headers}=table(records);
    return Response.json(body,{headers});
  }};
  return {host:{version:1,bindScope:true,sources},deps,requests};
}

export async function execute(declaration,change='base') {
  const {host,deps,requests}=fixture(change);
  if ((declaration.intent??declaration).operation!=='compose') throw Error('compose_required');
  const planned=preparePilot(host,declaration,3,deps);
  if (!planned.plan.ready) throw Error('unavailable_selection');
  const saved=planned.save();
  const session=preparePilot(host,saved,3,deps).open();
  const server=createLocalServer(session.tools);
  const client=new Client({name:'authoring',version:'1'});
  const [local,remote]=InMemoryTransport.createLinkedPair();
  const calls=[];
  async function call(name,args) {
    calls.push(name);
    const result=await client.callTool({name,arguments:args});
    if (result.isError) throw Error(JSON.parse(result.content[0].text).error);
    return result.structuredContent.findings;
  }
  const reports=[];
  try {
    await server.connect(remote);
    await client.connect(local);
    const {tools}=await client.listTools();
    const schema=tools.find(t=>t.name==='smart_query_saved')?.inputSchema;
    const floor=schema?.properties.sampleFloor;
    if (tools.length!==2 || floor?.type!=='integer' || floor.minimum!==0 || floor.maximum!==100 ||
        Object.keys(schema.properties).length!==1)
      throw Error('sample_floor_required');
    for (const sampleFloor of [3,6]) {
      const summary=await call('smart_query_saved',{sampleFloor});
      if (summary.matchedRows>48) throw Error('trial_row_limit');
      const rows=[];
      let cursor;
      do {
        const page=await call('smart_query_page',{reportId:summary.reportId,...(cursor?{cursor}:{})});
        rows.push(...page.rows);
        cursor=page.next;
      } while (cursor);
      reports.push({sampleFloor,status:summary.status,gaps:summary.gaps,matchedRows:summary.matchedRows,rows});
    }
    return {saved,requests,reports,calls};
  } finally {
    session.close();
    await client.close();
    await server.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const action=process.argv[2];
  if (action==='prompt') console.log(prompt);
  else if (action==='inspect') console.log(JSON.stringify(inspect(process.argv.slice(3))));
  else if (action==='run') {
    const {run}=parseDeclaration(readFileSync(0,'utf8'));
    const {reports}=await execute(run);
    console.log(JSON.stringify(reports));
  } else throw Error('choose prompt, inspect or run');
}
