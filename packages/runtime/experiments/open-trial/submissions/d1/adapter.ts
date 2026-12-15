import { createHash } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { TextDecoder } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import tools from './tools.json' with { type: 'json' }
import {
  check, contractId, decide, normalize, parseInput, record, required, roles, str, tuple,
  type Feed, type Role,
} from './contract.js'

interface Server {
  command: string
  args: readonly string[]
  allow: readonly string[]
}

interface Source {
  contract: string
  server: string
  org: string
  snapshot: string
  profile: string
  sha256: string
  locator: Record<string, unknown>
}

interface Match { source: Source; feed: Feed }

function select(sources: readonly Source[], feeds: readonly Feed[], org: string, snapshot: string) {
  const matches: Partial<Record<Role, Match>> = {}
  for (const source of sources) {
    if (source.contract !== contractId || source.org !== org || source.snapshot !== snapshot) continue
    const profile = str(source.profile)
    const profiles = feeds.filter(f => f.profile === profile)
    const feed = profiles[0]
    check(profiles.length === 1 && feed && roles.includes(feed.role), 'Unknown or ambiguous profile')
    const { role, claims } = feed
    const expected = Object.entries(required[role])
    if (Object.keys(claims).length !== expected.length ||
        !expected.every(([key, value]) => Object.hasOwn(claims, key) && claims[key] === value)) continue
    check(!matches[role], 'Multiple matching sources')
    matches[role] = { source, feed }
  }
  const { trailers, sailings } = matches
  check(trailers && sailings, 'Missing source')
  return { trailers, sailings }
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

// Emit sorted keys directly so integer-like property names also use UTF-16 ordering.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    const obj = record(value)
    return '{' + Object.keys(obj).sort().map(k => JSON.stringify(k) + ':' + canonical(obj[k])).join(',') + '}'
  }
  return JSON.stringify(value)
}

async function verify(client: Client, tool: Feed['tool']) {
  const cursors = new Set<string>()
  let cursor: string | undefined
  let found = false
  do {
    const page = await client.listTools(cursor === undefined ? {} : { cursor })
    for (const item of page.tools) {
      if (item.name !== tool) continue
      check(!found && sha256(canonical(item)) === tools[tool].descriptor, 'Tool descriptor mismatch')
      found = true
    }
    cursor = page.nextCursor
    if (cursor !== undefined) {
      check(!cursors.has(cursor), 'Repeated tool cursor')
      cursors.add(cursor)
    }
  } while (cursor !== undefined)
  check(found, 'Missing tool')
}

function argumentsFor(variable: string, loc: Record<string, unknown>, org: string, snapshot: string) {
  switch (variable) {
    case 'path': case 'repo': return str(loc[variable])
    case 'org': return org
    case 'snapshot': return snapshot
    case 'revision': return str(loc.commit, /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/) + ':' + str(loc.path)
    case 'names': return [str(loc.name)]
    case 'select': return "SELECT pos, chunk FROM chunks WHERE ref = '" + str(loc.ref, /^[a-z0-9]+$/) + "' ORDER BY pos"
    default: throw new Error('Unsupported variable')
  }
}

function oneText(reply: Record<string, unknown>): string {
  const block = record(tuple(reply.content, 1)[0])
  check(block.type === 'text', 'Expected a text block')
  return str(block.text)
}

function graph(reply: Record<string, unknown>, name: unknown): string {
  const content = record(reply.structuredContent === undefined ? JSON.parse(oneText(reply)) : reply.structuredContent)
  check(Array.isArray(content.relations), 'Expected relations')
  const entity = record(tuple(content.entities, 1)[0])
  check(entity.name === name && entity.entityType === 'export', 'Wrong export')
  const observations: unknown = entity.observations
  check(Array.isArray(observations) && observations.length > 0, 'Missing observations')
  const parts = new Map<number, string>()
  for (const observation of observations) {
    const text = str(observation)
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(text)
    check(match && match[2] === String(observations.length), 'Wrong observation count')
    const pos = Number(match[1])
    check(pos <= observations.length && !parts.has(pos), 'Invalid observation position')
    parts.set(pos, text.slice(match[0].length))
  }
  return Array.from({ length: observations.length }, (_, i) => parts.get(i + 1)).join('')
}

function chunks(text: string): string {
  // The Python repr of base64 payloads needs neither escapes nor nested literals.
  check(text.startsWith('[') && text.endsWith(']'), 'Expected chunk list')
  const item = /\s*\{\s*'pos'\s*:\s*(0|[1-9][0-9]*)\s*,\s*'chunk'\s*:\s*'([a-zA-Z0-9+/=]*)'\s*\}\s*/y
  const parts: string[] = []
  let offset = 1
  for (;;) {
    item.lastIndex = offset
    const match = item.exec(text)
    check(match && match[1] === String(parts.length), 'Invalid chunk')
    parts.push(match[2]!)
    offset = item.lastIndex
    if (offset === text.length - 1) break
    check(text[offset++] === ',', 'Invalid chunk separator')
  }
  const encoded = parts.join('')
  const bytes = Buffer.from(encoded, 'base64')
  check(bytes.toString('base64') === encoded, 'Noncanonical base64')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}

export async function connect(
  servers: Readonly<Record<string, Server>>,
  index: { sources: readonly Source[] },
  feeds: readonly Feed[],
) {
  const clients = new Map<string, Promise<Client>>()
  let closed = false

  async function start(server: Server) {
    const client = new Client({ name: 'quay-boarding', version: '1.0.0' })
    const transport = new StdioClientTransport({
      command: server.command, args: [...server.args], stderr: 'ignore',
    })
    try {
      await client.connect(transport)
      return client
    } catch (error) {
      await transport.close()
      throw error
    }
  }

  async function prepare({ source, feed }: Match, org: string, snapshot: string) {
    const alias = str(source.server)
    const server = servers[alias]
    const tool = feed.tool
    check(Object.hasOwn(servers, alias) && server && Array.isArray(server.allow) && server.allow.length === 1 &&
      server.allow[0] === tool && Object.hasOwn(tools, tool), 'Tool not permitted')
    const expected = str(source.sha256, /^[a-f0-9]{64}$/)
    const loc = record(source.locator)
    const { args, codec } = tools[tool]
    const params = Object.fromEntries(Object.entries<string>(args).map(([key, variable]) =>
      [key, argumentsFor(variable, loc, org, snapshot)]))
    check(!closed, 'Closed')
    let pending = clients.get(alias)
    if (!pending) {
      pending = start(server)
      clients.set(alias, pending)
    }
    const client = await pending
    await verify(client, tool)
    return async (): Promise<unknown[]> => {
      const reply = record(await client.callTool({ name: tool, arguments: params }))
      check(reply.isError === undefined || reply.isError === false, 'Tool error')
      const text = codec === 'graph' ? graph(reply, loc.name)
        : codec === 'chunks' ? chunks(oneText(reply)) : oneText(reply)
      check(Buffer.from(text, 'utf8').toString('utf8') === text && sha256(text) === expected, 'Source digest mismatch')
      const body = record(JSON.parse(text), ['org', 'snapshot', 'profile', 'complete', 'rows'])
      check(body.org === org && body.snapshot === snapshot && body.profile === feed.profile &&
        body.complete === true && Array.isArray(body.rows), 'Invalid source envelope')
      return body.rows
    }
  }

  async function run(id: string, org: string, snapshot: string, input: unknown) {
    check(!closed && id === contractId, 'Closed or unsupported contract')
    str(org)
    str(snapshot)
    const request = parseInput(input)
    const selected = select(index.sources, feeds, org, snapshot)
    const readTrailers = await prepare(selected.trailers, org, snapshot)
    const readSailings = await prepare(selected.sailings, org, snapshot)
    const trailers = normalize('trailers', await readTrailers(), selected.trailers.feed)
    const sailings = normalize('sailings', await readSailings(), selected.sailings.feed)
    const sources = { trailers, sailings }
    return { sources, answer: decide(request, sources) }
  }

  async function close() {
    closed = true
    const pending = [...clients.values()]
    clients.clear()
    const results = await Promise.allSettled(pending.map(async p => {
      const client = await p.catch(() => undefined)
      await client?.close()
    }))
    for (const result of results) if (result.status === 'rejected') throw result.reason
  }
  return { run, close }
}
