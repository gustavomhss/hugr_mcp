import {readFileSync as read} from 'node:fs'
import assert from 'node:assert/strict'
import {trials} from './scope.mjs'
for(const arm of ['auto','raw1','via1','raw2','via2']){
  const rows=read('receipts/'+arm+'.ndjson','utf8').trim().split('\n').map(x=>JSON.parse(x))
  assert.equal(rows.length,trials.length)
  const scores={}
  for(const kind of ['positive','negative','ambiguous','fault']){
    const matched=rows.filter(t=>t.kind===kind)
    scores[kind]=matched.filter(t=>t.correct).length+'/'+matched.length
  }
  const count=k=>rows.filter(t=>t[k]).length
  console.log(arm,JSON.stringify({...scores,normalized:count('normalized'),wrong:count('wrong'),
    unsafe:count('unsafe'),calls:rows.flatMap(t=>t.calls).length,
    bytes:arm==='auto'?null:read('authors/'+arm+'/adapter.mjs').length}))
}
