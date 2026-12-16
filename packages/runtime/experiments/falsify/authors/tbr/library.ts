// Conventional TypeScript/Zod control. All code is locally installed.
import {z} from 'zod'
import assert from 'node:assert/strict'
export {z}
export type Labels=Record<string,string>
export type Table={
  id:string,title:string,tags:string[],claims:Labels,schema:z.ZodObject,
  keys:string[][],valid:Record<string,unknown>[],invalid:Record<string,unknown>[]
}
export type Binding={
  id:string,table:Table,tool:string,claims:Labels,map:Record<string,string>,
  samples:Record<string,unknown>[],columns:Labels
}
export const text=z.string().max(256).refine(x=>x.trim().length>0&&x.isWellFormed())
export function rows(table:Table,raw:unknown[]){
  const seen=table.keys.map(()=>new Set())
  return raw.map(value=>{
    const row=table.schema.parse(value)
    table.keys.forEach((tuple,i)=>{
      const k=JSON.stringify(tuple.map(field=>row[field]))
      assert(!seen[i].has(k))
      seen[i].add(k)
    })
    return row
  })
}
export function table<T extends Table>(t:T):T{
  assert(t.id&&t.title&&t.tags.length&&Object.keys(t.claims).length)
  assert(t.keys.length&&t.keys.every(k=>k.length&&k.every(x=>Object.hasOwn(t.schema.shape,x))))
  assert(t.valid.length>=2&&t.invalid.length>0)
  assert.deepEqual(rows(t,t.valid),t.valid)
  for(const row of t.invalid)assert(!t.schema.safeParse(row).success)
  return t
}
export function read(feed:Binding,input:unknown[]){
  const names=Object.values(feed.map).sort()
  return rows(feed.table,input.map(row=>{
    assert(row&&typeof row==='object'&&!Array.isArray(row))
    assert.deepEqual(Object.keys(row).sort(),names)
    return Object.fromEntries(Object.entries(feed.map).map(([k,v])=>[k,(row as Record<string,unknown>)[v]]))
  }))
}
export function bind(b:Binding):Binding{
  assert.deepEqual(b.claims,b.table.claims)
  assert.deepEqual(Object.keys(b.map).sort(),Object.keys(b.table.schema.shape).sort())
  assert.deepEqual(Object.values(b.map).sort(),Object.keys(b.columns).sort())
  assert.deepEqual(read(b,b.samples),b.table.valid)
  return b
}
