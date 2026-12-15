import {tools} from '../transport-trial/suite.mjs'
const servers=[['vault','archive','graph'],['graph','store','vault']]
export const profiles=servers.map((family,e)=>family.map((_,j)=>['prime','estimate'].map(tag=>'line'+e+j+'-'+tag)))
export function layout({roles,claims,fields}){
  function encode(e,j,row,invalid){
    const data=fields[j].map(k=>row[k])
    if(invalid)data[0]=false
    if(!e)return {kind:'record-'+j,data}
    const [event,receipt,...rest]=data
    return {trace:[receipt,event],record:Object.fromEntries(rest.reverse().map((v,i)=>['v'+i,v]))}
  }
  function spec(e){
    return (e?
      'Each raw row is exactly {trace:[receipt,event],record:{v0:...,v1:...,...}}. The listed fields after event and receipt are assigned in REVERSE order to v0,v1,... through the last slot.':
      'Each raw row is exactly {kind:"record-J",data:[...]}, where J is the numeric role index below and data is the exact listed tuple in order.')+
      ' Values retain exact canonical types. Objects and arrays have no extras. The first profile in each pair carries all canonical claims. The second differs only in basis, which is "estimate-only".\n\n'+
      roles.map((role,j)=>JSON.stringify({j,role,tool:tools[servers[e][j]],profiles:profiles[e][j],fields:fields[j],claims:claims[j]})).join('\n')
  }
  return {encode,spec}
}
