import {start,root} from '../real-trial/backend.mjs'
import {execute} from './app.mjs'
import {publish,connect} from '../open-contract/runtime.mjs'
import tools from '../open-contract/tools.json' with {type:'json'}
import {suite,hash} from './suite.mjs'
import * as alpha from './alpha/cases.mjs'
import * as beta from './beta/cases.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {verify} from './verify.mjs'

verify()
const read=name=>readFileSync(join(root,name),'utf8')
const packages=await Promise.all(['extendedh1','extendedh2'].map(async tag=>{
  const {contract,feeds}=await import(join(root,tag,'main.mjs'))
  const manifest=read(tag+'/manifest.json')
  assert.equal(publish(contract,feeds,tools),manifest)
  return {contract,feeds,tools,manifestSha256:hash(manifest)}
}))
const sources=JSON.parse(read('index.json'))
const pool=await start('joint')
try {
  const session=await connect(pool.servers,{sources},packages)
  const rows=[]
  const calls=()=>read('joint.ndjson').split('\n').filter(Boolean).length
  try {
    const before=calls()
    assert.deepEqual(await execute(session,{contract:alpha.id+'0',org:'Group-Σ',snapshot:'cut-0',input:alpha.cases[0].input}),{refused:true})
    assert.equal(calls(),before)
    const agendas=[alpha,beta].map(d=>suite(d).tests.filter(t=>t.kind==='valid'))
    for(let i=0;i<agendas[0].length;i++)for(const tests of agendas){
      const t=tests[i],prev=calls()
      const actual=await execute(session,structuredClone(t.request))
      const n=calls()-prev
      assert.deepEqual(actual,JSON.parse(read('extendedh'+(tests===agendas[0]?1:2)+'/results.ndjson')
        .trim().split('\n').find(line=>JSON.parse(line).id===t.id)).observed)
      rows.push({id:t.id,reads:n,exact:hash(JSON.stringify(actual)),correct:n===2&&isEqual(actual,t.expected)})
    }
  }finally{await session.close()}
  writeFileSync(join(root,'joint.json'),JSON.stringify(rows,null,2)+'\n',{flag:'wx'})
  console.log('joint',rows.filter(x=>x.correct).length,rows.length)
}finally{pool.close()}
verify()
import {isDeepStrictEqual as isEqual} from 'node:util'
