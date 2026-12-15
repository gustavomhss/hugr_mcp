import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import tools from './tools.json' with {type:'json'}
import {profiles, normalize} from './profiles.mjs'
import {bind, discover, decode} from './transport.mjs'

export async function connect(servers, index) {
  const clients = new Map()
  let closed = false
  async function close() {
    if (closed) return
    closed = true
    const results = await Promise.allSettled([...clients.values()].map(({client}) => client.close()))
    const errors = results.filter(r => r.status === 'rejected').map(r => r.reason)
    if (errors.length) throw new AggregateError(errors, 'Closing MCP clients failed')
  }

  try {
    const entries = servers instanceof Map ? servers : Object.entries(servers)
    for (const [alias, {command, args, allow}] of entries) {
      if (!Array.isArray(allow) || allow.length !== 1) throw new Error('Expected one allowed tool')
      const client = new Client({name:'archive-reader', version:'1.0.0'}, {capabilities:{}})
      clients.set(alias, {client, name:allow[0]})
      await client.connect(new StdioClientTransport({command, args, stderr:'ignore'}))
    }
  } catch (error) {
    await close()
    throw error
  }

  async function read(role, org, snapshot) {
    if (closed) throw new Error('Adapter closed')
    const matches = index.sources.filter(source => {
      if (source.org !== org || source.snapshot !== snapshot) return false
      const profile = profiles.get(source.profile)
      return profile && profile.role === role && clients.get(source.server)?.name === profile.tool
    })
    if (matches.length !== 1) throw new Error('Expected one equivalent scoped source')
    const source = matches[0]
    const {client, name} = clients.get(source.server)
    const spec = tools[name]
    const args = bind(spec.args, source)
    await discover(client, name, spec.descriptor)
    const reply = await client.callTool({name, arguments:args})
    return normalize(decode(reply, spec.codec, source), source)
  }

  return {read, close}
}
