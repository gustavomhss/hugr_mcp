import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

function check(ok, message) {
  if (!ok) throw new Error(message)
}

function identifier(value) {
  check(typeof value === 'string' && value.length > 0, 'Invalid identifier')
  return value
}

function unique(seen, value) {
  check(!seen.has(value), 'Duplicate record')
  seen.add(value)
}

function timestamp(ms) {
  check(Number.isSafeInteger(ms) && ms % 1000 === 0, 'Invalid timestamp')
  return new Date(ms).toISOString()
}

function rights(records) {
  const revisions = new Set()
  const ids = new Set()
  return records.map(row => {
    check(Array.isArray(row), 'Invalid rights record')
    const [contract, revision, issued, code, id, master, market, start, end] = row
    identifier(contract)
    check(Number.isSafeInteger(revision) && revision >= 0, 'Invalid revision')
    unique(revisions, JSON.stringify([contract, revision]))
    const published = timestamp(issued)
    if (code === 0) {
      check(row.length === 4, 'Invalid void')
      return { contract, revision, published, effect: 'VOID' }
    }
    check(row.length === 9 && (code === 1 || code === -1), 'Invalid effect')
    unique(ids, identifier(id))
    identifier(master)
    identifier(market)
    check(start < end, 'Invalid interval')
    return {
      contract, revision, published, effect: code === 1 ? 'ALLOW' : 'DENY',
      id, master, market, start: timestamp(start), end: timestamp(end)
    }
  })
}

function credits(records) {
  const teams = new Set()
  return records.map(row => {
    check(row && typeof row === 'object' && !Array.isArray(row) &&
      Object.keys(row).length === 2, 'Invalid credit record')
    const { who, milli } = row
    unique(teams, identifier(who))
    check(typeof milli === 'string' && /^(?:0|[1-9][0-9]*000)$/.test(milli),
      'Expected whole credits')
    // Remove the fixed decimal places before converting to Number.
    const credits = milli === '0' ? 0 : Number(milli.slice(0, -3))
    check(Number.isSafeInteger(credits), 'Credit overflow')
    return { team: who, credits }
  })
}

function fromNodes(text, structured, name) {
  const graph = JSON.parse(text)
  check(isDeepStrictEqual(graph, structured) && Array.isArray(graph?.entities) &&
    Array.isArray(graph.relations), 'Invalid graph response')
  const matches = graph.entities.filter(entity => entity?.name === name)
  check(matches.length === 1 && matches[0].entityType === 'export', 'Invalid entity')
  const observations = matches[0].observations
  check(Array.isArray(observations) && observations.length > 0, 'Missing observations')
  const parts = new Array(observations.length)
  for (const observation of observations) {
    check(typeof observation === 'string', 'Invalid observation')
    const header = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(observation)
    check(header && Number(header[2]) === parts.length, 'Incomplete observations')
    const position = Number(header[1]) - 1
    check(position < parts.length && parts[position] === undefined, 'Invalid position')
    parts[position] = observation.slice(header[0].length)
  }
  return parts.join('')
}

function fromQuery(text) {
  // Only accept the Python repr subset produced by these two columns.
  const row = /\{\s*'pos'\s*:\s*(0|[1-9][0-9]*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*\}/y
  const separator = /\s*,\s*/y
  const list = text.trim()
  check(list.startsWith('[') && list.endsWith(']'), 'Invalid query result')
  const body = list.slice(1, -1).trim()
  const chunks = []
  let offset = 0
  while (offset < body.length) {
    if (chunks.length) {
      separator.lastIndex = offset
      check(separator.test(body), 'Expected row separator')
      offset = separator.lastIndex
    }
    row.lastIndex = offset
    const match = row.exec(body)
    check(match && Number(match[1]) === chunks.length, 'Invalid chunk sequence')
    chunks.push(match[2])
    offset = row.lastIndex
  }
  const encoded = chunks.join('')
  const bytes = Buffer.from(encoded, 'base64')
  check(bytes.length > 0 && bytes.toString('base64') === encoded, 'Invalid base64')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}

function toolArguments(tool, locator) {
  switch (tool) {
    case 'read_text_file':
      return { path: identifier(locator.path) }
    case 'git_show':
      check(locator.commit !== 'HEAD', 'Unpinned revision')
      return {
        repo_path: identifier(locator.repo),
        revision: identifier(locator.commit) + ':' + identifier(locator.path)
      }
    case 'open_nodes':
      return { names: [identifier(locator.name)] }
    case 'read_query':
      check(/^[a-z0-9]+$/.test(identifier(locator.ref)), 'Invalid reference')
      return { query: "SELECT pos, chunk FROM chunks WHERE ref = '" + locator.ref + "' ORDER BY pos" }
    default:
      throw new Error('Unsupported tool')
  }
}

function decode(result, tool, locator) {
  check(result && (result.isError === undefined || result.isError === false) &&
    Array.isArray(result.content) && result.content.length === 1, 'Tool call failed')
  const [block] = result.content
  check(block?.type === 'text' && typeof block.text === 'string', 'Invalid text response')
  const { text } = block
  switch (tool) {
    case 'read_text_file':
      check(result.structuredContent?.content === text, 'Inconsistent file response')
      return text
    case 'git_show':
      return text
    case 'open_nodes':
      return fromNodes(text, result.structuredContent, locator.name)
    case 'read_query':
      return fromQuery(text)
  }
}

async function openClient({ command, args }, tool) {
  const transport = new StdioClientTransport({ command, args, stderr: 'ignore' })
  const client = new Client({ name: 'export-reader', version: '1.0.0' })
  try {
    await client.connect(transport)
    const { tools } = await client.listTools()
    check(tools.filter(t => t.name === tool).length === 1, 'Tool unavailable')
    return client
  } catch (error) {
    await transport.close()
    throw error
  }
}

export async function connect(servers, index) {
  const clients = new Map()
  const pending = new Set()
  let closing

  async function load(role, org, snapshot) {
    identifier(org)
    identifier(snapshot)
    check(role === 'rights' || role === 'credits', 'Unknown role')
    const coverage = role === 'rights' ? 'all-revisions' : 'opening-net'
    const sources = index.filter(entry => entry.role === role && entry.org === org &&
      entry.snapshot === snapshot && entry.coverage === coverage)
    check(sources.length === 1, 'Expected one authoritative source')
    const { server, locator, sha256 } = sources[0]
    check(typeof sha256 === 'string' && /^[0-9a-f]{64}$/.test(sha256), 'Invalid digest')
    check(Object.hasOwn(servers, identifier(server)), 'Unknown server')
    const config = servers[server]
    check(Array.isArray(config.allow) && config.allow.length === 1, 'Invalid allow list')
    const [tool] = config.allow
    const args = toolArguments(tool, locator)
    if (!clients.has(server)) {
      clients.set(server, openClient(config, tool).catch(error => {
        clients.delete(server)
        throw error
      }))
    }
    const client = await clients.get(server)
    const reply = await client.callTool({ name: tool, arguments: args })
    const raw = decode(reply, tool, locator)
    check(raw.isWellFormed() && createHash('sha256').update(raw, 'utf8').digest('hex') === sha256,
      'Export checksum mismatch')
    const data = JSON.parse(raw)
    check(data?.role === role && data.org === org && data.snapshot === snapshot &&
      data.complete === true && Array.isArray(data.records), 'Invalid export')
    return role === 'rights' ? rights(data.records) : credits(data.records)
  }

  async function read(role, org, snapshot) {
    check(!closing, 'Reader closed')
    const request = load(role, org, snapshot)
    pending.add(request)
    try {
      return await request
    } finally {
      pending.delete(request)
    }
  }

  async function close() {
    closing ??= (async () => {
      await Promise.allSettled(pending)
      const results = await Promise.allSettled([...clients.values()].map(async c => (await c).close()))
      clients.clear()
      const errors = results.filter(r => r.status === 'rejected').map(r => r.reason)
      if (errors.length) throw new AggregateError(errors, 'Failed to close clients')
    })()
    return closing
  }

  return { read, close }
}
