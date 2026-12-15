import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {build,hash} from './suite.mjs'
import {isDeepStrictEqual as same} from 'node:util'

for(const edition of ['first','next']){
  const {raw,trials}=build(edition)
  console.log(edition,'manifest',hash(raw),Buffer.byteLength(raw),'bytes')
  for(const arm of ['hugr','raw1','raw2']){
    const path=new URL('./receipts/'+edition+'-'+arm+'.ndjson',import.meta.url)
    const records=read(path,'utf8').trim().split('\n').map(line=>JSON.parse(line))
    assert.equal(records.length,trials.length)
    for(const [i,t] of trials.entries()){
      const r=records[i]
      assert.equal(r.id,t.input.batch)
      assert.equal(r.kind,t.kind)
      assert.equal(r.mode,t.mode)
      assert.equal(r.server,t.server)
      assert.equal(r.exact,same(r.observed,t.expected))
    }
    const counts={}
    for(const k of ['positive','negative','ambiguous','fault']){
      const subset=records.filter(r=>r.kind===k)
      counts[k]=subset.filter(r=>r.correct).length+'/'+subset.length
    }
    console.log(arm,JSON.stringify({...counts,calls:records.flatMap(t=>t.calls).length,
      wrong:records.filter(r=>r.wrong).length,unsafe:records.filter(r=>r.unsafe).length,
      adapterBytes:arm==='hugr'?null:read(new URL('./authors/'+arm+'/adapter.mjs',import.meta.url)).length}))
  }
}
