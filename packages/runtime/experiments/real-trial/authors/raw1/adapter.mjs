import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

function requireValid(condition, message) {
  if (!condition) throw new Error(message)
}

function identifier(value) {
  requireValid(typeof value === 'string' && value.length > 0, 'Invalid identifier')
  return value
}

function unique(set, value) {
  requireValid(!set.has(value), 'Duplicate record')
  set.add(value)
  return value
}

function timestamp(ms) {
  requireValid(Number.isSafeInteger(ms) && ms % 1000 === 0, 'Invalid timestamp')
  return new Date(ms).toISOString()
}

function rights(records) {
  const revisions = new Set()
  const ids = new Set()
  return records.map(row => {
    requireValid(Array.isArray(row), 'Invalid rights record')
    const [contract, revision, issued, code, uid, audio, region, from, until] = row
    identifier(contract)
    requireValid(Number.isSafeInteger(revision) && revision >= 0, 'Invalid revision')
    unique(revisions, JSON.stringify([contract, revision]))
    const published = timestamp(issued)
    if (code === 0 && row.length === 4) return {contract, revision, published, effect: 'VOID'}
    requireValid((code === 1 || code === -1) && row.length === 9, 'Invalid rights effect or shape')
    const start = timestamp(from)
    const end = timestamp(until)
    requireValid(from < until, 'Invalid interval')
    return {
      contract, revision, published, effect: code === 1 ? 'ALLOW' : 'DENY',
      id: unique(ids, identifier(uid)), master: identifier(audio),
      market: identifier(region), start, end
    }
  })
}

function credits(records) {
  const teams = new Set()
  return records.map(row => {
    requireValid(row && typeof row === 'object' && !Array.isArray(row) &&
      Object.keys(row).length === 2, 'Invalid credits record')
    const {who, milli} = row
    const team = unique(teams, identifier(who))
    // Whole credits have exactly three removable trailing zeros, except zero itself.
    requireValid(typeof milli === 'string' && /^(?:0|[1-9][0-9]{0,15}000)$/.test(milli),
      'Invalid or fractional credits')
    const amount = milli === '0' ? 0 : Number(milli.slice(0, -3))
    requireValid(Number.isSafeInteger(amount), 'Credits overflow')
    return {team, credits: amount}
  })
}

function requestArgs(tool, locator) {
  switch (tool) {
    case 'read_text_file':
      return {path: identifier(locator.path)}
    case 'git_show': {
      const commit = identifier(locator.commit)
      requireValid(!/^HEAD(?:$|[~^@])/.test(commit) && !commit.includes(':'), 'Invalid revision locator')
      return {repo_path: identifier(locator.repo), revision: commit + ':' + identifier(locator.path)}
    }
    case 'open_nodes':
      return {names: [identifier(locator.name)]}
    case 'read_query': {
      const ref = identifier(locator.ref)
      requireValid(/^[a-z0-9]+$/.test(ref), 'Invalid query reference')
      return {query: "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos"}
    }
    default:
      throw new Error('Unsupported tool')
  }
}

function observations(text, structured, name) {
  const graph = JSON.parse(text)
  requireValid(graph && Array.isArray(graph.entities) && Array.isArray(graph.relations) &&
    isDeepStrictEqual(graph, structured), 'Invalid graph response')
  const matches = graph.entities.filter(entity => entity.name === name)
  requireValid(matches.length === 1 && matches[0].entityType === 'export', 'Ambiguous or missing export')
  const parts = matches[0].observations
  requireValid(Array.isArray(parts) && parts.length > 0, 'Missing observations')
  const fragments = new Map()
  for (const part of parts) {
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(identifier(part))
    requireValid(match && Number(match[2]) === parts.length, 'Invalid observation count')
    const i = Number(match[1])
    requireValid(i <= parts.length && !fragments.has(i), 'Invalid observation position')
    fragments.set(i, part.slice(match[0].length))
  }
  return Array.from({length: parts.length}, (_, i) => fragments.get(i + 1)).join('')
}

function queryText(text) {
  // Parse only the expected Python repr grammar, consuming every character.
  requireValid(text.startsWith('[') && text.endsWith(']'), 'Invalid query response')
  const row = /\{'pos': (0|[1-9][0-9]*), 'chunk': '([A-Za-z0-9+/=]*)'\}/y
  const chunks = []
  let offset = 1
  while (offset < text.length - 1) {
    if (chunks.length) {
      requireValid(text.startsWith(', ', offset), 'Invalid row separator')
      offset += 2
    }
    row.lastIndex = offset
    const match = row.exec(text)
    requireValid(match && Number(match[1]) === chunks.length, 'Invalid chunk or position')
    chunks.push(match[2])
    offset = row.lastIndex
  }
  const encoded = chunks.join('')
  const bytes = Buffer.from(encoded, 'base64')
  requireValid(encoded && bytes.toString('base64') === encoded, 'Invalid base64')
  return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes)
}

function extract(tool, locator, result) {
  requireValid(result && !result.isError && Array.isArray(result.content) &&
    result.content.length === 1 && result.content[0].type === 'text', 'Failed or invalid tool response')
  const text = identifier(result.content[0].text)
  switch (tool) {
    case 'read_text_file':
      requireValid(result.structuredContent?.content === text, 'Inconsistent file response')
      return text
    case 'git_show':
      return text
    case 'open_nodes':
      return observations(text, result.structuredContent, locator.name)
    case 'read_query':
      return queryText(text)
    default:
      throw new Error('Unsupported tool')
  }
}

async function launch(config, tool) {
  const client = new Client({name: 'export-reader', version: '1.0.0'})
  const transport = new StdioClientTransport({
    command: config.command, args: config.args, stderr: 'ignore'
  })
  try {
    await client.connect(transport)
    const {tools} = await client.listTools()
    requireValid(tools.filter(t => t.name === tool).length === 1, 'Allowed tool unavailable')
    return client
  } catch (error) {
    await client.close()
    throw error
  }
}

export async function connect(servers, index) {
  const clients = new Map()
  let closed = false

  async function read(role, org, snapshot) {
    requireValid(!closed, 'Adapter closed')
    requireValid(role === 'rights' || role === 'credits', 'Invalid role')
    identifier(org)
    identifier(snapshot)
    const coverage = role === 'rights' ? 'all-revisions' : 'opening-net'
    const matches = index.filter(a => a.role === role && a.org === org &&
      a.snapshot === snapshot && a.coverage === coverage)
    requireValid(matches.length === 1, 'Missing or ambiguous attestation')
    const {server, locator, sha256} = matches[0]
    requireValid(Object.hasOwn(servers, identifier(server)), 'Unknown server')
    requireValid(typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256), 'Invalid digest')
    const config = servers[server]
    requireValid(Array.isArray(config.allow) && config.allow.length === 1, 'Invalid allow list')
    const tool = config.allow[0]
    const args = requestArgs(tool, locator)

    // Share only connections, including simultaneous first opens. Always fetch the export.
    if (!clients.has(server)) {
      const pending = launch(config, tool)
      clients.set(server, pending)
      pending.catch(() => clients.delete(server))
    }
    const client = await clients.get(server)
    const response = await client.callTool({name: tool, arguments: args})
    const raw = extract(tool, locator, response)
    requireValid(raw.isWellFormed() && createHash('sha256').update(raw, 'utf8').digest('hex') === sha256,
      'Export digest mismatch')
    const data = JSON.parse(raw)
    requireValid(data && data.role === role && data.org === org && data.snapshot === snapshot &&
      data.complete === true && Array.isArray(data.records), 'Invalid or incomplete export')
    return role === 'rights' ? rights(data.records) : credits(data.records)
  }

  async function close() {
    closed = true
    const results = await Promise.allSettled([...clients.values()].map(async pending => (await pending).close()))
    clients.clear()
    const failure = results.find(result => result.status === 'rejected')
    if (failure) throw failure.reason
  }

  return {read, close}
}
