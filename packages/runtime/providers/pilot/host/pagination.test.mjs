import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createLocalServer} from '../../../src/server.ts';
import {parseDeclaration} from './declaration.mjs';
import {preparePilot} from './registry.mjs';
import {pagedSession} from './pagination.mjs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const host=()=>JSON.parse(read('../../../examples/build-growth.json'));
const query=()=>{
  const q=parseDeclaration(read('../planner/examples/compose-build.yaml'));
  q.from[0].where[0].value=-1;
  q.limit=1;
  return q;
};
const summary='smart_query_saved',page='smart_query_page';
const guide=r=>r._meta['hugr/pagination'];
const invoke=(s,name,args={})=>s.tools.get(name).invoke(args,new AbortController().signal);
function open(q,raw=host()) {
  const prepared=preparePilot(raw,q);
  return pagedSession(prepared.open(),prepared.save());
}
function failure(r,code) {
  assert.equal(r.isError,true);
  const data=JSON.parse(r.content[0].text);
  assert.equal(data.error,code);
  return data.hint;
}

test('MCP guides first and subsequent pages without changing observation envelopes',async()=>{
  const run=open(query());
  const client=new Client({name:'pages',version:'1'}),server=createLocalServer(run.tools);
  const [local,remote]=InMemoryTransport.createLinkedPair();
  const call=(name,args={})=>client.callTool({name,arguments:args});
  try {
    await server.connect(remote);
    await client.connect(local);
    const advertised=(await client.listTools()).tools.find(tool=>tool.name===page);
    assert.match(advertised.description,/Omit cursor on the first page/);
    failure(await call(page),'summary_required');
    const report=await call(summary);
    assert.equal(guide(report).action,'first');
    assert.equal(report.structuredContent.findings.matchedRows,2);
    assert.match(failure(await call(page,{cursor:'X'.repeat(48)}),'invalid_cursor'),/Omit cursor/);
    const first=await call(page);
    const {next}=first.structuredContent.findings;
    assert.equal(guide(first).action,'next');
    assert.ok(next);
    failure(await call(page),'invalid_cursor');
    assert.equal(guide(await call(summary)).action,'next');
    const last=await call(page,{cursor:next});
    assert.equal(last.structuredContent.findings.next,null);
    assert.equal(guide(last).action,'stop');
    assert.equal(guide(await call(summary)).reason,'end_of_report');
    failure(await call(page,{cursor:next}),'end_of_report');
    for(const r of [report,first,last]) assert.deepEqual(JSON.parse(r.content[0].text),r.structuredContent);
  } finally {run.close();await client.close();await server.close();}
});

test('changed inputs invalidate the prior report, its cursor and terminal state',async()=>{
  const q=query();
  q.inputs={minDelta:{type:'integer',min:-1,max:100}};
  q.from[0].where[0].value={input:'minDelta'};
  const run=open(q);
  try {
    const saved=minDelta=>invoke(run,summary,{minDelta});
    const before=await saved(-1);
    const reportId=before.structuredContent.findings.reportId;
    assert.match(guide(before).hint,/reportId/);
    failure(await invoke(run,page),'invalid_report');
    const first=await invoke(run,page,{reportId});
    const cursor=first.structuredContent.findings.next;
    assert.ok(cursor);
    const empty=await saved(50);
    assert.equal(empty.structuredContent.findings.matchedRows,0);
    assert.equal(guide(empty).reason,'no_matches');
    failure(await invoke(run,page,{reportId,cursor}),'no_matches');
    const current=(await saved(-1)).structuredContent.findings.reportId;
    assert.notEqual(reportId,current);
    failure(await invoke(run,page,{reportId,cursor}),'invalid_report');
    failure(await invoke(run,page,{reportId:current,cursor}),'invalid_cursor');
    assert.equal(guide(await invoke(run,page,{reportId:current})).action,'next');
  } finally {run.close();}
});

test('inconclusive results name safe guard paths, withhold host and predicate values and stop paging',async()=>{
  const q=query();
  q.from[1].require.push({field:'project',op:'eq',value:'privateTarget'});
  const run=open(q);
  try {
    const result=await invoke(run,summary);
    assert.equal(result.structuredContent.findings.matchedRows,null);
    assert.deepEqual(guide(result).checkRequirements,[{index:1,fields:['complete','project']}]);
    assert.equal(guide(result).reason,'inconclusive');
    assert.doesNotMatch(JSON.stringify(guide(result)),/store|privateTarget/);
    failure(await invoke(run,page),'inconclusive');
  } finally {run.close();}
});

test('only one page can consume a position and a retired session cannot resume',async()=>{
  const run=open(query());
  try {
    await invoke(run,summary);
    const [first,duplicate]=await Promise.all([invoke(run,page),invoke(run,page)]);
    assert.ok(first.structuredContent.findings.next);
    failure(duplicate,'busy');
  } finally {run.close();}
  failure(await invoke(run,page),'session_closed');
  failure(await invoke(run,summary),'session_closed');
});

test('mapped service histories stop on a measured zero even when no row was requested',async()=>{
  const q=parseDeclaration(read('../planner/examples/service-incidents.yaml'));
  const raw=JSON.parse(read('../../../examples/pilot/services.json'));
  raw.evidence.incidents=[];
  const run=open(q,raw);
  try {
    const report=await invoke(run,summary);
    assert.equal(report.structuredContent.findings.matchedServices,0);
    assert.equal(guide(report).reason,'no_matches');
    failure(await invoke(run,page),'no_matches');
  } finally {run.close();}
});
