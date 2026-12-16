// Precompute a conventional inverted index for the same searchable fields.
const words=s=>s.normalize('NFKD').toLowerCase().split(/[^\p{Letter}\p{Number}]+/u).filter(Boolean)
export function build(docs){
  const records=new Map(docs.map(d=>[d.id,d]))
  const lookup={},hits=[]
  for(const d of docs){
    const parents=d.kind==='integration'?[records.get(d.contract),records.get(d.offer)]:[d]
    const title=parents.map(x=>x.title).join(' / ')
    const tokens=new Set(words([d.id,d.kind,title,...parents.flatMap(x=>[
      ...x.tags,...Object.keys(x.claims),...Object.values(x.claims),...Object.keys(x.fields||x.columns)
    ])].join(' ')))
    const i=hits.length
    hits.push({id:d.id,kind:d.kind,title})
    for(const token of tokens)(lookup['.'+token]??=[]).push(i)
  }
  return {hits,lookup}
}
export function search({lookup,hits},s){
  const counts=new Map()
  const tokens=new Set(words(s))
  if(!tokens.size)hits.forEach((_,i)=>counts.set(i,0))
  for(const t of tokens)for(const i of lookup['.'+t]??[])counts.set(i,(counts.get(i)||0)+1)
  return [...counts].map(([i,score])=>({...hits[i],score})).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id,'en'))
}
