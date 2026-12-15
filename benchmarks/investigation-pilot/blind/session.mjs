// One fresh pilot session per observation. No model-supplied host or path.
import {createRequire} from 'node:module';
import {isDeepStrictEqual as same} from 'node:util';
import {createHash} from 'node:crypto';
import {createLocalServer} from '../../../packages/runtime/src/server.ts';
import {preparePilot} from '../../../packages/runtime/providers/pilot/host/registry.mjs';

const runtime=createRequire(new URL('../../../packages/runtime/package.json',import.meta.url));
const {Client}=runtime('@modelcontextprotocol/sdk/client/index.js');
const {InMemoryTransport}=runtime('@modelcontextprotocol/sdk/inMemory.js');
export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const summaryName='smart_query_saved',pageName='smart_query_page';

export async function observe(fixture,saved,fn) {
  const {host,reads,deps,args={}}=fixture;
  const session=preparePilot(host,structuredClone(saved),reads,deps).open();
  const server=createLocalServer(session.tools);
  const client=new Client({name:'blind-checkout',version:'1'});
  const [local,remote]=InMemoryTransport.createLinkedPair();
  try {
    await server.connect(remote);
    await client.connect(local);
    const listing=await client.listTools();
    const tools=listing.tools.map(({name,description,inputSchema})=>({
      type:'function',function:{name,description,parameters:inputSchema},
    }));
    const observed={calls:[],summary:null,rows:[],complete:false};
    let next,reportId;
    const pageArgs=()=>({...reportId?{reportId}:{},...next?{cursor:next}:{}});
    async function call(name,params) {
      const item={name};
      observed.calls.push(item);
      if(name===summaryName) {
        item.args=params;
        if(observed.summary||!same(params,args)) return {error:'unexpected_inputs_or_repeat'};
      } else if(name===pageName) {
        // Log the identity check and rebind fresh server handles on replay.
        item.bound=!!observed.summary&&same(params,pageArgs());
        if(!item.bound||observed.complete) return {error:'unexpected_page'};
      } else return {error:'unknown_tool'};
      const response=await client.callTool({name,arguments:params});
      if(response.isError) return {error:'tool_error'};
      const data=response.structuredContent.findings;
      if(name===summaryName) {
        observed.summary=data;
        reportId=data.reportId;
        const count=data.matchedRows??data.matchedOrders??data.matchedApplications;
        observed.complete=data.status==='inconclusive'||count===0;
      } else {
        if(data.returned!==data.rows.length||data.reportId!==reportId)
          return {error:'invalid_page_metadata'};
        item.returned=data.returned;
        next=data.next;
        observed.rows.push(...data.rows);
        observed.complete=next===null;
        if(observed.complete&&data.total!==observed.rows.length)
          return {error:'invalid_total'};
      }
      return {response:response.structuredContent};
    }
    return await fn({tools,observed,call,pageArgs});
  } finally {session.close();await client.close();await server.close();}
}

export async function replay(fixture,saved) {
  return observe(fixture,saved,async({observed,call,pageArgs})=>{
    let step=await call(summaryName,fixture.args??{});
    while(!step.error&&!observed.complete&&observed.calls.length<1001)
      step=await call(pageName,pageArgs());
    if(step.error||!observed.complete) throw Error(step.error??'page_limit');
    return observed;
  });
}
