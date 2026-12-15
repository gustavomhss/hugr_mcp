import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {integration} from './example.js'
import {define,derive,whole} from './sdk.js'
import {prepare} from './runtime.mjs'
import {sha,select,compile,compileHybrid} from '../portable/contract.mjs'
import {z} from 'zod'
import {hybridSchema} from '../portable/contract.mjs'

const {manifest,transforms}=integration
const index={manifestSha256:sha(manifest)}
const s={org:'obs',snapshot:'01',profile:'QZ-91'}
const valid={team:'t',gross:'9007199254740999001',reserved:'9007199254740996001'}
function run(rows:unknown[],callbacks=transforms,scope=s,digest?:string){
  const {profiles,decode}=prepare(manifest,index,callbacks)
  const raw=JSON.stringify({...scope,complete:true,rows})
  return decode(profiles.get(s.profile),{...s,sha256:digest??sha(raw)},raw)
}
test('large cancellation, fractions, negative results, overflow and duplicate IDs',()=>{
  assert.deepEqual(run([valid]),[{team:'t',credits:3}])
  for(const gross of ['0','9007199254740999000','01','1.00','90071992547409999999999999999'])
    assert.throws(()=>run([{...valid,gross}]))
  assert.throws(()=>run([valid,valid]))
  assert.throws(()=>run([{team:'t'}]))
  assert.throws(()=>whole(2**53))
})
test('callbacks cannot run until source digest and scope pass',()=>{
  let calls=0
  const hooks={net:()=>++calls}
  assert.throws(()=>run([valid],hooks,s,'bad'),/digest_mismatch/)
  assert.throws(()=>run([valid],hooks,{...s,snapshot:'1'}),/wrong_scope/)
  assert.equal(calls,0)
  assert.throws(()=>prepare(manifest,index,{}),/missing_transform/)
  assert.throws(()=>prepare(manifest+' ',index,transforms),/untrusted_manifest/)
  assert.throws(()=>run([valid],{net:()=>NaN}),/invalid_transform_output/)
  assert.throws(()=>run([valid],{net:()=>{throw Error('stop')}}),/stop/)
})
test('semantic selection still rejects ambiguity and false friends',()=>{
  const {profiles}=prepare(manifest,index,transforms)
  assert.throws(()=>select(profiles,[s,s],'credits','obs','01'),/ambiguous/)
  assert.throws(()=>select(profiles,[{...s,profile:'projection'}],'credits','obs','01'),/unsupported/)
  assert.throws(()=>compile(manifest))
  assert.deepEqual(z.toJSONSchema(hybridSchema),JSON.parse(readFileSync(new URL('./manifest.schema.json',import.meta.url),'utf8')))
})
test('v1 manifests need no transforms, no executable code from JSON',()=>{
  const raw=readFileSync(new URL('../portable-trial/next.json',import.meta.url),'utf8')
  assert.deepEqual(compile(raw),compileHybrid(raw))
  const json=JSON.parse(manifest)
  json.profiles[0].fields.credits.script='not permitted'
  assert.throws(()=>compileHybrid(JSON.stringify(json)))
  assert.throws(()=>define({a:{descriptor:'a',args:{},codec:'text'}},[{
    tool:'a',role:'credits',ids:{ok:{}},unitsPerCredit:1,
    envelope:{org:'o',snapshot:'s',profile:'p',complete:'c',rows:'r'},
    fields:{team:'t',credits:derive('missing','x')}
  }]),/missing_transform/)
})
