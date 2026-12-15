import assert from 'node:assert/strict'
import {test} from 'node:test'
import {define,source,provider,z} from './sdk.js'
import {identityCheck,publish,connect} from './runtime.mjs'
import tools from '../tools.json' with {type:'json'}
import {sha} from '../../portable/contract.mjs'
const row=z.strictObject({event:z.string(),site:z.string(),sku:z.string(),rev:z.int(),extra:z.string().optional()})
const rules={evidence:['event'],revision:['site','sku','rev']} as const
const contract=define('example/stock@2',z.strictObject({}),{
  changes:source({coverage:'all'},row,rules)
},z.int(),data=>data.changes.length)
const feeds=provider(contract,'changes','read_text_file','q',{},r=>r)
const manifest=publish(contract,feeds,tools)
const item={event:'E',site:'A:B',sku:'C',rev:1}
test('independent keys, tuple boundaries, exact strings, types and reset',()=>{
  const validate=identityCheck(rules)
  validate(item)
  validate({...item,event:'F',site:'A',sku:'B:C'})
  validate({...item,event:'e',rev:2})
  validate({...item,event:'G',sku:'c'})
  assert.throws(()=>validate({...item,rev:4}),/duplicate_identity/)
  assert.throws(()=>validate({...item,event:'H'}),/duplicate_identity/)
  identityCheck(rules)(item)
  const check=identityCheck({id:['id']})
  for(const id of [3,'3','03','é','é','__proto__'])check({id})
  for(const id of [null,undefined,NaN,true,'',[],{},2**53,1.25,'\ud800'])
    assert.throws(()=>check({id}),/identity/)
})
test('rules are part of the manifest pin, unknown, repeated or optional fields fail',async()=>{
  const json=JSON.parse(manifest)
  assert.equal(json.version,'hugr-contract/2')
  assert.deepEqual(json.requirements[0].unique,rules)
  const change=(unique:unknown)=>({...contract,sources:{changes:{...contract.sources.changes,unique}}})
  for(const bad of [{},[],()=>[],{a:[]},{a:['unknown']},{a:['event','event']},{a:['extra']},
    {a:['sku','rev'],b:['rev','sku']}])assert.throws(()=>publish(change(bad),feeds,tools))
  await assert.rejects(connect({},{sources:[]},[{contract:change({id:['event']}),feeds,tools,manifestSha256:sha(manifest)}]),/untrusted_manifest/)
})
