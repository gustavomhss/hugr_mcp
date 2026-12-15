import {readFileSync} from 'node:fs'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {z} from 'zod'
import {open} from '../interop/bridge.mjs'
import {collect,validate} from './mapping.mjs'
import {names,manifest} from './gate.mjs'

const config=JSON.parse(readFileSync(process.argv[2],'utf8'))
const upstream=await open({servers:config.candidates})
const server=new McpServer({name:'snapshot-adapter',version:'0.1.0'})
const current=manifest(upstream.catalog)
for(const [role,name] of Object.entries(names)) {
  const target=config.selected[role]
  const entry=target && upstream.catalog.find(e=>e.server===target.server && e.tool===target.tool && e.pin===target.pin)
  server.registerTool(name,{description:'Approved snapshot '+role,annotations:{readOnlyHint:true,destructiveHint:false},
    inputSchema:{org:z.string().min(1),snapshot:z.string().min(1)}},async (args,{signal})=>{
    try {
      if (!entry || config.manifest!==current || target.mapping.role!==role) throw Error('unavailable')
      const op=upstream.operation(signal)
      const plan=validate(entry.descriptor,target.mapping)
      const entries=await collect(plan,args,a=>op.call(target.server,target.tool,a))
      const text=JSON.stringify({entries,complete:true,next:null})
      if(Buffer.byteLength(text)>4000000)throw Error('size')
      return {content:[{type:'text',text}]}
    } catch {
      return {isError:true,content:[{type:'text',text:'incompatible_or_incomplete'}]}
    }
  })
}
process.stdin.once('end',()=>void upstream.close())
await server.connect(new StdioServerTransport())
