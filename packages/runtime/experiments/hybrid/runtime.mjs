import {check,compileHybrid,get,normalizeWith,sha} from '../portable/contract.mjs'
import {openReader} from '../portable/adapter.mjs'

// The operator supplies callbacks, never a URL or executable from the manifest.
// A callback runs with the host's permissions. Trust and pin its code separately.
export function prepare(raw,index,transforms={}){
  check(sha(raw)===index.manifestSha256,'untrusted_manifest')
  const profiles=compileHybrid(raw)
  const registry=new Map()
  for(const profile of profiles.values())for(const f of Object.values(profile.fields)){
    if(Array.isArray(f))continue
    check(Object.hasOwn(transforms,f.using)&&typeof transforms[f.using]==='function','missing_transform')
    registry.set(f.using,transforms[f.using])
  }
  function field(row,f){
    if(Array.isArray(f))return get(row,f)
    const inputs=f.inputs.map(path=>structuredClone(get(row,path)))
    const value=registry.get(f.using)(Object.freeze(inputs))
    if(typeof value==='bigint')return String(value)
    check(typeof value==='string'||Number.isSafeInteger(value),'invalid_transform_output')
    return value
  }
  return {profiles,decode:(profile,source,text)=>normalizeWith(profile,source,text,field)}
}
export async function connect(servers,raw,index,transforms){
  const {profiles,decode}=prepare(raw,index,transforms)
  return openReader(servers,profiles,index,decode)
}
