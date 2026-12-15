// Exercise the run skill with actual MCP descriptors and ephemeral pages.
// All scenarios use synthetic fixtures and fixed queries.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { createLocalServer } from '../../packages/runtime/src/server.ts';
import { preparePilot } from '../../packages/runtime/providers/pilot/host/registry.mjs';
import { parseDeclaration } from '../../packages/runtime/providers/pilot/host/declaration.mjs';
import { museRequest } from './authoring-trial.mjs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
const {Client}=runtime('@modelcontextprotocol/sdk/client/index.js');
const {InMemoryTransport}=runtime('@modelcontextprotocol/sdk/inMemory.js');
export function example() {
  const yaml=read('../../skills/hugr-compose-query/references/authoring.md').split('```yaml\n')[1].split('```')[0];
  return {host:JSON.parse(read('../../packages/runtime/examples/build-growth.json')),query:parseDeclaration(yaml)};
}
const task=`Use the saved query on synthetic data to list all build stages that slowed by more than 5 seconds and their increases. How many bytes of project growth were reported for the project? Then check how many stages slowed by strictly more than 50 seconds. Use one tool call per turn. Return just a JSON object with keys stages (object mapping stage name to seconds), projectGrowthBytes (number), above50 (count or null if unknown), synthetic (boolean).`;
export async function runSaved(request) {
  const {host,query}=example();
  const stages=host.sources.find(s=>s.id==='vercel/build_cache_health').options.records.at(-1).stages;
  stages.find(s=>s.stage==='install').seconds=35;
  query.limit=1;
  return evaluateSaved(request,{host,query,task,
    expected:{stages:{compile:50,install:15},projectGrowthBytes:30,above50:0,synthetic:true},
    path:[{seconds:5,matched:2},{returned:1,more:true},{returned:1,more:false},{seconds:50,matched:0}]});
}
export async function evaluateSaved(request,{host,query,task,expected,path,reads=0,deps,withSkill=true}) {
  const saved=preparePilot(host,query,reads,deps).save();
  const session=preparePilot(host,saved,reads,deps).open();
  const server=createLocalServer(session.tools);
  const client=new Client({name:'saved-trial',version:'1'});
  const [local,remote]=InMemoryTransport.createLinkedPair();
  try {
    await server.connect(remote);
    await client.connect(local);
    const listing=await client.listTools();
    const tools=listing.tools.map(({name,description,inputSchema})=>({
      type:'function',function:{name,description,parameters:inputSchema},
    }));
    const guide=withSkill?'\nUsage skill\n'+read('../../skills/hugr-run-query/SKILL.md'):'';
    const messages=[{role:'user',content:task+guide}];
    const calls=[];
    for (let turn=0;turn<6;turn++) {
      const {message,done_reason}=await request(messages,tools);
      if (done_reason!=='stop'||message.tool_calls.length>1) return {calls,pass:false,reason:'protocol'};
      if (!message.tool_calls.length) {
        let answer;
        try { answer=JSON.parse(message.content); } catch { return {calls,pass:false,reason:'format'}; }
        const correct=same(answer,expected);
        const verified=same(calls,path);
        return {calls,answer,correct,verified,pass:correct && verified};
      }
      const {name,arguments:args}=message.tool_calls[0].function;
      if (!session.tools.has(name)) return {calls,pass:false,reason:'unknown_tool'};
      const reply=await client.callTool({name,arguments:args});
      if (reply.isError) return {calls,pass:false,reason:'invalid_call'};
      const f=reply.structuredContent.findings;
      calls.push(name==='smart_query_saved'?{...args,matched:f.matchedRows}:
        {returned:f.returned,more:f.next!==null});
      messages.push(message,{role:'tool',tool_name:name,content:JSON.stringify(reply.structuredContent)});
    }
    return {calls,pass:false,reason:'turn_limit'};
  } finally {
    session.close();
    await client.close();
    await server.close();
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const {request,usage}=museRequest(true);
  console.log(JSON.stringify({...await runSaved(request),usage},null,2));
}
