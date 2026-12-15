// Compile author-side bindings to a portable JSON file plus local callbacks.
// This module has no runtime dependencies and never opens a connection.
type Scalar = string | number
type Segment = string | number
type Path = Segment | readonly Segment[]
export type Transform = (inputs: readonly unknown[]) => Scalar | bigint
export type Derived = {using:string, inputs:Segment[][]}
type Field = Path | Derived
type Envelope = Record<'org'|'snapshot'|'profile'|'complete'|'rows',Path>
type Shared = {tool:string, envelope:Envelope}
type CommonClaim = 'scope'|'version'|'coverage'|'identity'
type Claims<K extends string> = Record<string,Partial<Record<CommonClaim|K,string>>>
export type Credits = Shared & {
  role:'credits', ids:Claims<'pool'|'absent'>, unitsPerCredit:number,
  fields:Record<'team'|'credits',Field>
}
export type Rights = Shared & {
  role:'rights', ids:Claims<'clock'|'interval'>, time:'s'|'ms'|'us'|'iso',
  codes: Record<'ALLOW'|'DENY'|'VOID',Scalar>,
  fields: Record<'contract'|'revision'|'published'|'effect'|'id'|'master'|'market'|'start'|'end',Field>
}
type Transport = {descriptor:string,codec:string,args:Record<string,string>}
export type Integration = {readonly manifest:string, readonly transforms:Readonly<Record<string,Transform>>}
const path=(v:Path):Segment[]=>typeof v==='object'?[...v]:[v]
export const derive=(using:string,...inputs:Path[]):Derived=>({using,inputs:inputs.map(path)})
export function whole(v:unknown):bigint {
  if(typeof v==='number' && Number.isSafeInteger(v) && v>=0)return BigInt(v)
  if(typeof v==='string' && /^(0|[1-9][0-9]{0,39})$/.test(v))return BigInt(v)
  throw Error('invalid_whole')
}
export function define(tools:Record<string,Transport>, feeds:readonly (Rights|Credits)[],
  transforms:Record<string,Transform>={}):Integration {
  const base={
    rights:{scope:'org',version:'snapshot',coverage:'all-revisions',identity:'contract-revision',clock:'published',interval:'half-open'},
    credits:{scope:'org',version:'snapshot',coverage:'opening-net',identity:'team',pool:'all-telescopes',absent:'zero'}
  }
  let computed=false
  const profiles=feeds.flatMap(({ids,fields,envelope,...feed})=>{
    if(!Object.hasOwn(tools,feed.tool)||!Object.keys(ids).length)throw Error('missing_binding')
    const header=Object.fromEntries(Object.entries(envelope).map(([k,v])=>[k,path(v)]))
    const body=Object.fromEntries(Object.entries(fields).map(([k,v])=>{
      if(typeof v==='object'&&'using' in v){
        computed=true
        if(!Object.hasOwn(transforms,v.using)||typeof transforms[v.using]!=='function')throw Error('missing_transform')
        return [k,v]
      }
      return [k,path(v)]
    }))
    return Object.entries(ids).map(([id,diff])=>({...tools[feed.tool],...feed,id,
      claims:{...base[feed.role],...diff},envelope:header,fields:body}))
  })
  const manifest=JSON.stringify({version:computed?'semantic-export/2':'semantic-export/1',profiles})
  return Object.freeze({manifest,transforms:Object.freeze({...transforms})})
}
