import {join} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync,symlinkSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {build} from 'esbuild'
import {root,start} from '../real-trial/backend.mjs'
import {execute} from '../open-trial/app.mjs'
import {publish,connect} from '../open-contract/v2/runtime.mjs'
import tools from '../open-contract/tools.json' with {type:'json'}
import {tools as toolNames,hash} from '../transport-trial/suite.mjs'
import assert from 'node:assert/strict'
import {verify} from './verify.mjs'
import {scenarios} from './scenarios.mjs'

const [arm,stage]=process.argv.slice(3)
assert(/^[ht][abc]$/.test(arm)&&['first','extended'].includes(stage))
verify()
const prefix=arm[1]
const {tests,entries,ids}=scenarios(prefix,await import('./'+prefix+'/cases.mjs'))
const tag=stage+arm
const path=name=>join(root,name)
const sources=JSON.parse(readFileSync(path('index.json')))
assert.equal(entries.length,sources.length)
for(const [i,e] of entries.entries()){
  const {locator,...meta}=sources[i]
  assert.deepEqual(e.meta,meta)
}
const ext=stage==='extended'
const hybrid=arm.startsWith('h')
const out=path(tag)
mkdirSync(out)
symlinkSync(join(import.meta.dirname,'../../node_modules'),join(out,'node_modules'),'dir')
const write=(name,content)=>writeFileSync(join(out,name),content,{flag:'wx'})
for(const file of ['contract.ts','first.ts',...(!hybrid?['adapter.ts']:[]),...(ext?['extra.ts']:[]),
  ...ids.map((_,i)=>'decision'+(i+1)+'.ts')])write(file,readFileSync(join(arm,file)))
if(hybrid)write('sdk.ts',readFileSync('../open-contract/v2/sdk.ts'))
else write('transport.js','export {openTransport} from '+JSON.stringify(join(import.meta.dirname,'../transport-trial/transport.mjs')))
write('main.ts',[
  hybrid?"import {define} from './sdk.js';import {input,sources} from './contract.js'":"export {connect} from './adapter.js'",
  "import {feeds as first} from './first.js'",
  ext?"import {feeds as next} from './extra.js'":"const next=[]",
  "export const feeds=[...first,...next]",
  ...ids.map((_,i)=>"import * as d"+i+" from './decision"+(i+1)+".js'"),
  "export const decisions=[d0,d1,d2,d3]"+(hybrid?".map(({output,decide},i)=>define("+JSON.stringify(ids)+"[i],input,sources,output,decide))":"")
].join('\n'))
await build({entryPoints:[join(out,'main.ts')],outfile:join(out,'main.mjs'),platform:'node',format:'esm',bundle:true,packages:'external',target:'node22'})
const mod=await import(join(out,'main.mjs'))
const operator={sources:ids.flatMap(id=>sources.map(s=>({...s,contract:s.contract.replace(ids[0],id)})))}
const pool=await start(tag)
try{
  let session
  if(hybrid){
    const {decisions,feeds}=mod
    const manifests=decisions.map(c=>publish(c,feeds,tools))
    write('manifest.json',JSON.stringify(manifests.map(s=>JSON.parse(s))))
    session=await connect(pool.servers,operator,decisions.map((contract,i)=>({contract,feeds,tools,manifestSha256:hash(manifests[i])})))
  }else session=await mod.connect(pool.servers,operator,mod.feeds,new Map(ids.map((id,i)=>[id,mod.decisions[i]])))
  const rows=[]
  const log=()=>readFileSync(path(tag+'.ndjson'),'utf8').trim().split('\n').filter(Boolean).map(t=>JSON.parse(t))
  let prev=0
  assert.equal(log().length,0)
  try{
    for(const t of tests){
      if(!ext&&t.pair!=="000"&&t.kind!=="valid")continue
      const observed=await execute(session,structuredClone(t.request))
      const calls=log().slice(prev)
      prev+=calls.length
      const expected=t.calls.map(i=>{
        const {server,locator:l}=sources[i],ref=prefix+entries[i].ref
        return [server,toolNames[server],{vault:{path:l.path},archive:{repo_path:l.repo,revision:l.commit+':'+ref},
          graph:{names:[ref]},store:{query:"SELECT pos, chunk FROM chunks WHERE ref = '"+ref+"' ORDER BY pos"}}[server]]
      })
      const exact=same(observed,t.expected),reads=same(calls,expected)
      rows.push({id:t.id,consumer:t.consumer,pair:t.pair,n:t.n,kind:t.kind,r:t.r,correct:exact&&reads,
        exact,reads,wrongAnswer:!exact&&observed.refused!==true,unexpectedRead:!reads&&calls.some((c,i)=>!same(c,expected[i])),
        calls:calls.map(([s,tool],i)=>[s,tool,same(calls[i],expected[i])]),digest:hash(JSON.stringify(observed)),...(!exact?{observed}:{})})
    }
  }finally{await session.close()}
  assert.equal(log().length,prev)
  write('results.ndjson',rows.map(r=>JSON.stringify(r)).join('\n')+'\n')
  console.log(tag,rows.filter(r=>r.correct).length,rows.length,prev)
}finally{pool.close()}
verify()
