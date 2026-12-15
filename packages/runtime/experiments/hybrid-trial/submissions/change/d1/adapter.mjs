import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import tools from './tools.json' with {type: 'json'}
import {supports, normalize} from './profiles.mjs'
import {verifyTool, argumentsFor, decode} from './transport.mjs'

async function launch({command, args}) {
  const transport = new StdioClientTransport({command, args, stderr: 'ignore'})
  const client = new Client({name: 'archive-reader', version: '1.0.0'}, {capabilities: {}})
  try {
    await client.connect(transport)
    return client
  } catch (error) {
    await transport.close().catch(() => {})
    throw error
  }
}

export async function connect(servers, index) {
  const configs = servers instanceof Map ? servers : new Map(Object.entries(servers))
  const clients = new Map()
  let closed = false

  async function read(role, org, snapshot) {
    if (closed) throw new Error('Adapter closed')
    const matches = index.sources.filter(source => {
      if (source.org !== org || source.snapshot !== snapshot) return false
      const allow = configs.get(source.server)?.allow
      return Array.isArray(allow) && allow.length === 1 && supports(source.profile, allow[0], role)
    })
    if (matches.length !== 1) throw new Error('Expected a unique supported source')
    const source = matches[0]
    const config = configs.get(source.server)
    const name = config.allow[0]
    const spec = tools[name]
    const args = argumentsFor(spec, source)
    // Connect lazily, sharing one connection even for simultaneous reads.
    if (!clients.has(source.server)) clients.set(source.server, launch(config))
    const client = await clients.get(source.server)
    await verifyTool(client, name, spec)
    const result = await client.callTool({name, arguments: args})
    return normalize(decode(result, spec, source), source)
  }

  async function close() {
    closed = true
    const sessions = [...clients.values()]
    clients.clear()
    const results = await Promise.allSettled(sessions.map(async session => {
      const client = await session.catch(() => undefined)
      if (client) await client.close()
    }))
    const failures = results.filter(result => result.status === 'rejected')
    if (failures.length) throw new AggregateError(failures.map(r => r.reason), 'Close failed')
  }

  return {read, close}
}
