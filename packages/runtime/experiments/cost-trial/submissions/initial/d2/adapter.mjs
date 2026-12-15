import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import tools from './tools.json' with { type: 'json' }
import { select, normalize } from './profiles.mjs'
import { verify, bind, decode } from './wire.mjs'

export async function connect(servers, index) {
  const connections = new Map()
  async function close() {
    const clients = Array.from(connections.values())
    connections.clear()
    await Promise.all(clients.map(({ client }) => client.close()))
  }

  try {
    for (const [alias, { command, args, allow }] of servers instanceof Map ? servers : Object.entries(servers)) {
      const client = new Client({ name: 'observatory-exchange', version: '1.0.0' }, { capabilities: {} })
      const transport = new StdioClientTransport({ command, args, stderr: 'ignore' })
      connections.set(alias, { client, allow })
      await client.connect(transport)
    }
  } catch (error) {
    await close()
    throw error
  }

  async function read(role, org, snapshot) {
    const selected = select(index.sources, role, org, snapshot)
    const { source, profile: { tool } } = selected
    const server = connections.get(source.server)
    if (!server || !Array.isArray(server.allow) || server.allow.length !== 1 ||
      server.allow[0] !== tool || !Object.hasOwn(tools, tool)) throw new Error('Tool unavailable')
    const { descriptor, args, codec } = tools[tool]
    await verify(server.client, tool, descriptor)
    const reply = await server.client.callTool({ name: tool, arguments: bind(args, source) })
    return normalize(decode(reply, codec, source), selected)
  }

  return { read, close }
}
