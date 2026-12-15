// Reuse exactly the client's discovery, descriptor pins and codecs.
// A caller chooses its own profiles, semantic roles, claims and key rules.
import {open} from '../interop/bridge.mjs'
import {bind,chunks,observations} from '../open-contract/wire.mjs'
import {check,identifier,sha} from '../portable/contract.mjs'
import tools from '../open-contract/tools.json' with {type:'json'}

export async function openTransport(servers){
  const session=await open({servers})
  function prepare(source,tool){
    const s=structuredClone(source)
    check(Object.hasOwn(tools,tool),'unknown_tool')
    const binding=tools[tool]
    const live=session.catalog.find(t=>t.server===s.server&&t.tool===tool)
    check(live&&live.pin===binding.descriptor,'descriptor')
    check(/^[a-f0-9]{64}$/.test(identifier(s.sha256)),'commitment')
    const args=bind(binding,s)
    return async ()=>{
      const data=await session.operation().call(s.server,tool,args,binding.codec==='graph'?'auto':'text')
      const text=binding.codec==='graph'?observations(data,s.locator.name):
        binding.codec==='chunks'?chunks(data):data
      check(typeof text==='string'&&text.isWellFormed()&&sha(text)===s.sha256,'digest')
      const body=JSON.parse(text)
      for(const k of ['org','snapshot','profile'])check(body[k]===s[k],'scope')
      check(body.complete===true&&Array.isArray(body.rows)&&body.rows.length<=10000,'incomplete')
      return body.rows
    }
  }
  return {prepare,close:session.close}
}
