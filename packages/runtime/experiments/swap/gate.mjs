import {open} from '../interop/bridge.mjs'
import {validate} from './mapping.mjs'
import {digest} from '../modules/evidence/index.mjs'

export const names={rights:'permission_journal',credits:'team_credits'}
export function publicTools(catalog) {
  return catalog.map(({descriptor,pin})=>({id:pin.slice(0,16),descriptor}))
}
export function decide(catalog,answers) {
  const decisions=[],selected={}
  for(const role of Object.keys(names)) {
    const candidates=[]
    for(const entry of catalog) {
      const key=entry.pin.slice(0,16)
      const p=answers.proposals[key]
      if(p?.role!==role || answers.review[key]?.approve!==true)continue
      try{
        const mapping=validate(entry.descriptor,p)
        candidates.push({server:entry.server,tool:entry.tool,pin:entry.pin,mapping})
      }catch{}
    }
    const status=candidates.length===1?'selected':candidates.length?'ambiguous':'unsupported'
    if(status==='selected') selected[role]=candidates[0]
    decisions.push({role,status,pin:selected[role]?.pin??null})
  }
  return {selected,decisions}
}
export async function discover(host) {
  const session=await open({servers:host.candidates})
  try{return session.catalog}finally{await session.close()}
}
export const manifest=entries=>digest(entries.map(c=>[c.server,c.tool,c.pin]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))))
