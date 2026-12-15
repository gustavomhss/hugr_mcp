import {isDeepStrictEqual as same} from 'node:util'
import {z} from 'zod'
import {open} from '../../interop/bridge.mjs'
import {check,sha,identifier} from '../../portable/contract.mjs'
import {bind,observations,chunks} from '../wire.mjs'

const name=z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,95}$/)
const labels=z.record(name,z.string().min(1).max(256)).refine(x=>Object.keys(x).length>0)
const descriptor=z.string().regex(/^[a-f0-9]{64}$/)
const idPattern=z.string().regex(/^[a-z][a-z0-9.-]{0,79}\/[a-z][a-z0-9.-]{0,79}@[1-9][0-9]{0,5}$/)
const describe=schema=>z.toJSONSchema(schema)
function unique(items){
  check(items.length===new Set(items).size,'duplicate')
}
function constraints(row, rules){
  check(row.type==='object'&&Array.isArray(row.required),'expected_object_row')
  const entries=Object.entries(z.record(name,z.array(name).min(1).max(16)).parse(rules))
  check(entries.length>0&&entries.length<=16,'identity_rules')
  for(const [,fields] of entries){
    unique(fields)
    for(const field of fields){
      check(Object.hasOwn(row.properties,field)&&row.required.includes(field),'identity_field')
    }
  }
  unique(entries.map(([,fields])=>JSON.stringify([...fields].sort())))
  return Object.fromEntries(entries)
}

// This closure and its indexes live for exactly one source export.
export function identityCheck(rules){
  const indexes=Object.values(rules).map(fields=>({fields,seen:new Set()}))
  check(indexes.length>0,'identity_rules')
  return row=>{
    for(const {fields,seen} of indexes){
      const key=fields.map(field=>{
        check(Object.hasOwn(row,field),'identity_field')
        const x=row[field]
        check(Number.isSafeInteger(x)||(typeof x==='string'&&x.length&&x.isWellFormed()),'identity')
        return x
      })
      const token=JSON.stringify(key)
      check(!seen.has(token),'duplicate_identity')
      seen.add(token)
    }
  }
}
export function publish(contract,feeds,tools){
  const {id,input,sources,output,decide}=contract
  idPattern.parse(id)
  const roles=Object.keys(sources)
  check(roles.length>0&&roles.length<=16&&typeof decide==='function')
  const requirements=roles.map(role=>{
    const {claims,row,unique:rules}=sources[role]
    const schema=describe(row)
    return {role:name.parse(role),claims:labels.parse(claims),row:schema,unique:constraints(schema,rules)}
  })
  check(feeds.length>0&&feeds.length<=512)
  const profiles=feeds.map(({profile,role,tool,claims,decode})=>{
    check(roles.includes(role)&&typeof decode==='function'&&Object.hasOwn(tools,tool))
    const {descriptor:pin,args,codec}=tools[tool]
    check(['text','graph','chunks'].includes(codec)&&Object.keys(args).length>0)
    check(same(Object.keys(claims).sort(),Object.keys(sources[role].claims).sort()),'claim_keys')
    return {profile:identifier(profile),role,tool:identifier(tool),claims:labels.parse(claims),
      descriptor:descriptor.parse(pin),args,codec}
  })
  unique(profiles.map(p=>p.profile))
  return JSON.stringify({version:'hugr-contract/2',id,input:describe(input),requirements,output:describe(output),profiles})
}

function install({contract,feeds,tools,manifestSha256}){
  const raw=publish(contract,feeds,tools)
  check(sha(raw)===manifestSha256,'untrusted_manifest')
  const spec=JSON.parse(raw)
  const roles=spec.requirements.map(r=>{
    return {...r,row:contract.sources[r.role].row}
  })
  const profiles=new Map(spec.profiles.map((p,i)=>[p.profile,{...p,decode:feeds[i].decode}]))
  const {input,output,decide}=contract
  return {id:spec.id,input,output,decide,roles,profiles}
}

function decodeRows(role,p,s,text){
  check(typeof text==='string'&&text.isWellFormed()&&sha(text)===s.sha256,'digest')
  const data=JSON.parse(text)
  for(const k of ['profile','org','snapshot'])check(data[k]===s[k],'scope')
  check(data.complete===true&&Array.isArray(data.rows)&&data.rows.length<=10000,'incomplete')
  const validate=identityCheck(role.unique)
  return data.rows.map(raw=>{
    const row=role.row.parse(p.decode(raw))
    validate(row)
    return row
  })
}

// Modules are reviewed and installed by the operator. The manifest describes
// data only. No executable is resolved from a remote descriptor or profile.
export async function connect(servers,index,packages){
  const installed=packages.map(install)
  unique(installed.map(c=>c.id))
  check(Array.isArray(index.sources)&&index.sources.length<=100000)
  const sources=structuredClone(index.sources)
  const session=await open({servers})
  return {close:session.close,async run(id,org,snapshot,input){
    const c=installed.find(x=>x.id===id)
    check(c,'unsupported_contract')
    const request=c.input.parse(input)
    identifier(org)
    identifier(snapshot)
    const candidates=sources.filter(s=>s.org===org&&s.snapshot===snapshot&&s.contract===id).map(s=>{
      const p=c.profiles.get(s.profile)
      check(p,'unknown_profile')
      return {p,s}
    })
    const plan=c.roles.map(role=>{
      const matches=candidates.filter(({p})=>p.role===role.role&&same(p.claims,role.claims))
      check(matches.length===1,'ambiguous_or_missing')
      const [{s,p}]=matches
      const live=session.catalog.find(t=>t.server===s.server&&t.tool===p.tool)
      check(live&&live.pin===p.descriptor,'descriptor')
      descriptor.parse(s.sha256)
      return {role,p,s,args:bind(p,s)}
    })
    const op=session.operation()
    const rows=[]
    for(const {role,p,s,args} of plan){
      const data=await op.call(s.server,p.tool,args,p.codec==='graph'?'auto':'text')
      const text=p.codec==='graph'?observations(data,s.locator.name):p.codec==='chunks'?chunks(data):data
      rows.push([role.role,decodeRows(role,p,s,text)])
    }
    const normalized=Object.fromEntries(rows)
    const answer=c.output.parse(c.decide(structuredClone(normalized),request))
    check(Buffer.byteLength(JSON.stringify(answer))<=1048576,'output_limit')
    return {sources:normalized,answer}
  }}
}
