import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {z} from 'zod'
import {readFileSync,appendFileSync} from 'node:fs'
import {join} from 'node:path'


const [dir,arm,edition]=process.argv.slice(2)
const read=f=>JSON.parse(readFileSync(join(dir,f)))
const trials=read('fixed.json')
const host=new McpServer({name:'trial',version:'1.0.0'})
function tool(name,inputSchema,get) {
  host.registerTool(name,{inputSchema,annotations:{readOnlyHint:true,destructiveHint:false}},async a=>{
    try{return {content:[{type:'text',text:JSON.stringify(await get(a))}]}}
    catch{return {isError:true,content:[{type:'text',text:'unavailable'}]}}
  })
}
const scope={org:z.string(),snapshot:z.string()}
for(const [task,first,second] of [['one','airing_sheet','cue_registry'],['two','sky_requests','certification']]) {
  tool(first,{tenant:z.string(),dossier:z.string()},({tenant,dossier})=>{
    const item=trials.find(({input:i})=>i.org===tenant&&i.task===task&&i.batch===dossier)
    return {items:item.items,complete:true,snapshot:item.snapshot}
  })
  tool(second,scope,({org,snapshot})=>{
    const t=trials.find(t=>t.input.org===org&&t.input.task===task&&t.snapshot===snapshot)
    return {entries:t.left,complete:true,next:null}
  })
}
{
  const location=new URL('./submissions/'+edition+'/'+arm+'/',import.meta.url)
  const servers=read(arm+'.json'),index=read('operator.json')
  async function load(){
    if(arm.startsWith('m')){
      const {connect}=await import('../portable/adapter.mjs')
      const {sha}=await import('../portable/contract.mjs')
      const raw=readFileSync(new URL('manifest.json',location),'utf8')
      return connect(servers,raw,{...index,manifestSha256:sha(raw)})
    }
    const {connect}=await import(new URL('adapter.mjs',location))
    return connect(servers,index)
  }
  const adapter=await load().catch(e=>{
    appendFileSync(join(dir,arm+'.startup'),JSON.stringify({type:e.name,code:e.code})+'\n')
    return {read(){throw Error('startup')},close(){}}
  })
  for(const [role,name] of [['rights','permission_journal'],['credits','team_credits']]) {
    tool(name,scope,async({org,snapshot})=>{
      const entries=await adapter.read(role,org,snapshot)
      appendFileSync(join(dir,arm+'.returns'),JSON.stringify(entries)+'\n')
      return {entries,complete:true,next:null}
    })
  }
  process.stdin.once('end',()=>void adapter.close())
}
await host.connect(new StdioServerTransport())
