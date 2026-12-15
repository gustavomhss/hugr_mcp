// Separate, unscored compatibility probes for the frozen preview.
// Run in a clean consumer even if a participant elects not to use this module.
import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {z} from 'zod'
import {create} from '@hugr/mcp'

const schema=z.strictObject({data:z.string()})
const tool={name:'probe',description:'Inspect the preview defaults',input:schema,output:schema,
  run:({data})=>{if (!data) throw Error('CATALOG'); return {data}}}
const server=create({name:'probe',tools:[tool]})
const client=new Client({name:'control',version:'1'})
const [a,b]=InMemoryTransport.createLinkedPair()
try {
  await server.connect(a)
  await client.connect(b)
  const {tools}=await client.listTools()
  assert.equal(tools[0].annotations.readOnlyHint,true)
  assert.equal(tools[0].annotations.destructiveHint,undefined)
  const call=data=>client.callTool({name:'probe',arguments:{data}})
  const large=await call('a'.repeat(16384))
  assert.equal(large.isError,true)
  assert.match(large.content[0].text,/arguments_too_large/)
  const error=await call('')
  assert.equal(error.isError,true)
  assert.match(error.content[0].text,/tool_failed/)
  assert.equal((await call('hello')).structuredContent.data,'hello')
  console.log('Observed missing destructiveHint, 16 KiB input cap and generic exception mapping')
} finally {
  await client.close()
  await server.close()
}
