import assert from 'node:assert/strict'
import {suite} from '../transport-trial/suite.mjs'
import {profiles,layout} from './layout.mjs'

// Keep the exact same physical locations for each of four subscribed IDs.
// The operator grants an explicit index entry for each ID.
export function scenarios(d,D) {
  const {encode}=layout(D)
  const ids=[1,2,3,4].map(i=>'network/'+d+i+'@1')
  const sets=ids.map((id,i)=>suite({...D,id,profiles,encode,
    cases:D.cases.map(c=>({...c,answer:c.answers[i]}))}))
  for(const c of D.cases){
    assert.equal(c.answers.length,4)
    for(const [j,role] of D.roles.entries()){
      assert.notEqual(D.claims[j].basis,'estimate-only')
      assert(D.claims[j].basis)
      assert.deepEqual(D.fields[j].slice(0,2),['event','receipt'])
      for(const row of [...c.sources[role],...D.keys[j].map((_,n)=>D.collision(j,n))])
        assert.deepEqual(Object.keys(row).sort(),[...D.fields[j]].sort())
    }
  }
  const entries=sets[0].entries
  const tests=sets.flatMap(({tests},i)=>tests.filter((t,n)=>t.kind==='valid' || n%4===i)
    .map(t=>({...t,consumer:i+1})))
  assert.equal(tests.length,544)
  return {entries,ids,tests}
}
