import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {z} from 'zod'
import {registry,validate,digest} from './registry.mjs'
import {install} from './runtime.mjs'
import example from './example.json' with {type:'json'}
const [c,o,i]=example
const next={...o,id:'inland/mass@2',tool:'open_nodes'}
const link={...i,id:'inland/maps@2',offer:next.id}
const index=registry(example)
const roles={weighing:c.id}
const decision={id:'loads/total@1',input:z.strictObject({}),output:z.int(),decide:data=>data.weighing.reduce((s,r)=>s+r.mass,0)}
test('search and inspect stable public data, with no accidental mutation',()=>{
  assert.equal(index.search('net mass').length,3)
  assert.equal(index.search('port weight')[0].id,i.id)
  assert.equal(index.search('absent').length,0)
  const view=index.inspect(c.id)
  view.record.fields.mass='int'
  assert.deepEqual(index.inspect(c.id).record,c)
  assert.equal(index.inspect(o.id).qualified.length,1)
  assert.throws(()=>registry([...example,c]))
  assert.throws(()=>registry([{...c,execute:'file'}]))
})
test('independent authored examples and exact claims',()=>{
  for(const change of [{claims:{...o.claims,basis:'gross'}},{claims:{...o.claims,unit:'lb'}},
    {samples:[...o.samples].reverse()},{samples:[o.samples[0],o.samples[0]]},{tool:'unknown'}])
    assert.throws(()=>registry([c,{...o,...change},i]))
  for(const map of [{mass:'B',box:'M'},{box:'B',mass:'B'},{box:'B'}])
    assert.throws(()=>registry([c,o,{...i,map}]))
  assert.throws(()=>registry([{...c,invalid:c.valid}]))
  assert.throws(()=>registry([{...c,keys:[['box'],['box']]}]))
  assert.throws(()=>registry([c,o,i,{...i,id:'dup/binding@1'}]))
})
test('independent typed identities preserve tuple boundaries',()=>{
  const fc={...c,fields:{x:'id',y:'id',v:'int'},keys:[['x','y'],['v']]}
  const a={x:'A:',y:'B',v:1},b={x:'A',y:':B',v:2}
  validate(fc,[a,b])
  for(const t of [{...a,v:3},{...b,v:1},{...b,v:'2'},{...b,other:1}])
    assert.throws(()=>validate(fc,[a,t]))
})
test('new approval leaves the subscription and decision intact, revocation removes access',()=>{
  const lock=index.subscribe(roles)
  const updated=registry([...example,next,link])
  assert.deepEqual(updated.subscribe(roles),lock)
  const before=index.inspect(c.id).qualified,after=updated.inspect(c.id).qualified
  assert.equal(install(updated,lock,before,decision).feeds.length,1)
  const pkg=install(updated,lock,after,decision)
  assert.equal(pkg.feeds.length,2)
  assert.equal(pkg.contract.decide,decision.decide)
  assert.deepEqual(pkg.feeds[1].decode(o.samples[0]),c.valid[0])
  assert.throws(()=>pkg.feeds[0].decode({...o.samples[0],more:1}))
  assert.throws(()=>install(updated,lock,[],decision))
  assert.throws(()=>install(updated,lock,[...before,...before],decision))
  assert.throws(()=>install(updated,lock,[{id:i.id,pin:'bad'}],decision))
  assert.throws(()=>install(registry([{...c,keys:[['mass']]},o,i]),lock,before,decision))
  assert.throws(()=>install(registry([c,{...o,tool:'git_show'},i]),lock,before,decision))
  assert.equal(digest({a:1,b:2}),digest({b:2,a:1}))
})
test('equal example columns leave bindings unproven',()=>{
  const row={...c,fields:{box:'id',copy:'id',mass:'int'},valid:c.valid.map(r=>({...r,copy:r.box})),
    invalid:[{box:'a',mass:false,copy:'b'}]}
  const raw={...o,columns:{...o.columns,C:'copy'},samples:o.samples.map(r=>({...r,C:r.B}))}
  assert.throws(()=>registry([row,raw,{...i,map:{...i.map,copy:'C'}}]),/indistinguishable/)
})
test('atomic append-only CLI publication, rollback, export and clean reader',()=>{
  const cwd=mkdtempSync(join(tmpdir(),'reg-'))
  const write=(name,x)=>writeFileSync(join(cwd,name),JSON.stringify(x))
  const cli=(...args)=>JSON.parse(execFileSync(process.execPath,[join(import.meta.dirname,'cli.mjs'),...args],
    {cwd,env:{},stdio:['ignore','pipe','pipe']}))
  write('catalog.json',example)
  write('roles.json',roles)
  const lock=cli('subscribe','roles.json')
  write('docs.json',[next,{...link,map:{box:'B'}}])
  assert.throws(()=>cli('publish','docs.json'))
  assert.equal(cli('search').length,3)
  write('docs.json',[link,next])
  assert.equal(cli('check','docs.json'),5)
  cli('publish','docs.json')
  assert.throws(()=>cli('publish','docs.json'))
  cli('export','fresh.json')
  const updated=registry(JSON.parse(readFileSync(join(cwd,'fresh.json'))))
  assert.deepEqual(lock,updated.subscribe(roles))
  assert.equal(updated.inspect(c.id).qualified.length,2)
})
