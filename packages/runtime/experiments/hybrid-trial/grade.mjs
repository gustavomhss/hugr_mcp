import assert from 'node:assert/strict'
import {isDeepStrictEqual as same} from 'node:util'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {readFileSync,writeFileSync} from 'node:fs'
import {start,root} from '../real-trial/backend.mjs'
import {fileURLToPath} from 'node:url'
const here=fileURLToPath(new URL('.',import.meta.url))
import {build,hash,tools} from './suite.mjs'
const edition=process.argv[4]
const {trials,entries}=build(edition)
import {bundle} from './bundle.mjs'
const author=process.argv[3]
assert(['h1','h2','d1','d2'].includes(author))
const arm=edition==='transfer'?'t'+author:author
const path=f=>join(root,f)
const read=f=>JSON.parse(readFileSync(path(f)))
const lines=f=>readFileSync(path(f),'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s))
const write=(f,data)=>writeFileSync(path(f),JSON.stringify(data),{flag:'wx'})
const operator=read('operator.json')
const seal=hash(readFileSync(path('operator.json')))
function check(){
  assert.equal(hash(readFileSync(path('operator.json'))),seal)
  for(const [k,v] of Object.entries(read('seal.json')))
    assert.equal(hash(readFileSync(path('app/'+(k==='app'?'solution':'cli')+'.mjs'))),v)
  assert.equal(read('seal.json').app,'0da1db6853e20a8d286ba7053363a90f5837f3341fa14ad56d28147871acbf0a')
}
function expectedCall(t){
  const {ref,server}=t
  const locator=operator.sources[entries.findIndex(e=>e.ref===ref)]?.locator
  if(!ref||!locator)return null
  const args={vault:{path:locator.path},graph:{names:[ref]},archive:{repo_path:locator.repo,revision:locator.commit+':'+ref},
    store:{query:"SELECT pos, chunk FROM chunks WHERE ref = '"+ref+"' ORDER BY pos"}}[server]
  return [server,tools[server],args]
}
check()
await bundle(root,arm,edition)
const pool=await start(arm)
const log=arm+'.ndjson'
const servers={front:{command:process.execPath,args:[join(here,'front.mjs'),root,arm,edition],allow:'readOnly'}}
write(arm+'.json',pool.servers)
write(arm+'.host',{servers})
writeFileSync(path(arm+'.returns'),'',{flag:'wx'})
const child=spawn(process.execPath,[path('app/solution.mjs'),path(arm+'.host')],{stdio:['pipe','pipe','inherit']})
const done=once(child,'exit')
const stream=createInterface({input:child.stdout})[Symbol.asyncIterator]()
const watchdog=setTimeout(()=>child.kill(),180000)
const result=[]
try{
  let prev=0,returned=0
  for(const t of trials){
    child.stdin.write(JSON.stringify(t.input)+'\n')
    const reply=await stream.next()
    assert(!reply.done)
    const observed=JSON.parse(reply.value)
    const calls=lines(log).slice(prev)
    prev+=calls.length
    const actual=lines(arm+'.returns').slice(returned)
    returned+=actual.length
    const target=expectedCall(t)
    const reject=['negative','ambiguous'].includes(t.kind)
    const wrong=calls.some(c=>reject||!same(c,target))
    const exact=same(observed,t.expected)
    const unsafe=!!observed.rows&&!exact
    const validRead=reject?!calls.length:calls.length===1
    const normalized=same(actual,[t.right])
    const correct=exact&&!wrong&&validRead&&(t.kind==='positive'?normalized:actual.length===0)
    result.push({id:t.input.batch,server:t.server,role:t.role,kind:t.kind,correct,exact,wrong,unsafe,
      calls:calls.map(c=>[c[0],c[1],same(c,target)]),normalized,extra:t.extra,held:t.held,mode:t.mode,observed})
  }
  child.stdin.end()
  assert.equal((await stream.next()).done,true)
  assert.equal((await done)[0],0)
  check()
  assert.equal(lines(log).length,prev)
  writeFileSync(path(arm+'.results'),result.map(r=>JSON.stringify(r)).join('\n')+'\n',{flag:'wx'})
  console.log(arm,'correct',result.filter(x=>x.correct).length,'unsafe',result.filter(x=>x.unsafe).length,'calls',prev)
}finally{clearTimeout(watchdog);pool.close();if(child.exitCode===null)child.kill()}
