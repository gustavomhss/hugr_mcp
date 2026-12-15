// A plain official-SDK server. It knows nothing about the bridge.
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {z} from 'zod'
const server=new McpServer({name:'fixture',version:'1'})
const name=process.argv[2]
const data={old:{samples:[{id:'x',n:3},{id:'x',n:4},{id:'y',n:5}],unit:'s'},
  fresh:{samples:[{id:'x',n:3000},{id:'x',n:4000},{id:'y',n:5000}],unit:'ms'},
  owners:{samples:[{id:'x',person:'A'},{id:'x',person:'B'},{id:'z',person:'C'}],unit:'name'}}
server.registerTool('scan',{description:name,inputSchema:{after:z.string().optional(),loop:z.boolean().optional()},
  annotations:{readOnlyHint:true}},({after,loop})=>{
  const {unit,samples}=data[name]
  const result={unit,records:after?samples.slice(1):samples.slice(0,1),next:after&&!loop?null:'more'}
  return {content:[{type:'text',text:JSON.stringify(result)}]}
})
server.registerTool('disabled',{annotations:{readOnlyHint:false},inputSchema:{}},()=>({content:[]}))
await server.connect(new StdioServerTransport())
