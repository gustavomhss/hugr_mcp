import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {createLocalServer} from '../../../src/server.ts'
import {capability} from '@hugr/contracts'

export function create({name, version='1.0.0', tools, timeoutMs=10000, maxActive=4, maxBytes=20000}) {
  if (typeof name!=='string' || !name.trim() || !tools.length ||
      !Number.isSafeInteger(maxBytes) || maxBytes<1 || maxBytes>1048576) throw new Error('invalid_server')
  const registry=new Map()
  for (const definition of tools) {
    const tool=typeof definition.invoke==='function' ? definition : capability(definition)
    const descriptor=tool.descriptor
    if (registry.has(descriptor.name)) throw new Error('duplicate_tool')
    registry.set(descriptor.name,{
      descriptor,
      async invoke(args,signal) {
        const structuredContent=await tool.invoke(args,{signal})
        const text=JSON.stringify(structuredContent)
        if (Buffer.byteLength(text)>maxBytes) throw new Error('result_limit')
        return {structuredContent,content:[{type:'text',text}]}
      }
    })
  }
  return createLocalServer(registry,{timeoutMs,maxActive,serverInfo:{name,version}})
}

export async function serve(options) {
  const server=create(options)
  await server.connect(new StdioServerTransport())
  return server
}
