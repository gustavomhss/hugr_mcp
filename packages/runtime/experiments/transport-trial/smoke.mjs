// Infrastructure smoke test using the old trial's records only.
import assert from 'node:assert/strict'
import {root,start} from '../real-trial/backend.mjs'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {openTransport} from './transport.mjs'
import {tools} from './suite.mjs'
const sources=JSON.parse(readFileSync(join(root,'index.json')))
const calls=()=>readFileSync(join(root,'transportcheck.ndjson'),'utf8').split('\n').filter(Boolean)
const pool=await start('transportcheck')
try{
  const io=await openTransport(pool.servers)
  try{
    const s=sources[0]
    assert.throws(()=>io.prepare({...s,sha256:'bad'},tools[s.server]))
    assert.throws(()=>io.prepare(s,'unapproved'))
    assert.equal(calls().length,0)
    for(const [server,tool] of Object.entries(tools)){
      const sample=sources.find(x=>x.server===server&&x.snapshot.match(/^cut-(0|36|72|108)$/))
      const rows=await io.prepare(sample,tool)()
      assert(rows.length>0)
    }
    assert.equal(calls().length,4)
    await assert.rejects(io.prepare({...s,org:s.org+'x'},tools[s.server]),/scope/)
    await assert.rejects(io.prepare({...s,sha256:'0'.repeat(64)},tools[s.server]),/digest/)
    assert.equal(calls().length,6)
    console.log('Four server reads and preflight, scope and digest checks passed')
  }finally{await io.close()}
}finally{pool.close()}
