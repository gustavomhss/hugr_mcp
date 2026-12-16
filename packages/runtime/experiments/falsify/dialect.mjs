import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {validate} from '../exchange/registry.mjs'
export const hash=x=>createHash('sha256').update(x).digest('hex')
export const code=x=>'k'+hash(x).slice(0,9)
export const order=xs=>[...xs].sort((a,b)=>hash(a.id).localeCompare(hash(b.id),'en'))
export const tools=['read_text_file','git_show','open_nodes','read_query']
export const servers=['vault','archive','graph','store']
export const domains=['a','b','c']
export const all=Object.fromEntries(await Promise.all(domains.map(async d=>[d,await import('./'+d+'/cases.mjs')])))
export function vendor(d,j,b,near=false){
  const r=all[d].journals[j],key=d+j+b+near
  const id=code(key)+'/export@1',tool=tools[(j+domains.indexOf(d)+(b==='y'?1:0))%4]
  const wire=Object.fromEntries(Object.keys(r.fields).map(k=>[k,code(key+'field'+k)]))
  const rename=row=>Object.fromEntries(Object.entries(wire).map(([k,v])=>[v,row[k]]).sort())
  const samples=(b==='y'?[...r.valid].reverse():r.valid).map(rename)
  const layout=Object.fromEntries(Object.keys(wire).map(k=>[wire[k],[r.fields[k],r.descriptions[k]]]).sort())
  const spec={id,tool,description:near?r.near:r.meaning,layout,unique:r.keys.map(k=>k.map(f=>wire[f])),samples}
  return {id,tool,spec,wire,rename}
}
export function packet(d,b,maintenance=false){
  return order(all[d].journals.flatMap((_,j)=>(maintenance?[true,false]:[false]).map(n=>vendor(d,j,b,n).spec)))
}
export function verify(){
  for(const d of domains){
    const {journals,cases,collision}=all[d]
    assert.equal(journals.length,3)
    assert.equal(cases.length,6)
    for(const t of cases)assert(t.answer.decisions.length>=5)
    for(const [j,r] of journals.entries()){
      assert.equal(Object.keys(r.fields)[0],'event')
      assert.deepEqual(Object.keys(r.fields).sort(),Object.keys(r.descriptions).sort())
      assert.equal(new Set(Object.keys(r.fields).map(f=>JSON.stringify(r.valid.map(row=>row[f])))).size,Object.keys(r.fields).length)
      validate(r,r.valid)
      for(const t of cases)validate(r,t.rows[j])
      for(const n of [0,1]){
        const extra=collision(j,n)
        validate(r,[extra])
        for(const [i,key] of r.keys.entries())assert.equal(cases[0].rows[j].some(row=>key.every(k=>row[k]===extra[k])),i===n)
      }
    }
  }
}
