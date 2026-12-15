import {test} from 'node:test'
import assert from 'node:assert/strict'
import {define,source,provider,z} from './sdk.js'
import {publish,connect} from './runtime.mjs'
import {sha} from '../portable/contract.mjs'
import tools from './tools.json' with {type:'json'}

const token=z.string().min(1)
const contract=define('pool/count@1',z.strictObject({}),{
  items:source({unit:'unit'},z.strictObject({id:token}),r=>[r.id])
},z.int(),rows=>rows.items.length)
const feeds=provider(contract,'items','read_text_file','q1',{q2:{unit:'pack'}},r=>({id:r.key}))
const manifest=publish(contract,feeds,tools)
const pack={contract,feeds,tools,manifestSha256:sha(manifest)}
test('typed domain publishes its own row, input and output schemas',()=>{
  const parsed=JSON.parse(manifest)
  assert.equal(parsed.requirements[0].row.properties.id.type,'string')
  assert.equal(parsed.output.type,'integer')
  assert.equal(parsed.input.additionalProperties,false)
  assert.deepEqual(parsed.profiles.map(p=>p.claims.unit),['unit','pack'])
  assert.throws(()=>publish(contract,feeds.concat(feeds),tools),/duplicate/)
  assert.throws(()=>publish({...contract,id:'bad'},feeds,tools))
  assert.throws(()=>publish(contract,[{...feeds[0],claims:{other:'v'}}],tools),/claim_keys/)
})
test('pins and version collisions fail before transport startup',async()=>{
  await assert.rejects(connect({},{sources:[]},[pack,pack]),/duplicate/)
  await assert.rejects(connect({},{sources:[]},[{...pack,manifestSha256:sha(manifest+' ')}]),/untrusted_manifest/)
})
