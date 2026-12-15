import {join} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync,symlinkSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {build} from 'esbuild'
import {root,start} from '../real-trial/backend.mjs'
import {execute} from './app.mjs'
import {publish,connect} from '../open-contract/runtime.mjs'
import tools from '../open-contract/tools.json' with {type:'json'}
import {suite,hash,tools as toolNames} from './suite.mjs'
import * as alpha from './alpha/cases.mjs'
import * as beta from './beta/cases.mjs'
import assert from 'node:assert/strict'
import {verify} from './verify.mjs'

verify()
const [arm,stage]=process.argv.slice(3)
assert(/^[hd][12]$/.test(arm)&&['first','extended'].includes(stage))
const selected=arm[1]==='1'?alpha:beta
const {tests,entries}=suite(selected)
const prefix=arm[1]==='1'?'a':'b'
const tag=stage+arm
const path=name=>join(root,name)
// Keep the other-version controls. The staged index concatenates both domains.
const all=JSON.parse(readFileSync(path('index.json')))
const boundary=suite(alpha).entries.length
const sources=selected===alpha?all.slice(0,boundary):all.slice(boundary)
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
const src='submissions/'+arm
const write=(name,content)=>writeFileSync(join(out,name),content,{flag:'wx'})
for(const file of ['contract.ts','feeds.ts',...(!hybrid?['adapter.ts']:[]),...(ext?['extra.ts']:[])])
  write(file,readFileSync(join(src,file)))
write('tools.json',JSON.stringify(tools))
if(hybrid)write('sdk.ts',readFileSync('../open-contract/sdk.ts'))
write('main.ts',[
  hybrid?"export {contract} from './contract.js'":"export {connect} from './adapter.js'",
  "import {feeds as first} from './feeds.js'",
  ext?"import {feeds as next} from './extra.js'":"const next=[]",
  "export const feeds=[...first,...next]"
].join('\n'))
await build({entryPoints:[join(out,'main.ts')],outfile:join(out,'main.mjs'),platform:'node',format:'esm',bundle:true,packages:'external',target:'node22'})
const mod=await import(join(out,'main.mjs'))
const operator={sources:structuredClone(sources)}
const pool=await start(tag)
try{
  let session
  if(hybrid){
    const {contract,feeds}=mod
    const manifest=publish(contract,feeds,tools)
    write('manifest.json',manifest)
    session=await connect(pool.servers,operator,[{contract,feeds,tools,manifestSha256:hash(manifest)}])
  }else session=await mod.connect(pool.servers,operator,mod.feeds)
  const rows=[]
  const log=()=>readFileSync(path(tag+'.ndjson'),'utf8').trim().split('\n').filter(Boolean).map(t=>JSON.parse(t))
  let prev=0
  assert.equal(log().length,0)
  try{
    for(const t of tests){
      const observed=await execute(session,structuredClone(t.request))
      const calls=log().slice(prev)
      prev+=calls.length
      const expected=t.calls.map(i=>{
        const {server,locator:l}=sources[i],ref=prefix+entries[i].ref
        return [server,toolNames[server],{vault:{path:l.path},archive:{repo_path:l.repo,revision:l.commit+':'+ref},
          graph:{names:[ref]},store:{query:"SELECT pos, chunk FROM chunks WHERE ref = '"+ref+"' ORDER BY pos"}}[server]]
      })
      const exact=same(observed,t.expected),reads=same(calls,expected)
      rows.push({id:t.id,pair:t.pair,n:t.n,kind:t.kind,r:t.r,correct:exact&&reads,
        exact,reads,wrongAnswer:!exact&&observed.refused!==true,unexpectedRead:!reads&&calls.some((c,i)=>!same(c,expected[i])),
        calls:calls.map(([s,tool],i)=>[s,tool,same(calls[i],expected[i])]),observed})
    }
  }finally{await session.close()}
  assert.equal(log().length,prev)
  write('results.ndjson',rows.map(r=>JSON.stringify(r)).join('\n')+'\n')
  console.log(tag,rows.filter(r=>r.correct).length,rows.length,prev)
}finally{pool.close()}
verify()
