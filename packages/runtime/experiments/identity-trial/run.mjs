import {join} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync,symlinkSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {build} from 'esbuild'
import {root,start} from '../real-trial/backend.mjs'
import {execute} from '../open-trial/app.mjs'
import {publish,connect} from '../open-contract/v2/runtime.mjs'
import tools from '../open-contract/tools.json' with {type:'json'}
import {suite as previous,hash,tools as toolNames} from '../open-trial/suite.mjs'
import * as alpha from '../open-trial/alpha/cases.mjs'
import * as beta from '../open-trial/beta/cases.mjs'
import assert from 'node:assert/strict'
import {verify} from './verify.mjs'

const [arm,stage]=process.argv.slice(3)
const old=stage==='regression'
assert(/^[hd][1-4]$/.test(arm)&&['first','extended','regression'].includes(stage))
if(!old)verify()
const prefix='abcd'[Number(arm[1])-1]
const {tests,entries}=old?previous(prefix==='a'?alpha:beta):
  (await import('./suite.mjs')).suite(await import('./'+prefix+'/cases.mjs'))
const tag=stage+arm
const path=name=>join(root,name)
const all=JSON.parse(readFileSync(path('index.json')))
const sources=all.filter(s=>(s.locator.path?.split('/').pop()??s.locator.ref??s.locator.name).startsWith(prefix+'x'))
assert.equal(entries.length,sources.length)
for(const [i,e] of entries.entries()){
  const {locator,...meta}=sources[i]
  assert.deepEqual(e.meta,meta)
}
const ext=stage!=='first'
const hybrid=arm.startsWith('h')
const out=path(tag)
mkdirSync(out)
symlinkSync(join(import.meta.dirname,'../../node_modules'),join(out,'node_modules'),'dir')
const src=(old?'../open-trial/':'')+'submissions/'+arm
const write=(name,content)=>writeFileSync(join(out,name),content,{flag:'wx'})
for(const file of ['contract.ts','feeds.ts',...(!hybrid?['adapter.ts']:[]),...(ext?['extra.ts']:[])])
  write(file,old&&file==='contract.ts'?migrate(arm,readFileSync(join(src,file),'utf8')):readFileSync(join(src,file)))
write('tools.json',JSON.stringify(tools))
if(hybrid)write('sdk.ts',readFileSync('../open-contract/v2/sdk.ts'))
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
if(old){
  const rows=readFileSync(join(out,'results.ndjson'),'utf8').trim().split('\n').map(x=>JSON.parse(x))
  assert.equal(rows.length,128)
  assert(rows.every(r=>r.correct))
}else verify()

function migrate(arm,text){
  for(const [type,field,entity,rev] of (arm==='h1'?
    [['Trailer','id','lot','rev'],['Sailing','id','run','rev']]:
    [['Burst','eid','job','version'],['Pass','eid','pass','version']])){
    const sig=': '+type+') => ['
    const i=text.indexOf(sig)
    assert(i>0)
    const start=text.lastIndexOf('(',i)
    const end=text.indexOf(']',i)+1
    text=text.slice(0,start)+JSON.stringify({event:[field],revision:[entity,rev]})+text.slice(end)
  }
  return text
}
