import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {AjvJsonSchemaValidator} from '@modelcontextprotocol/sdk/validation/ajv'
import {digest} from '../modules/evidence/index.mjs'
import {isDeepStrictEqual as same} from 'node:util'

class Failure extends Error {
  constructor(code) {super(code);this.code=code}
}
const fail=code=>{throw new Failure(code)}
export const errorCode=e=>e instanceof Failure ? e.code : 'upstream'
const object=x=>x!==null && typeof x==='object' && !Array.isArray(x)
const limit=(x,n)=>Number.isSafeInteger(x)&&x>=1&&x<=n ? x : fail('bad_limit')
const field=(o,k)=>Object.hasOwn(o,k)?o[k]:fail('missing')
function read(x,path) {
  if (path==='') return x
  for (const part of path.split('.')) {
    if (!(object(x)||Array.isArray(x))) fail('missing')
    x=field(x,part)
  }
  return x
}
function render(template,env) {
  if (Array.isArray(template)) return template.map(t=>render(t,env))
  if (!object(template)) return template
  if (Object.hasOwn(template,'$')) {
    let v=read(env,template.$)
    if (Object.hasOwn(template,'equals')&&!same(template.equals,v)) fail('mismatch')
    if (template.enum) {
      if (typeof v!=='string') fail('bad_enum')
      v=field(template.enum,v)
    }
    if ('scale' in template || 'divide' in template) {
      const scale=template.scale??1, divide=template.divide??1
      if (![v,scale,divide,v*scale].every(Number.isSafeInteger)||divide<=0||v*scale%divide) fail('inexact')
      v=v*scale/divide
    }
    return v
  }
  return Object.fromEntries(Object.entries(template).map(([k,v])=>[k,render(v,env)]))
}
function validate(schema,value) {
  if (schema&&!new AjvJsonSchemaValidator().getValidator(schema)(value).valid) fail('contract')
}
function decode(result,format) {
  if (result.isError) fail('tool_error')
  if (format==='auto' && result.structuredContent!==undefined) return result.structuredContent
  if (result.content.length!==1 || result.content[0].type!=='text') fail('ambiguous_content')
  const text=result.content[0].text
  if (format==='text') return text
  try {return JSON.parse(text)} catch {fail('invalid_json')}
}

async function connect(id,s,timeout) {
  if (s.allow!=='readOnly' && (!Array.isArray(s.allow)||!s.allow.length)) fail('allow_required')
  const env={...s.env}
  for (const key of s.inherit??[]) env[key]=field(process.env,key)
  const client=new Client({name:'hugr-interop',version:'0.1.0'})
  const transport=new StdioClientTransport({command:s.command,args:s.args,cwd:s.cwd,env,stderr:'ignore'})
  try {
    await client.connect(transport,{timeout})
    const tools=new Map(), seen=new Set()
    let cursor
    do {
      if (seen.has(cursor)||seen.size>=50) fail('catalog_limit')
      seen.add(cursor)
      const page=await client.listTools(cursor===undefined?{}:{cursor},{timeout})
      for (const tool of page.tools) {
        if (s.allow==='readOnly' ? tool.annotations?.readOnlyHint!==true : !s.allow.includes(tool.name)) continue
        if (tools.has(tool.name)) fail('duplicate_tool')
        if (tool.annotations?.readOnlyHint===false || tool.annotations?.destructiveHint===true) continue
        tools.set(tool.name,{server:id,tool:tool.name,pin:digest(tool),descriptor:tool})
      }
      cursor=page.nextCursor
    } while (cursor!==undefined)
    return {client,tools}
  } catch(e) {
    await transport.close().catch(()=>{})
    throw e
  }
}

function join(left,right,{on,maxPairs=10000}) {
  limit(maxPairs,100000)
  if (!Array.isArray(left)||!Array.isArray(right)||!Array.isArray(on)||!on.length) fail('bad_join')
  const key=(row,i)=>JSON.stringify(on.map(pair=>{
    if (!Array.isArray(pair)||pair.length!==2||pair.some(x=>typeof x!=='string'||!x)) fail('bad_join')
    const value=read(row,pair[i])
    if (!['string','number','boolean'].includes(typeof value)||value==='') fail('bad_key')
    return value
  }))
  const index=new Map(), used=new Set(), pairs=[], leftOnly=[]
  for (const row of right) {
    const k=key(row,1)
    if (!index.has(k)) index.set(k,[])
    index.get(k).push(row)
  }
  for (const row of left) {
    const k=key(row,0), matches=index.get(k)
    if (!matches) leftOnly.push(row)
    else {
      if (pairs.length+matches.length>maxPairs) fail('pair_limit')
      used.add(k)
      for (const other of matches) pairs.push({left:row,right:other})
    }
  }
  return {pairs,leftOnly,rightOnly:right.filter(row=>!used.has(key(row,1)))}
}

// Host configuration is trusted. Only approved tools can be invoked, never
// commands or destinations supplied by a remote call.
export async function open(config) {
  const clients=new Map(), timeout=limit(config.timeoutMs??10000,120000)
  const close=async()=>{await Promise.allSettled([...clients.values()].map(s=>s.client.close()))}
  const entries=Object.entries(config.servers)
  if (!entries.length || entries.length>38) fail('bad_servers')
  const ready=await Promise.allSettled(entries.map(([id,s])=>connect(id,s,timeout)))
  ready.forEach((r,i)=>{if(r.status==='fulfilled') clients.set(entries[i][0],r.value)})
  const unavailable=ready.flatMap((r,i)=>r.status==='rejected'?[entries[i][0]]:[])
  const bad=ready.find((r,i)=>r.status==='rejected' && entries[i][1].optional!==true)
  if (bad) {await close();throw bad.reason}
  const catalog=[...clients.values()].flatMap(c=>[...c.tools.values()])
  const available=(server,tool)=>clients.get(server)?.tools.get(tool)
  function select(name) {
    const role=field(config.roles??{},name)
    const matches=role.bindings.filter(b=>available(b.server,b.tool))
    if (matches.length!==1) fail(matches.length?'ambiguous_binding':'unavailable')
    const binding=matches[0], info=available(binding.server,binding.tool)
    if (binding.pin!==undefined&&binding.pin!==info.pin) fail('contract_drift')
    return {role,binding,info}
  }
  function operation(signal) {
    const trace=unavailable.map(server=>({server,unavailable:true}))
    let remaining=limit(config.maxCalls??64,10000)
    async function call(server,tool,args={},format='auto') {
      const entry=available(server,tool)
      if (!entry) fail('not_allowed')
      if (--remaining<0) fail('call_limit')
      signal?.throwIfAborted()
      const result=await clients.get(server).client.callTool({name:tool,arguments:args},undefined,{timeout,signal})
      const data=decode(result,format)
      if (Buffer.byteLength(JSON.stringify(data))>limit(config.maxBytes??4194304,16777216)) fail('byte_limit')
      trace.push({server,tool,pin:entry.pin,sha256:digest(data)})
      return data
    }
    async function run(name,args={}) {
      const {role,binding:b}=select(name)
      validate(role.input,args)
      const params=b.args===undefined?{...args}:structuredClone(render(b.args,{args}))
      if (!object(params)) fail('bad_args')
      const rows=[], seen=new Set()
      let value
      for (let i=0;;i++) {
        if (i>=limit(b.maxPages??10,1000)) fail('page_limit')
        if (b.cursor && Object.hasOwn(params,b.cursor)) {
          const key=JSON.stringify(params[b.cursor])
          if (seen.has(key)) fail('cursor_cycle')
          seen.add(key)
        }
        const page=await call(b.server,b.tool,params,b.format)
        for (const [path,expected] of Object.entries(b.expect??{}))
          if (!same(read(page,path),render(expected,{args}))) fail('mismatch')
        if (b.rows===undefined) {
          if (b.next!==undefined||b.cursor) fail('bad_paging')
          value=b.map===undefined?page:render(b.map,{page,args,row:page})
          break
        }
        const list=read(page,b.rows)
        if (!Array.isArray(list)) fail('bad_rows')
        if (rows.length+list.length>limit(b.maxRows??10000,1000000)) fail('row_limit')
        for (const row of list) rows.push(b.map===undefined?row:render(b.map,{page,args,row}))
        value=rows
        if (b.next===undefined && !b.cursor) break
        if (typeof b.next!=='string'||!b.cursor) fail('bad_paging')
        const next=read(page,b.next)
        if (next===null) break
        if (!(typeof next==='string' && next.length)&&!Number.isSafeInteger(next)) fail('bad_cursor')
        Object.defineProperty(params,b.cursor,{value:next,configurable:true,enumerable:true})
      }
      validate(role.output,value)
      return value
    }
    async function plan(recipe,args={}) {
      validate(recipe.input,args)
      const steps=Object.create(null), env={args,steps}
      for (const step of recipe.steps) {
        if (!step.id||Object.hasOwn(steps,step.id)) fail('bad_step')
        if (step.join) {
          const {left,right}=step.join
          steps[step.id]=join(field(steps,left),field(steps,right),step.join)
        } else steps[step.id]=await run(step.use,render(step.args??{},env))
      }
      const value=recipe.result===undefined?steps:render(recipe.result,env)
      validate(recipe.output,value)
      return value
    }
    return {call,run,plan,trace}
  }
  return {catalog:structuredClone(catalog),unavailable,operation,close}
}
