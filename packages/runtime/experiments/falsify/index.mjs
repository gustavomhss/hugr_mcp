import {readFileSync} from 'node:fs'
import {z} from 'zod'
import {build} from 'esbuild'
import {all,domains,order,code,tools,vendor} from './dialect.mjs'
import {registry} from '../exchange/registry.mjs'
import assert from 'node:assert/strict'
export const read=file=>JSON.parse(readFileSync(file))
const old=read('../exchange-trial/catalog.json')
const packages=new Map()
function convert(t){
  if(t.enum)return t.enum
  if(t.type==='string')return 'id'
  assert.equal(t.type,'integer')
  return t.minimum===Number.MIN_SAFE_INTEGER&&t.maximum===Number.MAX_SAFE_INTEGER?'int':[t.minimum,t.maximum]
}
export async function load(m,d,b){
  const tag=m+d+b
  if(packages.has(tag))return packages.get(tag)
  const dir='authors/'+tag
  const original=b==='r'?await load(m,d,'x'):null
  let docs,feeds
  if(m==='h'){
    docs=read(dir+'/publish.json')
    registry([...(original?.docs??[]),...docs])
  }else{
    const result=await build({entryPoints:[dir+'/publish.ts'],platform:'node',format:'esm',
      bundle:true,write:false,plugins:[{name:'workspace',setup(b){
        b.onResolve({filter:/^zod$/},()=>({path:import.meta.resolve('zod'),external:true}))
      }}]})
    const module=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
    feeds=module.feeds
    docs=feeds.flatMap(f=>{
      const t=f.table,fields=Object.fromEntries(Object.entries(z.toJSONSchema(t.schema).properties).map(([k,v])=>[k,convert(v)]))
      const contract={kind:'contract',id:t.id,title:t.title,tags:t.tags,claims:t.claims,fields,keys:t.keys,valid:t.valid,invalid:t.invalid}
      const o={kind:'offer',id:f.id,title:t.title,tags:t.tags,claims:f.claims,columns:f.columns,samples:f.samples,tool:f.tool}
      const i={kind:'integration',id:code(f.id)+'/link@1',offer:o.id,contract:t.id,map:f.map}
      return [...(original?[]:[contract]),o,i]
    })
  }
  const records=[...(original?.docs??[]),...docs]
  const entries=docs.filter(r=>r.kind==='integration').map(i=>({
    i,c:records.find(c=>c.id===i.contract),o:records.find(o=>o.id===i.offer)}))
  assert.equal(entries.length,3)
  const item={docs,entries,feeds}
  packages.set(tag,item)
  return item
}
// Multiple releases per product line. Only the first publisher is in the
// consumer's registry. Nine close alternatives per domain differ in basis.
export function background(d,count){
  const docs=[]
  const set=(name,v,c,o,map)=>{
    const id=k=>name+'/'+k+'@'+v
    const contract={...c,id:id('history')},offer={...o,id:id('supply')}
    docs.push(contract,offer,{kind:'integration',id:id('access'),contract:contract.id,offer:offer.id,map})
  }
  for(const [j,r] of all[d].journals.entries()){
    const {spec,wire}=vendor(d,j,'x',true)
    for(let v=1;v<=3;v++){
      const meta={title:r.title+' • '+r.near.slice(0,90),tags:r.tags,claims:{basis:r.near,release:String(v)}}
      set(code(d+j+'alternative'),v,{...meta,kind:'contract',fields:r.fields,keys:r.keys,valid:r.valid,invalid:[{...r.valid[0],event:''}]},
        {...meta,kind:'offer',tool:spec.tool,columns:Object.fromEntries(Object.entries(spec.layout).map(([k,a])=>[k,a[1]])),samples:spec.samples},wire)
    }
  }
  const links=old.filter(r=>r.kind==='integration')
  for(let n=0;docs.length<count;n++){
    const f=links[n%links.length],family=code('archive'+Math.floor(n/4)),version=n%4+1
    const c=old.find(r=>r.id===f.contract),o=old.find(r=>r.id===f.offer)
    const claims={...c.claims,series:family,release:String(version)}
    const tag=['district','agency','studio','venue','regional','producer','archive'][Math.floor(n/4)%7]
    const patch={claims,title:tag+' '+c.title,tags:[...c.tags,tag]}
    set(family,version,{...c,...patch},{...o,...patch},f.map)
  }
  return docs.slice(0,count)
}
export async function catalog(m,d,n){
  const source=await load(m,d,'x')
  return order([...background(d,n-9),...source.docs])
}
