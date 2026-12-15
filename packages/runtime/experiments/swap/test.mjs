import {test} from 'node:test'
import assert from 'node:assert/strict'
import {collect,validate} from './mapping.mjs'
import {decide} from './gate.mjs'
const descriptor={description:'Complete historical team funds for an exact tenant snapshot',annotations:{readOnlyHint:true}}
const p={role:'credits',proof:{scope:'tenant snapshot',coverage:'Complete',meaning:'team funds'},
 args:{org:'$org',version:'$snapshot',pg:'$cursor'},check:{ok:true,org:'$org'},rows:'values',
 fields:{team:'key',credits:'value'},divide:100,paging:{kind:'cursor',path:'next'}}
const args={org:'x',snapshot:'abc'}
const page={org:'x',ok:true,values:[{key:'red',value:100}],next:null}
test('evidence and two votes are necessary, ambiguous equivalents block',()=>{
  const catalog=[{server:'demo',tool:'read',pin:'123',descriptor}]
  const votes={proposals:{'123':p},review:{'123':{approve:true}}}
  assert.equal(decide(catalog,votes).selected.credits.tool,'read')
  assert.deepEqual(decide([...catalog,...catalog],votes).selected,{})
  assert.deepEqual(decide(catalog,{...votes,review:{}}).selected,{})
  assert.throws(()=>validate(descriptor,{...p,proof:{...p.proof,scope:'invented'}}))
})
test('only exact conversion and complete consistent data',async()=>{
  const seen=[]
  assert.deepEqual(await collect(p,args,async input=>{
    seen.push(input)
    return input.pg?page:{...page,values:[],next:'p1'}
  }),[{team:'red',credits:1}])
  assert.deepEqual(seen,[{org:'x',version:'abc'},{org:'x',version:'abc',pg:'p1'}])
  for(const patch of [{org:'y'},{ok:false},{next:'loop'},{values:[{key:'red',value:101}]},{values:[...page.values,...page.values]}])
    await assert.rejects(collect(p,args,async()=>({...page,...patch})))
})
