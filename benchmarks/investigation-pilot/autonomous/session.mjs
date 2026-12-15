import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createLocalServer} from '../../../packages/runtime/src/server.ts';
import {discovery} from '../../../packages/runtime/providers/pilot/host/discovery.mjs';

const runtime=createRequire(new URL('../../../packages/runtime/package.json',import.meta.url));
const {Client}=runtime('@modelcontextprotocol/sdk/client/index.js');
const {InMemoryTransport}=runtime('@modelcontextprotocol/sdk/inMemory.js');
const guides=new Map(['hugr-compose-query','hugr-compose-correlation','hugr-run-query'].map(name=>
  [name,readFileSync(new URL('../../../skills/'+name+'/SKILL.md',import.meta.url),'utf8')]));

export async function connect(scopes,fn) {
  return withTools(discovery(scopes,guides),fn);
}

export async function withTools(author,fn) {
  const clients=[],tools=[],routes=new Map();
  async function attach(registry) {
    const server=createLocalServer(registry);
    const client=new Client({name:'autonomous',version:'1'});
    clients.push({client,server});
    const [local,remote]=InMemoryTransport.createLinkedPair();
    await server.connect(remote);
    await client.connect(local);
    for(const {name,description,inputSchema} of (await client.listTools()).tools) {
      routes.set(name,client);
      tools.push({type:'function',function:{name,description,parameters:inputSchema}});
    }
  }
  async function call(name,args) {
    if(!routes.has(name)) return {error:'unknown_tool'};
    const reply=await routes.get(name).callTool({name,arguments:args});
    if(reply.isError) return {error:'tool_error'};
    if(author.accepted&&clients.length===1) await attach(author.accepted.session.tools);
    return reply.structuredContent;
  }
  try {
    await attach(author.tools);
    return await fn({tools,call,author});
  } finally {
    author.close();
    for(const {server,client} of clients) {await client.close();await server.close();}
  }
}
