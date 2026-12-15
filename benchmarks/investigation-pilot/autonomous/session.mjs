import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createLocalServer} from '../../../packages/runtime/src/server.ts';
import {discovery} from './legacy.mjs';

const runtime=createRequire(new URL('../../../packages/runtime/package.json',import.meta.url));
const {Client}=runtime('@modelcontextprotocol/sdk/client/index.js');
const {InMemoryTransport}=runtime('@modelcontextprotocol/sdk/inMemory.js');
export const guides=new Map(['hugr-compose-query','hugr-compose-correlation','hugr-run-query'].map(name=>
  [name,readFileSync(new URL('../../../skills/'+name+'/SKILL.md',import.meta.url),'utf8')]));

export async function connect(scopes,fn) {
  return withTools(discovery(scopes,guides),fn);
}

export async function withTools(author,fn,{current=false}={}) {
  let active;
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
    if(current&&reply.isError) {
      try {
        const {error,hint}=JSON.parse(reply.content[0].text);
        if(typeof error==='string') return {error,...typeof hint==='string'?{hint}:{}};
      } catch { /* No unstructured SDK messages in the conversation. */ }
    }
    if(reply.isError) return {error:'tool_error'};
    if(author.accepted&&active!==author.accepted.session) {
      if(active) {
        const old=clients.pop();
        await old.client.close();
        await old.server.close();
        for(const key of active.tools.keys()) routes.delete(key);
        tools.splice(author.tools.size);
      }
      active=author.accepted.session;
      await attach(active.tools);
    }
    const pagination=reply._meta?.['hugr/pagination'];
    if(current&&pagination) return {...reply.structuredContent,pagination};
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
