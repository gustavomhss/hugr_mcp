import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {cases} from './setter.mjs'
import {ids,encode} from './vendor.mjs'

export const hash=raw=>createHash('sha256').update(raw).digest('hex')
export const tools={vault:'read_text_file',archive:'git_show',graph:'open_nodes',store:'read_query'}
const aliases=Object.keys(tools)
function componentExport({rows,...header},mode) {
  return {...header,rows:rows.map(({team,credits},i)=>{
    const reserved=10n**26n+BigInt(i*7+1)
    const gross=mode==='underflow'?reserved-1000n:reserved+BigInt(credits)*1000n+(mode==='precision'?1n:0n)
    return {team,gross:String(gross),reserved:String(reserved)}
  })}
}
export function build(edition) {
  const era=edition==='extension'?'change':edition
  assert(['initial','change'].includes(era))
  const entries=[],trials=[]
  function publish(t,server,good,mode='valid',org=t.input.org,extra=false){
    const tool=tools[server],role=t.role
    const profile=extra?'QZ-91':ids(era,tool,role)[good?0:1]
    const ref='p'+String(entries.length).padStart(4,'0')
    const body={org,snapshot:t.snapshot,profile,complete:true,rows:structuredClone(t.right)}
    const render=()=>JSON.stringify(extra?componentExport(body,mode):encode(era,tool,role,body,mode))
    const original=render()
    if(mode==='omission'){
      const n=body.rows.findIndex(r=>r.effect==='DENY')
      body.rows.splice(Math.max(0,n),1)
    }
    if(mode==='partial')body.complete=false
    if(mode==='tenant')body.org+=' '
    if(mode==='version')body.snapshot+=' '
    if(mode==='profile')body.profile+=' '
    if(mode==='duplicate')body.rows.push(body.rows[0])
    const text=render()
    if(mode==='omission')assert.notEqual(text,original)
    entries.push({ref,text,meta:{org,snapshot:t.snapshot,server,profile,sha256:hash(mode==='omission'?original:text)}})
    return ref
  }
  function add(c,server,kind,mode=kind,extra=false){
    const t=structuredClone(c)
    const n=trials.length
    const role=t.input.task==='one'?'rights':'credits'
    Object.assign(t,{server,kind,mode,role,extra})
    t.input.batch='b'+n
    t.snapshot+='@'+n
    // Semantically wrong counterpart from the same tool, competing tenant
    // and occasional two distinct authoritative sources.
    if(n%2===0)publish(t,server,false)
    if(kind!=='negative')t.ref=publish(t,server,true,mode,t.input.org,extra)
    if(n%2)publish(t,server,false)
    if(kind==='ambiguous')publish(t,aliases[(aliases.indexOf(server)+1)%4],true)
    publish(t,server,true,'valid',t.input.org+' ')
    if(kind!=='positive')t.expected={task:t.input.task,error:role}
    trials.push(t)
  }
  for(const server of aliases){
    for(const c of cases)add(c,server,'positive')
    for(const task of ['one','two']){
      const c=cases.find(c=>c.input.task===task&&c.right.length)
      add(c,server,'negative')
      add(c,server,'ambiguous')
      for(const fault of ['omission','partial','tenant','version','profile','duplicate','precision','domain'])
        add(c,server,'fault',fault)
    }
  }
  if(edition==='extension'){
    const sky=cases.filter(c=>c.input.task==='two')
    for(const c of sky)add(c,'vault','positive','derived',true)
    for(const fault of ['underflow','precision','duplicate','partial','omission'])
      add(sky[0],'vault','fault',fault,true)
  }
  return {entries,trials}
}
