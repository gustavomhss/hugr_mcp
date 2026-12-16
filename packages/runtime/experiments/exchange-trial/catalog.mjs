import {createHash} from 'node:crypto'
import {registry,validate} from '../exchange/registry.mjs'
import assert from 'node:assert/strict'
export const hash=x=>createHash('sha256').update(x).digest('hex')
export const domains=['a','b','c']
export const tools=['read_text_file','git_show','open_nodes','read_query']
export const servers=['vault','archive','graph','store']
export const slug=s=>'x'+hash(s).slice(0,9)
export const sorted=docs=>[...docs].sort((a,b)=>hash(a.id).localeCompare(hash(b.id),'en'))
export const data=Object.fromEntries(await Promise.all(domains.map(async d=>[d,await import('./'+d+'/cases.mjs')])))
function build(d,j,alt=false,next=false){
  const x=data[d].journals[j],tag=d+j+alt,variant=tag+next
  const id=(s,k)=>slug(s+k)+'/data@1'
  const keys=Object.keys(x.fields)
  const title=alt?x.altTitle:x.title
  const claims=alt?{...x.claims,basis:x.alternative}:x.claims
  assert.notEqual(x.claims.basis,x.alternative)
  const shared={title,tags:x.tags,claims}
  const contract={kind:'contract',id:id(tag,'contract'),...shared,fields:x.fields,keys:x.keys,valid:x.valid,invalid:x.invalid}
  const map=Object.fromEntries(keys.map(k=>[k,slug(variant+k)]))
  const encode=row=>Object.fromEntries(keys.map(k=>[map[k],row[k]]).reverse())
  const columns=Object.fromEntries(keys.map(k=>[map[k],k+' '+JSON.stringify(x.fields[k])+' '+x.meaning[k]]).reverse())
  const tool=tools[(j+domains.indexOf(d)+(next?1:0))%4]
  const offer={kind:'offer',id:id(variant,'offer'),...shared,tool,columns,samples:x.valid.map(encode)}
  const integration={kind:'integration',id:id(variant,'integration'),contract:contract.id,offer:offer.id,map}
  registry([contract,offer,integration])
  return {contract,offer,integration,encode}
}
export const journals=d=>data[d].journals.map((_,j)=>build(d,j))
export const replacement=(d,j)=>build(d,j,false,true)
export const sparse=sorted(domains.flatMap(d=>{
  const {journals:js,cases}=data[d]
  assert.equal(js.length,4)
  assert.equal(cases.length,6)
  for(const t of cases){
    assert.equal(t.answers.length,4)
    for(const a of t.answers)assert(a.decisions.length>=4)
    js.forEach((c,j)=>{validate(c,t.rows[j]);assert(t.rows[j].length>0)})
  }
  return js.flatMap((x,j)=>{
    const {contract,offer,integration}=build(d,j),alt=build(d,j,true)
    const tier=(domains.indexOf(d)+j)%4
    return [alt.contract,alt.offer,alt.integration,offer,...(tier<3?[contract]:[]),...(tier<2?[integration]:[])]
  })
}))
registry(sparse)
