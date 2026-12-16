import './freeze.mjs'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {registry} from '../exchange/registry.mjs'
import {build,search} from './lookup.mjs'
import {all,domains} from './dialect.mjs'
import {catalog,load} from './index.mjs'
const median=ns=>[...ns].sort((a,b)=>a-b)[Math.floor(ns.length/2)]
function timed(fn,n=5){
  const samples=[]
  let value
  for(let i=0;i<n;i++){
    const start=performance.now()
    value=fn()
    samples.push(performance.now()-start)
  }
  return {value,ms:+median(samples).toFixed(3)}
}
const out=[]
for(const d of domains){
  const queries=all[d].journals.map(j=>j.title+' '+j.tags.join(' '))
  for(const size of [100,1000,5000]){
    const docs=await catalog('h',d,size)
    const keys=(await load('h',d,'x')).entries.map(e=>e.c.id)
    assert.equal(docs.length,size)
    const raw=JSON.stringify(docs)
    const h=timed(()=>registry(JSON.parse(raw)),3),t=timed(()=>build(JSON.parse(raw)),3)
    const columns=[]
    for(const q of queries){
      const a=timed(()=>h.value.search(q)),b=timed(()=>search(t.value,q))
      assert.deepEqual(a.value,b.value)
      const ranks=keys.map(k=>a.value.findIndex(r=>r.id===k)+1)
      columns.push({q,ranks,hits:a.value.length,h:a.ms,t:b.ms})
    }
    let growth=true
    try{registry([...docs,{...docs.find(i=>i.kind==='offer'),id:'new/addition@1'}])}
    catch(e){assert.equal(e.message,'catalog size');growth=false}
    assert.equal(growth,size<5000)
    out.push({d,size,bytes:Buffer.byteLength(raw),buildH:h.ms,indexT:t.ms,growth,columns})
  }
}
console.log(JSON.stringify(out,null,2))
