// Portable data only. No code or URL in the index is ever loaded.
import {createHash} from 'node:crypto'
import {isDeepStrictEqual as same} from 'node:util'
export function requireThat(test,reason){if(!test)throw Error(reason)}
const ok=requireThat
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype
const text=x=>typeof x==='string'&&x.length<=256&&x.trim().length>0&&x.isWellFormed()
const label=x=>text(x)&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x)&&!Object.hasOwn(Object.prototype,x)
const list=(a,min=1,max=64)=>Array.isArray(a)&&a.length>=min&&a.length<=max
const distinct=a=>new Set(a).size===a.length
const dict=x=>object(x)&&list(Object.keys(x))&&Object.keys(x).every(label)
const exact=(x,names)=>object(x)&&same(Object.keys(x).sort(),[...names].sort())
const fields=(x,keys)=>ok(exact(x,keys),'fields: '+keys.join(','))
function sorted(x){
  if(Array.isArray(x))return x.map(sorted)
  if(object(x))return Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])]))
  return x
}
export const digest=x=>createHash('sha256').update(JSON.stringify(sorted(x))).digest('hex')
const integer=Number.isSafeInteger
function supported(t){
  return t==='id'||t==='int'||list(t,2,2)&&t.every(integer)&&t[0]<=t[1]||
    list(t)&&t.every(text)&&distinct(t)
}
function accepts(t,x){
  if(t==='id')return text(x)
  if(t==='int')return integer(x)
  if(integer(t[0]))return integer(x)&&t[0]<=x&&x<=t[1]
  return t.includes(x)
}
export function validate(c,rows){
  ok(list(rows,0,10000),'rows')
  const sets=c.keys.map(()=>new Set())
  for(const r of rows){
    fields(r,Object.keys(c.fields))
    for(const [k,t] of Object.entries(c.fields))ok(accepts(t,r[k]),'invalid '+k)
    c.keys.forEach((key,i)=>{
      const token=JSON.stringify(key.map(k=>r[k]))
      ok(!sets[i].has(token),'identity '+key.join(','))
      sets[i].add(token)
    })
  }
  return rows
}
function checkContract(c){
  ok(dict(c.fields)&&Object.values(c.fields).every(supported),'types')
  ok(list(c.keys,1,16)&&c.keys.every(k=>list(k,1,16)&&distinct(k)&&k.every(f=>typeof f==='string'&&Object.hasOwn(c.fields,f))),'keys')
  ok(distinct(c.keys.map(k=>JSON.stringify([...k].sort()))),'redundant key')
  ok(list(c.valid,2,32)&&list(c.invalid,1,32),'conformance examples')
  validate(c,c.valid)
  for(const row of c.invalid){
    fields(row,Object.keys(c.fields))
    let rejected=false
    try{validate(c,[row])}catch{rejected=true}
    ok(rejected,'accepted negative example')
  }
}
function checkOffer(o){
  ok(['read_text_file','git_show','open_nodes','read_query'].includes(o.tool),'tool')
  ok(dict(o.columns)&&Object.values(o.columns).every(text)&&list(o.samples,2,32),'columns')
  for(const row of o.samples){
    fields(row,Object.keys(o.columns))
    ok(Object.values(row).every(x=>text(x)||integer(x)),'sample')
  }
}
export function decode(map,raw){
  fields(raw,Object.values(map))
  return Object.fromEntries(Object.entries(map).map(([k,v])=>[k,raw[v]]))
}
function qualify(c,o,map){
  ok(same(c.claims,o.claims),'semantic mismatch')
  fields(map,Object.keys(c.fields))
  ok(Object.values(map).every(label)&&distinct(Object.values(map)),'binding')
  fields(o.columns,Object.values(map))
  const rows=validate(c,o.samples.map(r=>decode(map,r)))
  ok(same(rows,c.valid),'provider examples differ')
  // A pair of indistinguishable example columns cannot prove order.
  ok(distinct(Object.keys(c.fields).map(k=>JSON.stringify(rows.map(r=>r[k])))),'indistinguishable examples')
  for(const r of c.invalid){
    const wire=Object.fromEntries(Object.entries(map).map(([k,v])=>[v,r[k]]))
    let refused=false
    try{validate(c,[decode(map,wire)])}catch{refused=true}
    ok(refused,'failed negative example')
  }
}
const base=['kind','id','title','tags','claims']
const id=x=>text(x)&&/^[a-z][a-z0-9.-]{0,63}\/[a-z][a-z0-9.-]{0,63}@[1-9][0-9]{0,5}$/.test(x)
const tokenize=s=>s.normalize('NFKD').toLowerCase().split(/[^\p{Letter}\p{Number}]+/u).filter(Boolean)
export function registry(docs){
  ok(list(docs,0,5000),'catalog size')
  const records=new Map(),links=new Map()
  for(const d of structuredClone(docs)){
    ok(object(d)&&id(d.id)&&!records.has(d.id),'invalid or duplicate id '+d?.id)
    ok(JSON.stringify(d).length<=131072,'record size')
    if(d.kind==='integration'){
      fields(d,['kind','id','contract','offer','map'])
      ok(id(d.contract)&&id(d.offer),'integration references')
    }else{
      ok(text(d.title)&&list(d.tags)&&d.tags.every(text)&&dict(d.claims)&&Object.values(d.claims).every(text),'metadata '+d.id)
      if(d.kind==='contract'){
        fields(d,[...base,'fields','keys','valid','invalid'])
        checkContract(d)
      }else{
        ok(d.kind==='offer','kind')
        fields(d,[...base,'tool','columns','samples'])
        checkOffer(d)
      }
    }
    records.set(d.id,d)
  }
  const get=(key,kind)=>{
    const d=records.get(key)
    ok(d&&(!kind||kind===d.kind),'missing '+key)
    return d
  }
  const pairs=new Set()
  for(const i of records.values())if(i.kind==='integration'){
    const c=get(i.contract,'contract'),o=get(i.offer,'offer')
    const pair=c.id+' '+o.id
    ok(!pairs.has(pair),'duplicate integration')
    pairs.add(pair)
    qualify(c,o,i.map)
    links.set(i.id,{id:i.id,contract:c.id,offer:o.id,pin:digest([c,o,i]),tool:o.tool})
  }
  function inspect(key){
    const d=get(key)
    return structuredClone({record:d,sha256:digest(d),qualified:[...links.values()].filter(
      p=>p.id===key||p.contract===key||p.offer===key)})
  }
  function subscribe(roles){
    ok(dict(roles)&&Object.keys(roles).length<=16&&distinct(Object.values(roles)),'roles')
    return {version:1,roles:Object.entries(roles).map(([role,key])=>({role,contract:key,pin:digest(get(key,'contract'))}))}
  }
  function resolve(lock,approvals){
    ok(lock?.version===1&&list(lock.roles,1,16)&&list(approvals,0,512),'subscription')
    const roles=Object.fromEntries(lock.roles.map(r=>[r.role,r.contract]))
    ok(same(lock,subscribe(roles)),'contract changed')
    const accepted=new Map()
    for(const a of approvals){
      const ref=links.get(a.id)
      ok(ref&&ref.pin===a.pin&&!accepted.has(a.id),'unapproved or changed integration')
      accepted.set(a.id,ref)
    }
    return structuredClone(lock.roles.map(({role,contract})=>({
      role,contract:get(contract),bindings:[...accepted.values()].filter(b=>b.contract===contract)
        .map(b=>({...b,map:get(b.id).map}))
    })))
  }
  function search(query=''){
    const words=[...new Set(tokenize(query))]
    const hits=[]
    for(const d of records.values()){
      const parents=d.kind==='integration'?[get(d.contract),get(d.offer)]:[d]
      const title=parents.map(x=>x.title).join(' / ')
      const tokens=new Set(tokenize([d.id,d.kind,title,...parents.flatMap(x=>[
        ...x.tags,...Object.keys(x.claims),...Object.values(x.claims),...Object.keys(x.fields||x.columns)
      ])].join(' ')))
      const score=words.filter(w=>tokens.has(w)).length
      if(!words.length||score)hits.push({id:d.id,kind:d.kind,title,score})
    }
    return hits.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id,'en'))
  }
  return {inspect,search,subscribe,resolve,entries:()=>structuredClone([...records.values()])}
}
