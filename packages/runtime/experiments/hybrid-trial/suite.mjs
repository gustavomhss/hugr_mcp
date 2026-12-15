import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {cases} from './setter.mjs'
import {ids,encode} from './vendor.mjs'

export const hash=raw=>createHash('sha256').update(raw).digest('hex')
export const tools={vault:'read_text_file',archive:'git_show',graph:'open_nodes',store:'read_query'}
const aliases=Object.keys(tools)
export function build(edition){
  assert(['initial','change','transfer','reuse'].includes(edition))
  const era=edition==='transfer'?'reuse':edition
  const entries=[],trials=[]
  function publish(t,server,good,mode='valid',org=t.input.org,extra=false){
    const role=t.role,tool=extra?'extra_'+role:tools[server]
    const profile=ids(era,tool,role)[good?0:1]
    const ref='w'+String(entries.length).padStart(5,'0')
    const body={org,snapshot:t.snapshot,profile,complete:true,rows:structuredClone(t.right)}
    const render=()=>JSON.stringify(encode(era,tool,role,body,mode))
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
  function add(c,server,kind,mode,extra,held){
    const t=structuredClone(c),n=trials.length
    const role=c.input.task==='one'?'rights':'credits'
    Object.assign(t,{role,kind,mode,server,extra,held})
    t.input.batch='q'+n
    t.snapshot+='.'+era+'.'+n
    if(n%2===0)publish(t,server,false,'valid',t.input.org,extra)
    if(kind!=='negative')t.ref=publish(t,server,true,mode,t.input.org,extra)
    if(n%2)publish(t,server,false,'valid',t.input.org,extra)
    if(kind==='ambiguous')publish(t,aliases[(aliases.indexOf(server)+1)%4],true)
    publish(t,server,true,'valid',t.input.org+' ',extra)
    if(kind!=='positive')t.expected={task:t.input.task,error:role}
    trials.push(t)
  }
  function battery(server,task,extra=false){
    const group=cases.filter(t=>t.input.task===task)
    assert.equal(group.length,4)
    for(const [i,c] of group.entries()){
      if(i===3&&era!=='reuse')continue
      add(c,server,'positive','valid',extra,i===3)
    }
    const c=group[extra?3:0]
    add(c,server,'negative','none',extra,false)
    add(c,server,'ambiguous','tie',extra,false)
    for(const fault of ['omission','partial','tenant','version','profile','duplicate','precision','domain'])
      add(c,server,'fault',fault,extra,false)
  }
  for(const server of aliases)for(const task of ['one','two'])battery(server,task)
  if(era==='reuse'){
    battery('archive','one',true)
    battery('graph','two',true)
  }
  // Transfer and assisted reuse share exactly the same dataset and scopes.
  return {entries,trials}
}
