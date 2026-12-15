import {z} from 'zod'
import {isDeepStrictEqual as same} from 'node:util'
import {createHash} from 'node:crypto'

export const sha=x=>createHash('sha256').update(x).digest('hex')
export function check(ok,code='invalid_export'){if(!ok)throw Error(code)}
const text=z.string().min(1).max(256)
const path=z.array(z.union([text,z.int().nonnegative()])).min(1).max(12)
const shape=keys=>z.strictObject(Object.fromEntries(keys.split(' ').map(k=>[k,path])))
const common={
  id:text, tool:text, descriptor:z.string().regex(/^[a-f0-9]{64}$/),
  args:z.record(text,z.enum(['path','repo','revision','names','select','org','snapshot'])),
  codec:z.enum(['text','graph','chunks']),
  envelope:shape('org snapshot profile complete rows')
}
export const requirements={
  rights:{scope:'org',version:'snapshot',coverage:'all-revisions',identity:'contract-revision',
    clock:'published',interval:'half-open'},
  credits:{scope:'org',version:'snapshot',coverage:'opening-net',identity:'team',
    pool:'all-telescopes',absent:'zero'}
}
const claims=role=>z.strictObject(Object.fromEntries(Object.keys(requirements[role]).map(k=>[k,text])))
const code=z.union([text,z.int()])
const rights=z.strictObject({...common,role:z.literal('rights'),claims:claims('rights'),
  fields:shape('contract revision published effect id master market start end'),
  codes:z.strictObject({ALLOW:code,DENY:code,VOID:code}),time:z.enum(['s','ms','us','iso'])})
const credits=z.strictObject({...common,role:z.literal('credits'),claims:claims('credits'),
  fields:shape('team credits'),unitsPerCredit:z.int().positive()})
export const schema=z.strictObject({version:z.literal('semantic-export/1'),
  profiles:z.array(z.discriminatedUnion('role',[rights,credits])).min(1).max(256)})
const unique=values=>check(new Set(values.map(v=>JSON.stringify(v))).size===values.length,'duplicate_binding')
export function compile(raw) {
  check(typeof raw==='string'&&Buffer.byteLength(raw)<=1048576,'invalid_manifest')
  const {profiles}=schema.parse(JSON.parse(raw))
  unique(profiles.map(p=>p.id))
  for(const p of profiles){
    unique(Object.values(p.envelope))
    unique(Object.values(p.fields))
    if(p.codes)unique(Object.values(p.codes))
    check(Object.keys(p.args).length>0,'empty_binding')
  }
  return new Map(profiles.map(p=>[p.id,p]))
}

export function select(profiles,sources,role,org,snapshot) {
  check(Object.hasOwn(requirements,role),'unknown_role')
  const matches=[]
  for(const s of sources){
    if(s.org!==org||s.snapshot!==snapshot)continue
    const p=profiles.get(s.profile)
    check(p,'unbound_profile')
    if(p.role===role&&same(p.claims,requirements[role]))matches.push({p,s})
  }
  check(matches.length===1,matches.length?'ambiguous':'unsupported')
  return matches[0]
}

function get(value,path) {
  for(const part of path){
    check(value!==null&&typeof value==='object'&&Array.isArray(value)===(typeof part==='number')&&Object.hasOwn(value,part))
    value=value[part]
  }
  return value
}
function unsigned(v){
  if(typeof v==='number')check(Number.isSafeInteger(v)&&v>=0)
  else check(typeof v==='string'&&/^(0|[1-9][0-9]{0,39})$/.test(v))
  return BigInt(v)
}
function integer(v){
  check(v<=BigInt(Number.MAX_SAFE_INTEGER))
  return Number(v)
}
function instant(v,unit){
  if(unit==='iso'){
    check(typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/.test(v)&&new Date(v).toISOString()===v)
    return v
  }
  const n=unsigned(v),scale={s:1n,ms:1000n,us:1000000n}[unit]
  check(n%scale===0n)
  const iso=new Date(integer(n/scale*1000n)).toISOString()
  check(iso.length===24)
  return iso
}
export function identifier(x){check(typeof x==='string'&&x.length>0&&x.isWellFormed());return x}
export function normalize(p,s,raw) {
  check(typeof raw==='string'&&raw.isWellFormed()&&sha(raw)===s.sha256,'digest_mismatch')
  const body=JSON.parse(raw)
  for(const k of ['org','snapshot','profile'])check(get(body,p.envelope[k])===s[k],'wrong_scope')
  check(get(body,p.envelope.complete)===true,'incomplete')
  const rows=get(body,p.envelope.rows)
  check(Array.isArray(rows)&&rows.length<=20000)
  const keys=new Set(),ids=new Set()
  function remember(set,key){check(!set.has(key),'duplicate_row');set.add(key)}
  return rows.map(row=>{
    const field=k=>get(row,p.fields[k])
    const id=k=>identifier(field(k))
    if(p.role==='credits'){
      const team=id('team'),n=unsigned(field('credits')),scale=BigInt(p.unitsPerCredit)
      remember(keys,team)
      check(n%scale===0n,'fractional_credit')
      return {team,credits:integer(n/scale)}
    }
    const contract=id('contract'),revision=integer(unsigned(field('revision')))
    remember(keys,JSON.stringify([contract,revision]))
    const effect=Object.keys(p.codes).find(k=>p.codes[k]===field('effect'))
    check(effect,'unknown_effect')
    const time=k=>instant(field(k),p.time)
    const record={contract,revision,effect,published:time('published')}
    if(effect==='VOID')return record
    const start=time('start'),end=time('end'),ref=id('id')
    remember(ids,ref)
    check(start<end,'bad_interval')
    return {...record,start,end,id:ref,master:id('master'),market:id('market')}
  })
}
