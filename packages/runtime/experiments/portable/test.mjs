import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {z} from 'zod'
import {connect} from './adapter.mjs'
import {schema,select,compile,normalize,sha,requirements} from './contract.mjs'
const p={role:'credits',claims:requirements.credits,tool:'lookup',id:'fixture',descriptor:'3'.repeat(64),
  codec:'text',args:{snapshot:'snapshot',org:'org'},unitsPerCredit:1000,
  envelope:{org:['org'],profile:['profile'],snapshot:['snapshot'],complete:['complete'],rows:['rows']},
  fields:{team:[0],credits:[1]}}
const raw=JSON.stringify({version:'semantic-export/1',profiles:[p]})
const sources=[{org:'a',profile:'fixture',snapshot:'b'}]
test('public schema and compiled structure agree',()=>{
  assert.deepEqual(z.toJSONSchema(schema),JSON.parse(readFileSync(new URL('./manifest.schema.json',import.meta.url))))
  assert.deepEqual(select(compile(raw),sources,'credits','a','b').p,p)
  for(const extra of [{script:'x'},{fields:{team:[0],credits:[0]}},{args:{a:'unknown'}}])
    assert.throws(()=>compile(JSON.stringify({...JSON.parse(raw),profiles:[{...p,...extra}]})))
})
test('refuse drift, mismatched scope and multiple matches',async()=>{
  await assert.rejects(connect({},raw,{manifestSha256:sha(raw+' ')}),/untrusted_manifest/)
  const m=compile(raw)
  assert.throws(()=>select(m,sources,'credits','A','b'),/unsupported/)
  assert.throws(()=>select(m,sources.concat(sources),'credits','a','b'),/ambiguous/)
  m.get('fixture').claims.absent='unknown'
  assert.throws(()=>select(m,sources,'credits','a','b'),/unsupported/)
})
test('exact division and independent coverage',()=>{
  const decode=(rows,overrides={},hash)=> {
    const v=JSON.stringify({...sources[0],complete:true,rows,...overrides})
    return normalize(p,{...sources[0],sha256:hash??sha(v)},v)
  }
  assert.deepEqual(decode([['A','9007199254740991000']]),[{team:'A',credits:Number.MAX_SAFE_INTEGER}])
  for(const n of ['9007199254740991001','9007199254740992000','00',0.5])
    assert.throws(()=>decode([['A',n]]))
  assert.throws(()=>decode([['A',0],['A',0]]))
  assert.throws(()=>decode([],{complete:false}))
  assert.throws(()=>decode([],{org:'A'}))
  assert.throws(()=>decode([],{},sha('omitted')))
})
