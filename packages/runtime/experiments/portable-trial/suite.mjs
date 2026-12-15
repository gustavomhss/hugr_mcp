import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {cases} from './setter.mjs'
export const hash=x=>createHash('sha256').update(x).digest('hex')
export const tools={vault:'read_text_file',archive:'git_show',graph:'open_nodes',store:'read_query'}
const required={
  credits:{scope:'org',version:'snapshot',coverage:'opening-net',identity:'team',pool:'all-telescopes',absent:'zero'},
  rights:{scope:'org',version:'snapshot',coverage:'all-revisions',identity:'contract-revision',clock:'published',interval:'half-open'}
}
function pack(paths,values) {
  const container=k=>Number.isInteger(k)?[]:{}
  const obj=container(Object.values(paths)[0][0])
  for(const [key,val] of Object.entries(values)){
    const path=paths[key]
    let current=obj
    for(const [i,k] of path.entries()){
      assert.equal(Array.isArray(current),typeof k==='number')
      if(i===path.length-1){
        assert(!Object.hasOwn(current,k))
        Object.defineProperty(current,k,{value:val,enumerable:true,writable:true})
      }else{
        if(!Object.hasOwn(current,k))Object.defineProperty(current,k,{value:container(path[i+1]),enumerable:true})
        current=current[k]
      }
    }
  }
  return obj
}
function encode(p,record,i,mode){
  const v={...record}
  if(p.role==='rights'){
    v.effect=p.codes[v.effect]
    if(i%2===0)v.revision=String(v.revision)
    for(const k of ['published','start','end'])if(v[k]&&p.time!=='iso')
      v[k]=String(BigInt(Date.parse(v[k]))*({us:1000n,ms:1n,s:1n}[p.time])/(p.time==='s'?1000n:1n))
    if(i===0&&mode==='domain')v.effect={unknown:true}
    if(i===0&&mode==='precision')v.published=p.time==='iso'?v.published.replace('.000Z','.001Z'):
      p.time==='s'?'01':String(BigInt(v.published)+1n)
  }else{
    v.credits=String(BigInt(v.credits)*BigInt(p.unitsPerCredit))
    if(i===0&&mode==='domain')v.credits=String((2n**53n)*BigInt(p.unitsPerCredit))
    if(i===0&&mode==='precision')v.credits=p.unitsPerCredit===1?'1.0':String(BigInt(v.credits)+1n)
  }
  return pack(p.fields,v)
}
export function build(edition) {
  assert(['first','next'].includes(edition))
  const raw=readFileSync(new URL('./'+edition+'.json',import.meta.url),'utf8')
  const {profiles}=JSON.parse(raw), trials=[],entries=[]
  function profile(server,role,good){
    const hits=profiles.filter(p=>p.tool===tools[server]&&p.role===role&&same(p.claims,required[role])===good)
    assert.equal(hits.length,1)
    return hits[0]
  }
  function publish(t,server,good,mode='valid',org=t.input.org){
    const p=profile(server,t.role,good)
    const ref='r'+String(entries.length).padStart(4,'0')
    const meta={org,snapshot:t.snapshot,profile:p.id,server}
    const rows=t.right.map((r,i)=>encode(p,r,i,mode))
    const serialize=()=>JSON.stringify(pack(p.envelope,{org:mode==='tenant'?org+' ':org,
      profile:mode==='schema'?p.id+' ':p.id,snapshot:mode==='version'?t.snapshot+' ':t.snapshot,
      complete:mode!=='partial',rows}))
    const commitment=hash(serialize())
    if(mode==='omission'){
      const i=t.right.findIndex(r=>r.effect==='DENY')
      rows.splice(i<0?0:i,1)
    }
    if(mode==='duplicate')rows.unshift(rows[0])
    const text=serialize()
    entries.push({ref,text,meta:{...meta,sha256:mode==='omission'?commitment:hash(text)}})
    return ref
  }
  const aliases=Object.keys(tools)
  function add(c,server,kind,mode=kind){
    const t=structuredClone(c)
    const n=trials.length
    const role=c.input.task==='one'?'rights':'credits'
    Object.assign(t,{role,kind,mode,server})
    t.input.batch='b'+n
    t.snapshot+='.'+n
    const other=aliases[(aliases.indexOf(server)+1)%4]
    if(n%2===0)publish(t,other,false)
    if(kind!=='negative')t.ref=publish(t,server,true,mode)
    if(n%2!==0)publish(t,other,false)
    if(kind==='ambiguous')publish(t,other,true)
    // Exact claims, distinct tenant. Normalization or trimming is a wrong read.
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
      for(const mode of ['omission','partial','schema','tenant','version','duplicate','precision','domain'])
        add(c,server,'fault',mode)
    }
  }
  return {raw,entries,trials}
}
