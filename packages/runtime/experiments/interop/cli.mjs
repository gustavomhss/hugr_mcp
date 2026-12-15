import {readFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {createLocalServer} from '../../src/server.ts'
import {open,errorCode} from './bridge.mjs'

const [mode,path,name]=process.argv.slice(2)
function write(x){process.stdout.write(JSON.stringify(x)+'\n')}
async function main() {
  const config=JSON.parse(readFileSync(path,'utf8'))
  const session=await open(config)
  try {
    if (mode==='catalog') return write(session.catalog)
    if (mode==='serve') {
      const registry=new Map()
      for (const [id,recipe] of Object.entries(config.plans??{})) {
        if (!/^[\w.-]{1,128}$/.test(id)||recipe.input?.type!=='object'||recipe.input.additionalProperties!==false)
          throw Error('invalid_plan')
        registry.set(id,{descriptor:{name:id,description:recipe.description??id,inputSchema:recipe.input,
          annotations:{readOnlyHint:true,destructiveHint:false},
          outputSchema:{type:'object',properties:{value:recipe.output??{},trace:{type:'array'}},required:['value','trace']}},
          async invoke(args,signal) {
            const op=session.operation(signal)
            const data={value:await op.plan(recipe,args),trace:op.trace}
            const text=JSON.stringify(data)
            if (Buffer.byteLength(text)>1048576) throw Error('output_limit')
            return {structuredContent:data,content:[{type:'text',text}]}
          }})
      }
      if (!registry.size) throw Error('empty')
      const server=createLocalServer(registry,{serverInfo:{name:'hugr-interop',version:'0.1.0'}})
      const closed=new Promise(resolve=>{server.onclose=resolve;process.stdin.once('end',resolve)})
      await server.connect(new StdioServerTransport())
      await closed
      return
    }
    if (mode==='run') {
      const args=JSON.parse(readFileSync(0,'utf8')||'{}')
      const op=session.operation()
      return write({value:await op.plan(config.plans[name],args),trace:op.trace})
    }
    if (mode!=='pipe') throw Error('mode')
    for await (const line of createInterface({input:process.stdin})) {
      try {
        const request=JSON.parse(line), op=session.operation()
        if (request.catalog) {write({value:session.catalog});continue}
        const {server,tool,args,use,plan,format}=request
        const value=plan?await op.plan(config.plans[plan],args):use?await op.run(use,args):await op.call(server,tool,args,format)
        write({value,trace:op.trace})
      } catch(e) {write({error:errorCode(e)})}
    }
  } finally {await session.close()}
}
main().catch(e=>{write({error:errorCode(e)});process.exitCode=1})
