import './freeze.mjs'
import {accepts} from './pin.mjs'
import assert from 'node:assert/strict'
import {isDeepStrictEqual as same} from 'node:util'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'
import {root,start,seed} from '../real-trial/backend.mjs'
import {execute} from '../open-trial/app.mjs'
import {registry,digest} from '../exchange/registry.mjs'
import {install} from '../exchange/runtime.mjs'
import {connect as hugr} from '../open-contract/v2/runtime.mjs'
import {connect as conventional} from './conventional.mjs'
import {read,bind} from './library.ts'
import {domains,all,verify,vendor,tools,servers,hash} from './dialect.mjs'
import {assess} from './assess.mjs'
verify()
const m=process.argv[3]
assert(['h','t'].includes(m))
const pack=[],poolT=new Map(),entries=[],tests=[],details=[]
for(const d of domains){
  const {result,roles,selection,pub}=await assess(m,d)
  const {phases}=result
  details.push(result)
  assert(result.found)
  const {decide}=await import('./authors/'+m+d+'u/decision.mjs')
  const {cases,collision}=all[d]
  // Change one explicit semantic label, leaving schema and samples intact.
  result.rejectedDrift=0
  for(const [k,e] of pub.x.entries.entries()){
    const claims={...e.o.claims,[Object.keys(e.o.claims)[0]]:'different interpretation'}
    try{
      if(m==='h')registry([e.c,{...e.o,claims},e.i])
      else bind({...pub.x.feeds[k],claims})
    }catch{result.rejectedDrift++}
  }
  for(const phase of ['original','independent','maintained']){
    const id='trial/'+d+phase+'@1'
    const variants=phase==='original'?['x']:phase==='independent'?['y']:['x','r']
    if(m==='h'){
      const idx=registry(variants.flatMap(b=>pub[b].docs))
      const approvals=variants.flatMap(b=>pub[b].entries.map(e=>idx.inspect(e.i.id).qualified[0]))
      const decision={id,input:z.strictObject({at:z.int()}),output:z.strictObject({decisions:z.array(z.json())}),decide}
      try{pack.push(install(idx,selection,approvals,decision))}
      catch(err){
        if(phase!=='independent')throw err
        result.blocked=err.message
        continue
      }
    }else if(process.argv[4]==='guarded'&&!accepts(pub.x.entries,variants.map(b=>pub[b]))){
      result.blocked='changed table declaration'
      continue
    }else poolT.set(id,{roles,decide,read,feeds:variants.flatMap(b=>pub[b].feeds)})
    function add(pair,k,mode='valid',at=-1){
      const org='org',snapshot='s'+tests.length
      const t=cases[k],sources={},calls=[]
      for(const [l,[alias,contract]] of Object.entries(roles).entries()){
        const base=phases.x.info.find(e=>e.contract===contract),j=base.j
        const b=phase==='independent'?'y':pair[j]==='1'?'r':'x'
        const other=l===at&&mode==='near'
        const raw=vendor(d,j,b==='r'?'y':b,other)
        const e=pub[b].entries.find(e=>e.o.id===raw.id)
        const profile=!e?raw.id:m==='h'?e.i.id:e.o.id
        const rows=t.rows[j].map(raw.rename)
        if(l===at&&mode.startsWith('key'))rows.push(raw.rename(collision(j,+mode.at(-1))))
        const text=JSON.stringify({org,snapshot,profile,complete:true,rows})
        const meta={contract:id,server:servers[tools.indexOf(raw.tool)],org,snapshot,profile,sha256:hash(text)}
        const ref='f'+entries.length
        entries.push({ref,text,meta})
        if(l===at&&mode==='tie')entries.push({ref:'f'+entries.length,text,meta})
        calls.push(ref)
        sources[alias]=t.rows[j].map(row=>Object.fromEntries(Object.entries(base.names).map(([key,name])=>[name,row[key]])))
      }
      const valid=mode==='valid'
      tests.push({d,phase,pair,k,mode,at,request:{org,snapshot,contract:id,input:t.input},
        expected:valid?{sources,answer:t.answer}:{refused:true},
        refs:valid?calls:mode==='near'||mode==='tie'?[]:calls.slice(0,at+1)})
    }
    const mixes=phase==='original'?['000']:phase==='independent'?['111']:['000','001','010','011','100','101','110','111']
    for(const pair of mixes){
      cases.forEach((_,i)=>add(pair,i))
      if(phase==='maintained')for(let l=0;l<3;l++)for(const mode of ['near','key0','key1','tie'])add(pair,0,mode,l)
    }
  }
}
seed(entries)
const sources=JSON.parse(readFileSync(join(root,'index.json')))
const lookup=new Map(entries.map((e,i)=>[e.ref,sources[i]]))
function call(ref){
  const {server,locator:l}=lookup.get(ref)
  return [server,tools[servers.indexOf(server)],{vault:{path:l.path},archive:{repo_path:l.repo,revision:l.commit+':'+ref},
    graph:{names:[ref]},store:{query:"SELECT pos, chunk FROM chunks WHERE ref = '"+ref+"' ORDER BY pos"}}[server]]
}
const out=[]
const pool=await start(m)
try{
  const session=m==='h'?await hugr(pool.servers,{sources},pack):await conventional(pool.servers,{sources},poolT)
  const logs=()=>readFileSync(join(root,m+'.ndjson'),'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s))
  let prev=0
  try{
    for(const {request,refs,expected,...label} of tests){
      const observed=await execute(session,structuredClone(request))
      const calls=logs().slice(prev),wanted=refs.map(call)
      prev+=calls.length
      const exact=same(observed,expected),reads=same(calls,wanted)
      out.push({...label,exact,reads,correct:exact&&reads,wrong:!exact&&!observed.refused,
        unexpected:calls.some((x,i)=>!same(x,wanted[i])),calls:calls.length,
        expected:digest(expected),observed:digest(observed),...(!exact?{actual:observed,required:expected}:{})})
    }
  }finally{await session.close()}
  assert.equal(logs().length,prev)
}finally{pool.close()}
writeFileSync(join(root,'score.json'),JSON.stringify({details,out},null,2)+'\n',{flag:'wx'})
console.log(m,out.length,out.filter(r=>r.correct).length)
