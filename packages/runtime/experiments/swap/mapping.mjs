import {isDeepStrictEqual as same} from 'node:util'
import {z} from 'zod'

const path=z.string().max(240)
const atom=z.union([z.string(),z.boolean(),z.number(),z.null()])
const positive=z.int().positive()
const paging=z.union([
  z.strictObject({kind:z.literal('single')}),
  z.strictObject({kind:z.literal('cursor'),path,initial:atom.optional(),end:atom.optional()}),
  z.strictObject({kind:z.enum(['offset','page']),initial:z.int().nonnegative(),path,stop:z.enum(['remaining','more','total'])})
])
const quote=z.string().trim().min(3)
const base={proof:z.strictObject({scope:quote,meaning:quote,coverage:quote}),
  args:z.record(z.string(),z.json()),rows:path,check:z.record(z.string(),atom),paging}
const schema=z.discriminatedUnion('role',[
  z.strictObject({...base,role:z.literal('rights'),time:z.enum(['iso','s','ms']),
    effects:z.record(z.string(),z.enum(['ALLOW','DENY','VOID'])),
    fields:z.strictObject({contract:path,revision:path,published:path,effect:path,id:path,master:path,market:path,start:path,end:path})}),
  z.strictObject({...base,role:z.literal('credits'),divide:positive.optional(),multiply:positive.optional(),
    fields:z.strictObject({team:path,credits:path})})
])
function ensure(x){if(!x) throw Error('invalid_evidence')}
function strings(x) {
  if (typeof x==='string') return [x]
  return x && typeof x==='object' ? Object.values(x).flatMap(strings):[]
}
export function validate(descriptor,p) {
  const spec=schema.parse(p)
  ensure(descriptor.annotations?.readOnlyHint===true && descriptor.annotations?.destructiveHint!==true)
  for (const part of Object.values(spec.proof)) ensure(strings(descriptor).some(v=>v.includes(part)))
  const vars=strings(spec.args)
  for (const v of ['$org','$snapshot','$cursor'])
    ensure(vars.filter(x=>x===v).length===(v==='$cursor'&&p.paging.kind==='single'?0:1))
  if(p.role==='rights') ensure(new Set(Object.values(p.effects)).size===3)
  ensure(new Set(Object.values(p.fields)).size===Object.keys(p.fields).length)
  return spec
}
function at(value,key) {
  if (key==='') return value
  for (const part of key.split('.')) {
    ensure(value!==null && typeof value==='object' && Object.hasOwn(value,part))
    value=value[part]
  }
  return value
}
function fill(value,env) {
  if (Array.isArray(value)) return value.map(v=>fill(v,env))
  if (value && typeof value==='object') return Object.fromEntries(Object.entries(value)
    .map(([k,v])=>[k,fill(v,env)]).filter(([,v])=>v!==undefined))
  return typeof value==='string' && Object.hasOwn(env,value)?env[value]:value
}
function id(v){ensure(typeof v==='string' && v.length>0);return v}
function nat(v) {
  if(typeof v==='string' && /^(0|[1-9]\d*)$/.test(v)) v=Number(v)
  ensure(Number.isSafeInteger(v)&&v>=0)
  return v
}
function instant(v,unit) {
  if (unit==='iso') {
    const m=/^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.0+)?(?:Z|[+-]\d\d:\d\d)$/.exec(id(v))
    ensure(m && new Date(m[1]+'T00:00:00Z').toISOString().slice(0,10)===m[1])
    v=Date.parse(v)
  } else {
    ensure(Number.isSafeInteger(v))
    if (unit==='s') v*=1000
  }
  ensure(Number.isSafeInteger(v)&&v%1000===0)
  return new Date(v).toISOString()
}
function normalize(row,p) {
  const get=k=>at(row,p.fields[k])
  if (p.role==='credits') {
    const credits=nat(nat(get('credits'))*(p.multiply??1))/(p.divide??1)
    return {team:id(get('team')),credits:nat(credits)}
  }
  const code=get('effect')
  ensure(['string','boolean','number'].includes(typeof code) && Object.hasOwn(p.effects,code))
  const state={effect:p.effects[code],revision:nat(get('revision')),contract:id(get('contract')),published:instant(get('published'),p.time)}
  if(state.effect==='VOID') return state
  const start=instant(get('start'),p.time),end=instant(get('end'),p.time)
  ensure(Date.parse(start)<Date.parse(end))
  return {...state,start,end,id:id(get('id')),market:id(get('market')),master:id(get('master'))}
}

export async function collect(p,{org,snapshot},call) {
  const {paging:g}=p, seen=new Set(), unique=new Set(), evidence=new Set(), entries=[]
  let cursor=g.initial??undefined,total
  for(let page=0;page<40;page++) {
    ensure(!seen.has(String(cursor)))
    seen.add(String(cursor))
    const env={$org:id(org),$snapshot:id(snapshot),$cursor:cursor}
    const answer=await call(fill(p.args,env))
    for (const [key,value] of Object.entries(p.check)) ensure(same(at(answer,key),fill(value,env)))
    const rows=at(answer,p.rows)
    ensure(Array.isArray(rows) && entries.length+rows.length<=20000)
    for(const row of rows) {
      const data=normalize(row,p)
      const key=p.role==='credits'?data.team:JSON.stringify([data.contract,data.revision])
      ensure(!unique.has(key))
      unique.add(key)
      if (data.id!==undefined){ensure(!evidence.has(data.id));evidence.add(data.id)}
      entries.push(data)
    }
    if(g.kind==='single') return entries
    const marker=at(answer,g.path)
    if(g.kind==='cursor') {
      if(same(marker,g.end===undefined?null:g.end))return entries
      ensure(typeof marker==='string'&&marker.length>0||Number.isSafeInteger(marker))
      cursor=marker
    } else {
      if (g.stop==='more') {
        ensure(typeof marker==='boolean')
        if(!marker)return entries
      } else {
        const count=nat(marker)+(g.stop==='remaining'?entries.length:0)
        ensure(Number.isSafeInteger(count)&&count>=entries.length&&(total===undefined||total===count))
        total=count
        if(count===entries.length)return entries
      }
      ensure(rows.length>0)
      cursor=nat(cursor+(g.kind==='page'?1:rows.length))
    }
  }
  throw Error('page_limit')
}
