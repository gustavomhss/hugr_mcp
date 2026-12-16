import {isDeepStrictEqual as same} from 'node:util'
import {registry} from '../exchange/registry.mjs'
import {all,vendor} from './dialect.mjs'
import {load,read} from './index.mjs'
const tuples=keys=>keys.map(k=>[...k].sort().join(',')).sort()
function analyze(d,b,{i,c,o}){
  const edition=b==='x'?'x':'y'
  const j=all[d].journals.findIndex((_,j)=>vendor(d,j,edition).id===o.id)
  if(j<0)return {supplier:o.id,semantic:false}
  const v=vendor(d,j,edition),r=all[d].journals[j]
  const names=Object.fromEntries(Object.entries(v.wire).map(([k,col])=>[k,Object.keys(i.map).find(f=>i.map[f]===col)]))
  const fields=Object.fromEntries(Object.keys(names).map(k=>[names[k],r.fields[k]]))
  const keys=r.keys.map(key=>key.map(k=>names[k]))
  const shape=same(c.fields,fields)&&same(tuples(keys),tuples(c.keys))&&o.tool===v.tool
  return {supplier:o.id,semantic:true,j,names,shape,contract:c.id}
}
export async function assess(m,d){
  const phases={},pub={}
  for(const b of 'xyr'){
    const item=pub[b]=await load(m,d,b)
    const info=item.entries.map(e=>analyze(d,b,e))
    phases[b]={info,qualified:info.every(x=>x.semantic&&x.shape)&&new Set(info.map(x=>x.j)).size===3}
  }
  const agreements=[]
  for(const [k,a] of phases.x.info.entries()){
    const l=phases.y.info.findIndex(y=>y.j===a.j)
    if(l<0||a.j===undefined)continue
    const b=phases.y.info[l],x=pub.x.entries[k],y=pub.y.entries[l]
    const matching=Object.keys(a.names).filter(f=>a.names[f]===b.names[f]).length
    const shape=same(x.c.fields,y.c.fields)&&same(tuples(x.c.keys),tuples(y.c.keys))&&same(a.names,b.names)
    agreements.push({j:a.j,matching,total:Object.keys(a.names).length,shape,claims:same(x.c.claims,y.c.claims),
      id:x.c.id===y.c.id,tests:same(x.c.valid,y.c.valid)})
  }
  const selection=read('authors/'+m+d+'u/selection.json')
  const roles=m==='h'?Object.fromEntries(selection.roles.map(r=>[r.role,r.contract])):selection
  const ids=Object.values(roles)
  const found=ids.length===3&&new Set(ids).size===3&&ids.every(id=>phases.x.info.some(s=>s.contract===id))
  const actions=readActions(m+d+'u')
  const result={m,d,phases,agreements,found,actions}
  return {result,selection,roles,pub}
}
import {readFileSync} from 'node:fs'
function readActions(tag){
  return readFileSync('authors/'+tag+'/log.ndjson','utf8').trim().split('\n').map(x=>JSON.parse(x)[0])
}
