import {test} from 'node:test'
import assert from 'node:assert/strict'
import {z} from 'zod'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {create} from '@hugr/mcp'
import {capability} from '@hugr/contracts'
import {client} from '@hugr/http'
import {group,index,mapLimit,reconcile,sumInt} from '@hugr/data'
import {digest,evidence} from '@hugr/evidence'

test('contract runs locally and over MCP with identical validation',async()=>{
  const shape=z.strictObject({n:z.int()})
  const op=capability({name:'demo',description:'Typed echo',input:shape,output:shape,
    run:({n})=>n<0?{n:'bad'}:{n}})
  assert.deepEqual(await op.invoke({n:0}),{n:0})
  await assert.rejects(op.invoke({n:1,extra:true}))
  await assert.rejects(op.invoke({n:-1}))
  const opts={name:'smoke',tools:[op]}
  assert.throws(()=>create({...opts,tools:[op,op]}))
  const server=create(opts)
  const [a,b]=InMemoryTransport.createLinkedPair()
  const user=new Client({name:'demo',version:'1'})
  try {
    await server.connect(a)
    await user.connect(b)
    const call=args=>user.callTool({name:'demo',arguments:args})
    assert.equal((await user.listTools()).tools[0].annotations.readOnlyHint,true)
    assert.deepEqual((await call({n:2})).structuredContent,{n:2})
    assert.equal((await call({n:-1})).isError,true)
    assert.equal((await call({n:0,extra:true})).isError,true)
  } finally {await user.close();await server.close()}
})

const origin='https://offline.invalid'
test('same origin, opaque continuation, retry budget and cycle',async()=>{
  let n=0
  const api=client({origin,maxReads:3,retry:[429],fetchImpl:async(url,options)=>{
    assert.equal(options.redirect,'error')
    if (++n===1) return new Response(null,{status:429})
    if (n===2) return Response.json({items:[1],next:'a?b+'})
    assert.equal(url.searchParams.get('cursor'),'a?b+')
    return Response.json({items:[2],next:null})
  }})
  await assert.rejects(api.get('//wrong.invalid'),/invalid_path/)
  assert.deepEqual(await api.pages('/events'),[1,2])
  assert.equal(api.reads,3)
  await assert.rejects(api.get('/events'),/read_limit/)
  const loop=client({origin,fetchImpl:async()=>Response.json({items:[],next:'y'})})
  await assert.rejects(loop.pages('/'),/cursor_cycle/)
  assert.equal(loop.reads,2)
})

test('partial pages, denied access, size and cancellation fail closed',async()=>{
  const response=fetchImpl=>client({origin,fetchImpl,maxBytes:32})
  const denied=response(async()=>new Response(null,{status:403}))
  await assert.rejects(denied.get('/'),{status:403})
  assert.equal(denied.reads,1)
  await assert.rejects(response(async()=>Response.json('x'.repeat(40))).get('/'),/body_limit/)
  await assert.rejects(response(async()=>Response.json({items:[],next:1})).pages('/',{maxPages:1}),/page_limit/)
  const aborted=client({origin,signal:AbortSignal.abort()})
  await assert.rejects(aborted.get('/'))
  assert.equal(aborted.reads,0)
})

test('reconcile, reject conflicting duplicates and bound work',async()=>{
  const rows=[{id:'a'},{id:'b'},{id:'b'}]
  const key=x=>x.id
  const left=index(rows,key)
  assert.equal(group(rows,key).get('b').length,2)
  assert.throws(()=>index([...rows,{id:'a',value:1}],key))
  assert.deepEqual(reconcile(left,index([{id:'b'},{id:'c'}],key)),{
    leftOnly:[{id:'a'}],matched:[[{id:'b'},{id:'b'}]],rightOnly:[{id:'c'}]})
  assert.throws(()=>sumInt([Number.MAX_SAFE_INTEGER,1]))
  let active=0, peak=0
  const mapped=await mapLimit([1,2,3],2,async x=>{
    peak=Math.max(peak,++active)
    await Promise.resolve()
    active--
    return x*2
  })
  assert.deepEqual(mapped,[2,4,6])
  assert.equal(peak,2)
})

test('immutable evidence, canonical keys and conflicting reuse',()=>{
  const refs=evidence(1)
  assert.equal(refs.add('a','b',{b:1,a:0}).sha256,digest({a:0,b:1}))
  assert.throws(()=>refs.add('a','b',{a:1}))
  assert.throws(()=>refs.add('a','c',{}))
  assert.equal(refs.list().length,1)
})
