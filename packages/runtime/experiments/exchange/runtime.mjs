// Reuse the v2 executor. Only the locally trusted consumer supplies code.
// The derived v2 manifest is internal. Trust comes from the subscription
// pins, operator approvals and the installed tool table.
import {z} from 'zod'
import {publish,connect} from '../open-contract/v2/runtime.mjs'
import tools from '../open-contract/tools.json' with {type:'json'}
import {sha} from '../portable/contract.mjs'
import {decode,requireThat} from './registry.mjs'
function column(t){
  if(t==='id')return z.string().min(1).max(256).refine(x=>x.trim().length>0&&x.isWellFormed())
  if(t==='int')return z.int()
  return typeof t[0]==='number'?z.int().min(t[0]).max(t[1]):z.enum(t)
}
export function install(index,subscription,approvals,decision){
  const sources=[],feeds=[]
  for(const {role,contract:c,bindings} of index.resolve(subscription,approvals)){
    requireThat(bindings.length>0,'no approved integration for '+role)
    const row=z.strictObject(Object.fromEntries(Object.entries(c.fields).map(([k,t])=>[k,column(t)])))
    const unique=Object.fromEntries(c.keys.map((key,i)=>['key'+i,key]))
    sources.push([role,{row,unique,claims:c.claims}])
    for(const b of bindings)feeds.push({role,tool:b.tool,profile:b.id,claims:c.claims,decode:raw=>decode(b.map,raw)})
  }
  const contract={...decision,sources:Object.fromEntries(sources)}
  const manifestSha256=sha(publish(contract,feeds,tools))
  return {contract,feeds,tools,manifestSha256}
}
export async function openSubscriptions(servers,operator,index,approvals,subscribers){
  const packages=subscribers.map(({subscription,decision})=>install(index,subscription,approvals,decision))
  return connect(servers,operator,packages)
}
