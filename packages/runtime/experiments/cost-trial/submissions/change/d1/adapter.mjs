import {ok} from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import tools from './tools.json' with {type: 'json'}
import {profiles} from './profiles.mjs'
import {normalize} from './normalize.mjs'
import {bind, unpack, verifyTool} from './transport.mjs'

export async function connect(servers, index) {
  const clients = new Map()
  async function close() {
    const pending = Array.from(clients.values(), async ({client}) => client.close())
    clients.clear()
    await Promise.all(pending)
  }
  try {
    for (const [alias, {command,args,allow}] of servers instanceof Map ? servers : Object.entries(servers)) {
      ok(Array.isArray(allow) && allow.length === 1, 'Invalid allowlist')
      const client = new Client({name:'observatory-reader',version:'1.0.0'})
      clients.set(alias, {client, name: allow[0]})
      await client.connect(new StdioClientTransport({command, args, stderr:'ignore'}))
    }
  } catch (error) {
    await close()
    throw error
  }
  async function read(role, org, snapshot) {
    const candidates = index.sources.filter(source => {
      const spec = profiles.get(source.profile)
      return source.org === org && source.snapshot === snapshot && spec && spec.role === role &&
        clients.get(source.server)?.name === spec.tool
    })
    ok(candidates.length === 1, 'Source unavailable or ambiguous')
    const [source] = candidates
    const spec = profiles.get(source.profile)
    const {client, name} = clients.get(source.server)
    const tool = tools[name]
    const args = bind(tool.args, source)
    await verifyTool(client, name, tool.descriptor)
    const reply = await client.callTool({name, arguments: args})
    return normalize(unpack(reply, tool.codec, source), source, spec)
  }
  return {read, close}
}
