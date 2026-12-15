import { createHash } from 'node:crypto'
import { TextDecoder } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import tools from './tools.json' with { type: 'json' }
import {
  contract, requirements, parseInput, pools, splits, decide, object, check, type Feed, type Role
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
interface Binding { source: Source; feed: Feed }

function record(value: unknown): Record<string, unknown> {
  check(value !== null && typeof value === 'object' && !Array.isArray(value), 'Expected object')
  return value as Record<string, unknown>
}
function string(value: unknown): string {
  check(typeof value === 'string' && value.length > 0, 'Expected nonempty string')
  return value
}
function digest(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  const obj = record(value)
  const fields = Object.keys(obj).sort().map(k => JSON.stringify(k) + ':' + canonical(obj[k]))
  return '{' + fields.join(',') + '}'
}

function select(sources: readonly Source[], feeds: readonly Feed[], org: string, snapshot: string) {
  const selected = new Map<Role, Binding>()
  for (const source of sources) {
    if (source.contract !== contract || source.org !== org || source.snapshot !== snapshot) continue
    const profiles = feeds.filter(f => f.profile === source.profile)
    const feed = profiles[0]
    check(feed && profiles.length === 1, 'Unknown or ambiguous profile')
    check(Object.hasOwn(requirements, feed.role), 'Unknown role')
    if (canonical(feed.claims) !== canonical(requirements[feed.role])) continue
    check(!selected.has(feed.role), 'Ambiguous source for ' + feed.role)
    selected.set(feed.role, {source, feed})
  }
  const pool = selected.get('pools')
  const split = selected.get('splits')
  check(pool && split, 'Missing required source')
  return [pool, split] as const
}

function argumentsFor({source, feed}: Binding): Record<string, unknown> {
  const locator = record(source.locator)
  function variable(name: string): unknown {
    switch (name) {
      case 'path':
      case 'repo': return string(locator[name])
      case 'org': return source.org
      case 'snapshot': return source.snapshot
      case 'names': return [string(locator.name)]
      case 'revision': {
        const commit = string(locator.commit)
        check(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commit), 'Invalid commit')
        return commit + ':' + string(locator.path)
      }
      case 'select': {
        const ref = string(locator.ref)
        check(/^[a-z0-9]+$/.test(ref), 'Invalid reference')
        return "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos"
      }
      default: throw new Error('Unrecognized argument')
    }
  }
  return Object.fromEntries(Object.entries(tools[feed.tool].args).map(([k, v]) => [k, variable(v)]))
}

async function verifyTool(client: Client, name: Feed['tool']): Promise<void> {
  let cursor: string | undefined
  let found = false
  const seen = new Set<string>()
  do {
    const page: Awaited<ReturnType<Client["listTools"]>> = await client.listTools(cursor === undefined ? {} : { cursor })
    for (const tool of page.tools) {
      if (tool.name !== name) continue
      check(!found && digest(canonical(tool)) === tools[name].descriptor, 'Unpinned or duplicate tool')
      found = true
    }
    cursor = page.nextCursor
    if (cursor !== undefined) {
      check(!seen.has(cursor), 'Repeated tools cursor')
      seen.add(cursor)
    }
  } while (cursor !== undefined)
  check(found, 'Tool unavailable')
}

function textBlock(content: unknown): string {
  check(Array.isArray(content) && content.length === 1, 'Expected one content block')
  const block = record(content[0])
  check(block.type === 'text' && typeof block.text === 'string', 'Expected text')
  return block.text
}

function graph(value: unknown, name: unknown): string {
  const {entities, relations} = object(value, ['entities', 'relations'])
  check(Array.isArray(entities) && entities.length === 1 && Array.isArray(relations), 'Invalid graph')
  const entity = record(entities[0])
  check(entity.name === name && entity.entityType === 'export', 'Wrong export entity')
  const observations = entity.observations
  check(Array.isArray(observations) && observations.length > 0, 'Missing observations')
  const parts = new Array<string>(observations.length)
  for (const observation of observations) {
    const fragment = string(observation)
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(fragment)
    check(match && match[2] === String(observations.length), 'Invalid observation count')
    const i = Number(match[1]) - 1
    check(i < parts.length && !Object.hasOwn(parts, i), 'Duplicate or invalid observation')
    parts[i] = fragment.slice(match[0].length)
  }
  return parts.join('')
}

function chunks(text: string): string {
  // Parse only the literal list of dicts emitted for these two SQL columns.
  const row = /\s*\{\s*'pos'\s*:\s*(0|[1-9][0-9]*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*\}\s*/y
  const list = text.trim()
  check(list.startsWith('[') && list.endsWith(']'), 'Invalid chunk list')
  const parts: string[] = []
  let offset = 1
  for (;;) {
    row.lastIndex = offset
    const match = row.exec(list)
    check(match && match[1] === String(parts.length), 'Expected contiguous chunks')
    parts.push(match[2]!)
    offset = row.lastIndex
    if (offset === list.length - 1) break
    check(list[offset++] === ',', 'Invalid chunk separator')
  }
  const encoded = parts.join('')
  const bytes = Buffer.from(encoded, 'base64')
  check(bytes.toString('base64') === encoded, 'Invalid base64')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}

function decode(reply: unknown, {source, feed}: Binding): unknown[] {
  const result = record(reply)
  check(result.isError === undefined || result.isError === false, 'MCP tool failed')
  const codec = tools[feed.tool].codec
  let text: string
  if (codec === 'graph') {
    const data = result.structuredContent === undefined
      ? JSON.parse(textBlock(result.content)) : result.structuredContent
    text = graph(data, source.locator.name)
  } else if (codec === 'chunks') {
    text = chunks(textBlock(result.content))
  } else {
    check(codec === 'text', 'Unsupported codec')
    text = textBlock(result.content)
  }
  check(digest(text) === source.sha256, 'Export digest mismatch')
  const env = object(JSON.parse(text), ['org', 'snapshot', 'profile', 'complete', 'rows'])
  check(env.org === source.org && env.snapshot === source.snapshot && env.profile === source.profile &&
    env.complete === true && Array.isArray(env.rows), 'Invalid export envelope')
  return env.rows
}

export async function connect(
  servers: Record<string, Server>, index: {sources: readonly Source[]}, feeds: readonly Feed[]
) {
  const clients = new Map<string, Promise<Client>>()
  let closed = false
  async function launch(server: Server): Promise<Client> {
    const client = new Client({name: 'ink-settle', version: '1.0.0'})
    const transport = new StdioClientTransport({
      command: server.command, args: [...server.args], stderr: 'ignore'
    })
    try {
      await client.connect(transport)
      return client
    } catch (err) {
      await transport.close()
      throw err
    }
  }
  async function prepare(binding: Binding) {
    const {source, feed} = binding
    check(/^[0-9a-f]{64}$/.test(string(source.sha256)), 'Invalid SHA-256')
    const alias = string(source.server)
    const server = servers[alias]
    check(Object.hasOwn(servers, alias) && server && Object.hasOwn(tools, feed.tool) &&
      Array.isArray(server.allow) && server.allow.length === 1 && server.allow[0] === feed.tool,
      'Tool not authorized')
    const args = argumentsFor(binding)
    if (!clients.has(alias)) clients.set(alias, launch(server))
    const client = await clients.get(alias)!
    await verifyTool(client, feed.tool)
    return async () => decode(await client.callTool({name: feed.tool, arguments: args}), binding)
  }
  async function run(contractId: string, org: string, snapshot: string, input: unknown) {
    check(!closed && contractId === contract, 'Closed adapter or wrong contract')
    const request = parseInput(input)
    const [pool, split] = select(index.sources, feeds, string(org), string(snapshot))
    const readPools = await prepare(pool)
    const readSplits = await prepare(split)
    const sources = {
      pools: pools(await readPools(), pool.feed),
      splits: splits(await readSplits(), split.feed)
    }
    return {sources, answer: decide(request, sources)}
  }
  async function close(): Promise<void> {
    closed = true
    const pending = [...clients.values()]
    clients.clear()
    const results = await Promise.allSettled(pending.map(c => c.then(client => client.close(), () => {})))
    for (const result of results) if (result.status === 'rejected') throw result.reason
  }
  return {run, close}
}
