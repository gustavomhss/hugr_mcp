// Optional post-study diagnostic. Inspect manifests without executing author code.
import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
const ruleSet=keys=>keys.map(fields=>JSON.stringify(fields.slice().sort())).sort()
for(const [i,domain] of ['a','b','c'].entries()){
  const {id,roles,keys,profiles}=await import('./'+domain+'/cases.mjs')
  const read=phase=>JSON.parse(readFileSync('receipts/'+phase+'h'+(i+1)+'.json','utf8'))
  const original=read('first'),extended=read('extended')
  const correctKeys=roles.filter((name,j)=>{
    const r=extended.requirements.find(role=>role.role===name)
    return r && same(ruleSet(Object.values(r.unique)),ruleSet(keys[j]))
  })
  const all=profiles.flat(2)
  const listed=extended.profiles.map(p=>p.profile)
  const stable=['id','input','requirements','output'].every(k=>same(original[k],extended[k]))
  console.log({id,stable,matchingKeySets:correctKeys.length,profiles:same([...all].sort(),listed.sort())})
}
