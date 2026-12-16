import {readFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const read=f=>JSON.parse(readFileSync(f))
if(existsSync('registry.mjs')){
  const {registry}=await import('./registry.mjs')
  const docs=read('publish.json')
  const existing=existsSync('original.json')?read('original.json'):[]
  const index=registry([...existing,...docs])
  assert.equal(docs.filter(d=>d.kind==='integration').length,3)
  for(const d of docs.filter(d=>d.kind==='integration'))assert.equal(index.inspect(d.id).qualified.length,1)
}else{
  const {feeds}=await import('./publish.ts')
  assert.equal(feeds.length,3)
  assert.equal(new Set(feeds.map(f=>f.id)).size,3)
}
console.log('accepted')
