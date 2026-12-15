// Supplemental offline topology inspection. No author modules are loaded.
import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {hash} from '../transport-trial/suite.mjs'
import {profiles} from './layout.mjs'

const digest=x=>hash(JSON.stringify(x))
const counts={stable:0,repinned:0,roleLinks:0,profileLinks:0,exactClaims:0}
const requirements=new Set(), bindings=new Set(), outputs=new Set()
for(const d of 'abc'){
  const read=stage=>JSON.parse(readFileSync('receipts/'+stage+'h'+d+'.json'))
  const before=read('first'),after=read('extended')
  const {claims,keys,roles}=await import('./'+d+'/cases.mjs')
  const tuples=ks=>ks.map(k=>JSON.stringify([...k].sort())).sort()
  for(const [i,manifest] of after.entries()){
    const {id,input,requirements:rs,output,profiles:ps}=manifest
    if(['id','input','requirements','output'].every(k=>same(manifest[k],before[i][k])))counts.stable++
    if(digest(manifest)!==digest(before[i]))counts.repinned++
    outputs.add(digest(output))
    for(const [j,r] of rs.entries()){
      if(r.role===roles[j]&&same(claims[j],r.claims)&&same(tuples(keys[j]),tuples(Object.values(r.unique))))counts.exactClaims++
      requirements.add(digest(r))
      counts.roleLinks++
      for(const p of ps.filter(p=>p.role===r.role&&same(p.claims,r.claims))){
        if(!profiles.some(f=>f[j][0]===p.profile))throw Error(id+' profile')
        counts.profileLinks++
        bindings.add(digest(p))
      }
    }
  }
}
console.log({...counts,outputs:outputs.size,uniqueRequirements:requirements.size,uniqueMatchingBindings:bindings.size})
