import './freeze.mjs'
import {join} from 'node:path'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {isDeepStrictEqual as same} from 'node:util'
import {root,start,seed} from '../real-trial/backend.mjs'
import {execute} from '../open-trial/app.mjs'
import {connect} from '../open-contract/v2/runtime.mjs'
import {digest} from '../exchange/registry.mjs'
import {servers,tools} from './catalog.mjs'
import {tags,inspect,scenarios} from './judge.mjs'

const people=await Promise.all(tags.map(inspect))
const ready=people.filter(p=>p.current)
const groups=ready.map(scenarios)
const entries=groups.flatMap(g=>g.entries),tests=groups.flatMap(g=>g.tests)
const results=[]
if(entries.length){
  seed(entries)
  const sources=JSON.parse(readFileSync(join(root,'index.json')))
  assert.equal(sources.length,entries.length)
  const lookup=new Map(entries.map(({ref},i)=>[ref,sources[i]]))
  function expectedCall(ref){
    const {server,locator:l}=lookup.get(ref)
    return [server,tools[servers.indexOf(server)],{vault:{path:l.path},archive:{repo_path:l.repo,revision:l.commit+':'+ref},
      graph:{names:[ref]},store:{query:"SELECT pos, chunk FROM chunks WHERE ref = '"+ref+"' ORDER BY pos"}}[server]]
  }
  for(const phase of ['current','future']){
    const pool=await start(phase)
    try{
      const session=await connect(pool.servers,{sources},ready.map(p=>p[phase]))
      const log=()=>readFileSync(join(root,phase+'.ndjson'),'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s))
      let n=0
      try{
        for(const t of tests.filter(t=>t.phase===phase)){
          const actual=await execute(session,structuredClone(t.request))
          const calls=log().slice(n)
          n+=calls.length
          const expected=t.calls.map(expectedCall)
          const exact=same(t.expected,actual),reads=same(calls,expected)
          results.push({tag:t.tag,phase,mode:t.mode,k:t.k,exact,reads,correct:exact&&reads,
            calls:calls.map(([server,tool],i)=>[server,tool,same(calls[i],expected[i])]),
            expected:digest(t.expected),observed:digest(actual),...(!exact?{actual,required:t.expected}:{})})
        }
      }finally{await session.close()}
      assert.equal(log().length,n)
    }finally{pool.close()}
  }
}
const output={authors:people.map(p=>p.score),results}
writeFileSync(join(root,'results.json'),JSON.stringify(output,null,2)+'\n',{flag:'wx'})
console.log({installed:ready.length,passed:results.filter(r=>r.correct).length,executions:results.length})
