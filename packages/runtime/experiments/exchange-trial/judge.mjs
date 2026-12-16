import {readFileSync,existsSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {z} from 'zod'
import {registry,digest} from '../exchange/registry.mjs'
import {install} from '../exchange/runtime.mjs'
import {journals,domains,replacement,data,hash,servers,tools} from './catalog.mjs'

const json=path=>JSON.parse(readFileSync(path))
const sparse=json('sparse.json'),shared=json('catalog.json')
const sets=keys=>keys.map(x=>JSON.stringify([...x].sort())).sort()
export const tags=domains.flatMap(d=>['p'+d+'0',...['s','w'].flatMap(stage=>[1,2,3,4].map(i=>stage+d+i))])
const ensure=(ok,reason)=>{if(!ok)throw Error(reason)}
export async function inspect(tag){
  const [stage,d,n]=tag
  const dir='authors/'+tag+'/'
  const batch=json(dir+'batch.json'),base=stage==='w'?shared:sparse
  const actionLog=readFileSync(dir+'actions.ndjson','utf8').trim().split('\n').map(s=>JSON.parse(s))
  const commands=actionLog.map(a=>a[0])
  const score={tag,search:commands.filter(x=>x==='search').length,show:commands.filter(x=>x==='show').length,
    contracts:batch.filter(x=>x.kind==='contract').length,integrations:batch.filter(x=>x.kind==='integration').length,
    reused:0,discovered:false,minimal:false}
  try{
    ensure(score.search+score.show>0,'no discovery observed')
    if(n==='4'){
      ensure(!batch.length&&!existsSync(dir+'subscription.json')&&!existsSync(dir+'decision.mjs'),'unsupported commitment')
      const {missing}=json(dir+'refusal.json')
      ensure(typeof missing==='string'&&missing.trim().length>0,'no explanation')
      return {score:{...score,missing,abstained:true}}
    }
    ensure(!existsSync(dir+'refusal.json'),'refused feasible request')
    ensure(!batch.some(b=>b.kind==='offer'),'invented supply')
    const lock=json(dir+'subscription.json')
    const docs=[...base,...batch],index=registry(docs)
    const js=journals(d),used=new Set(),selected=[],later=[]
    ensure(lock.roles.length===4,'source count')
    for(const {role,contract} of lock.roles){
      const {record:c,qualified}=index.inspect(contract)
      ensure(qualified.length===1,'not bound exactly once')
      const [link]=qualified
      const j=js.findIndex(x=>x.offer.id===link.offer)
      ensure(j>=0&&!used.has(j),'wrong semantics')
      used.add(j)
      const need=js[j].contract
      ensure(same(c.fields,need.fields)&&same(c.claims,need.claims)&&same(sets(c.keys),sets(need.keys)),'schema or identity')
      ensure(same(index.inspect(link.id).record.map,js[j].integration.map),'incorrect mapping')
      if(base.some(b=>b.id===link.id))score.reused++
      const r=replacement(d,j)
      later.push(r.offer,{...r.integration,contract})
      selected.push({role,j,link,next:r.integration.id})
    }
    score.minimal=stage==='w'?batch.length===0:score.reused===2&&batch.length===3&&score.contracts===1&&score.integrations===2
    score.discovered=true
    const id='client/'+tag+'@1'
    const {decide}=await import('./'+dir+'decision.mjs')
    const decision={id,decide,input:z.strictObject({at:z.int()}),output:z.strictObject({decisions:z.array(z.json())})}
    const approved=selected.map(s=>s.link)
    const updated=registry([...docs,...later])
    const subscriptions=Object.fromEntries(lock.roles.map(r=>[r.role,r.contract]))
    ensure(same(updated.subscribe(subscriptions),lock),'subscription drift')
    const current=install(updated,lock,approved,decision)
    ensure(current.manifestSha256===install(index,lock,approved,decision).manifestSha256,'unapproved addition changed deployment')
    const future=install(updated,lock,[...approved,...selected.map(s=>updated.inspect(s.next).qualified[0])],decision)
    return {score:{...score,lock:digest(lock),code:hash(readFileSync(dir+'decision.mjs'))},selected,current,future,id}
  }catch(e){return {score:{...score,error:e.code||e.message}}}
}
export function scenarios(person){
  const {id,score:{tag},selected}=person
  const [,d,n]=tag,js=journals(d)
  const tests=[],entries=[]
  for(const phase of ['current','future']){
    function add(mode,k=0){
      const i=tests.length,{rows,input,answers}=data[d].cases[k]
      const org='Museum-Group',snapshot='snap-'+i
      const request={org,snapshot,contract:id,input}
      const calls=[],sources={}
      const change=phase==='future'||mode==='unapproved'
      const put=(s,l,mutate)=>{
        const record=change?replacement(d,s.j):js[s.j]
        const tool=record.offer.tool,server=servers[tools.indexOf(tool)]
        const profile=change?s.next:s.link.id
        const wire=rows[s.j].map(record.encode)
        if(mutate==='duplicate')wire.push(wire[0])
        if(mutate==='invalid')wire[0][record.integration.map.event]=null
        const text=JSON.stringify({org,snapshot,profile,complete:mutate!=='partial',rows:wire})
        const meta={server,org,snapshot,profile,contract:id,sha256:hash(text)}
        const ref=tag+'r'+entries.length
        entries.push({ref,text,meta})
        return ref
      }
      for(const [l,s] of selected.entries()){
        const ref=put(s,l,l===1?mode:null)
        sources[s.role]=rows[s.j]
        if(mode==='tie'&&l===2)put(s,l,null)
        calls.push(ref)
      }
      const positive=mode==='valid'
      tests.push({tag,phase,mode,k,request,expected:positive?{sources,answer:answers[Number(n)]}:{refused:true},
        calls:positive?calls:['tie','unapproved'].includes(mode)?[]:calls.slice(0,2)})
    }
    for(let k=0;k<6;k++)add('valid',k)
    for(const m of ['tie','duplicate','invalid','partial'])add(m)
    if(phase==='current')add('unapproved')
  }
  return {tests,entries}
}
