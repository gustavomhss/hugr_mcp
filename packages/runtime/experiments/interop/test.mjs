import assert from 'node:assert/strict'
import {test} from 'node:test'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

const build=process.argv[2]
const {open}=await import(pathToFileURL(join(build,'bridge.mjs')))
const source=id=>({command:process.execPath,args:[fileURLToPath(new URL('fixture.mjs',import.meta.url)),id],allow:'readOnly'})
const page={tool:'scan',rows:'records',next:'next',cursor:'after'}
const convert=(server,unit,scale)=>({...page,server,expect:{unit},map:{id:{$:'row.id'},ms:{$:'row.n',scale}}})
const config={servers:{old:source('old'),owners:source('owners')},roles:{
  measure:{bindings:[convert('old','s',1000),convert('fresh','ms',1)]},
  owners:{bindings:[{...page,server:'owners'}]}
},plans:{report:{description:'Find owners',input:{type:'object',properties:{},additionalProperties:false},
  steps:[{id:'a',use:'measure'},{id:'b',use:'owners'},{id:'j',join:{left:'a',right:'b',on:[['id','id']]}}],
  result:{$:'steps.j'}}}}
const target={pairs:[3000,4000].flatMap(ms=>['A','B'].map(person=>({left:{id:'x',ms},right:{id:'x',person}}))),
  leftOnly:[{id:'y',ms:5000}],rightOnly:[{id:'z',person:'C'}]}
test('unchanged plan, either binding, pagination, many-to-many and both unmatched sets',async()=>{
  for (const id of ['old','fresh']) {
    const session=await open({...config,servers:{[id]:source(id),owners:source('owners')}})
    try {
      assert.equal(session.catalog.length,2)
      const op=session.operation()
      assert.deepEqual(await op.plan(config.plans.report),target)
      assert.equal(op.trace.length,4)
      await assert.rejects(op.call(id,'disabled'),/not_allowed/)
      await assert.rejects(op.run('measure',{loop:true}),/cursor_cycle/)
      await assert.rejects(op.plan(config.plans.report,{surprise:1}),/contract/)
      const limited=structuredClone(config.plans.report)
      limited.steps[2].join.maxPairs=3
      await assert.rejects(op.plan(limited),/pair_limit/)
    } finally {await session.close()}
  }
})
test('overlapping bindings, wrong units, drift and shared budgets fail closed',async()=>{
  const cfg=structuredClone(config)
  cfg.servers.fresh=source('fresh')
  cfg.maxCalls=1
  cfg.roles.wrong={bindings:[convert('old','ms',1)]}
  cfg.roles.changed={bindings:[{...page,server:'old',pin:'different'}]}
  const session=await open(cfg)
  try {
    await assert.rejects(session.operation().run('measure'),/ambiguous_binding/)
    await assert.rejects(session.operation().run('wrong'),/mismatch/)
    await assert.rejects(session.operation().run('changed'),/contract_drift/)
    await assert.rejects(session.operation().run('owners'),/call_limit/)
  } finally {await session.close()}
})
test('a plain MCP client can call the full chain via one tool',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bridge-'))
  writeFileSync(join(dir,'host.json'),JSON.stringify(config))
  const client=new Client({name:'consumer',version:'1'})
  try {
    await client.connect(new StdioClientTransport({command:process.execPath,args:[join(build,'cli.mjs'),'serve',join(dir,'host.json')]}))
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['report'])
    const res=await client.callTool({name:'report',arguments:{}})
    assert.deepEqual(res.structuredContent.value,target)
    assert.equal(res.structuredContent.trace.length,4)
    assert.equal((await client.callTool({name:'report',arguments:{x:1}})).isError,true)
  } finally {await client.close()}
})
