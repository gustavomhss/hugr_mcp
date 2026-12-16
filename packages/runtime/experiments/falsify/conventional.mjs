// Plain shared TypeScript packages, using the same verified MCP transport.
import assert from 'node:assert/strict'
import {openTransport} from '../transport-trial/transport.mjs'
export async function connect(servers,operator,packages){
  const io=await openTransport(servers)
  return {close:io.close,async run(id,org,snapshot,input){
    const p=packages.get(id)
    assert(p&&org&&snapshot&&Number.isSafeInteger(input.at))
    const scoped=operator.sources.filter(s=>s.contract===id&&s.org===org&&s.snapshot===snapshot)
    const pairs=scoped.map(s=>{
      const feed=p.feeds.find(f=>f.id===s.profile)
      assert(feed)
      return {s,feed}
    })
    const plan=Object.entries(p.roles).map(([alias,key])=>{
      const matches=pairs.filter(x=>x.feed.table.id===key)
      assert.equal(matches.length,1)
      const [{s,feed}]=matches
      return {alias,feed,load:io.prepare(s,feed.tool)}
    })
    const values=[]
    for(const {alias,feed,load} of plan)values.push([alias,p.read(feed,await load())])
    const sources=Object.fromEntries(values)
    const answer=p.decide(structuredClone(sources),input)
    assert(Array.isArray(answer.decisions))
    return {sources,answer}
  }}
}
