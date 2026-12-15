import { createHash } from 'node:crypto'
import { open } from './bridge.mjs'

function requireValid(condition, message = 'Invalid source data') {
  if (!condition) throw new Error(message)
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function identifier(value) {
  requireValid(typeof value === 'string' && value.length !== 0, 'Invalid identifier')
  return value
}

function unique(items) {
  requireValid(items.length === 1, 'Expected exactly one match')
  return items[0]
}

function select(index, role, org, snapshot) {
  identifier(org)
  identifier(snapshot)
  const coverage = role === 'rights' ? 'all-revisions' : role === 'credits' ? 'opening-net' : null
  requireValid(coverage !== null, 'Unsupported role')
  return unique(index.filter(row => row.role === role && row.org === org &&
    row.snapshot === snapshot && row.coverage === coverage))
}

function observations(graph, name) {
  requireValid(object(graph) && Array.isArray(graph.entities) && Array.isArray(graph.relations))
  const entity = unique(graph.entities)
  requireValid(object(entity) && entity.name === name && entity.entityType === 'export')
  const parts = entity.observations
  requireValid(Array.isArray(parts) && parts.length > 0)
  const ordered = new Map()
  for (const part of parts) {
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):([\s\S]*)$/.exec(identifier(part))
    requireValid(match && Number(match[2]) === parts.length)
    const pos = Number(match[1])
    requireValid(pos <= parts.length && !ordered.has(pos))
    ordered.set(pos, match[3])
  }
  return parts.map((_, i) => ordered.get(i + 1)).join('')
}

function chunks(text) {
  requireValid(typeof text === 'string' && text.startsWith('[') && text.endsWith(']'))
  // The result schema and base64 alphabet avoid any need to interpret Python escapes.
  const row = /\{\s*'pos'\s*:\s*(0|[1-9][0-9]*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*\}/y
  const separator = /\s*,\s*/y
  const pieces = []
  let cursor = 1
  while (cursor < text.length - 1) {
    if (pieces.length) {
      separator.lastIndex = cursor
      requireValid(separator.test(text))
      cursor = separator.lastIndex
    }
    row.lastIndex = cursor
    const match = row.exec(text)
    requireValid(match && Number(match[1]) === pieces.length)
    pieces.push(match[2])
    cursor = row.lastIndex
  }
  requireValid(cursor === text.length - 1 && pieces.length > 0)
  const encoded = pieces.join('')
  const bytes = Buffer.from(encoded, 'base64')
  requireValid(bytes.toString('base64') === encoded, 'Invalid base64')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}

async function fetchExport(op, server, tool, locator) {
  requireValid(object(locator), 'Invalid locator')
  switch (tool) {
    case 'read_text_file':
      return op.call(server, tool, { path: identifier(locator.path) }, 'text')
    case 'git_show': {
      const commit = identifier(locator.commit)
      requireValid(commit !== 'HEAD')
      const revision = commit + ':' + identifier(locator.path)
      return op.call(server, tool, { repo_path: identifier(locator.repo), revision }, 'text')
    }
    case 'open_nodes': {
      const name = identifier(locator.name)
      return observations(await op.call(server, tool, { names: [name] }), name)
    }
    case 'read_query': {
      const ref = identifier(locator.ref)
      requireValid(/^[a-z0-9]+$/.test(ref), 'Invalid reference')
      const query = "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos"
      return chunks(await op.call(server, tool, { query }, 'text'))
    }
    default:
      throw new Error('Unsupported tool')
  }
}

function timestamp(ms) {
  requireValid(Number.isSafeInteger(ms) && ms % 1000 === 0, 'Invalid timestamp')
  return new Date(ms).toISOString()
}

function rights(rows) {
  const versions = new Map()
  const ids = new Set()
  return rows.map(row => {
    requireValid(Array.isArray(row))
    const [contract, revision, issued, code, id, master, market, start, end] = row
    identifier(contract)
    requireValid(Number.isSafeInteger(revision) && revision >= 0)
    if (!versions.has(contract)) versions.set(contract, new Set())
    const seen = versions.get(contract)
    requireValid(!seen.has(revision), 'Duplicate revision')
    seen.add(revision)
    const published = timestamp(issued)
    if (code === 0) {
      requireValid(row.length === 4)
      return { contract, revision, published, effect: 'VOID' }
    }
    requireValid(row.length === 9 && (code === 1 || code === -1))
    identifier(id)
    identifier(master)
    identifier(market)
    requireValid(!ids.has(id), 'Duplicate id')
    ids.add(id)
    const startISO = timestamp(start)
    const endISO = timestamp(end)
    requireValid(start < end)
    return { contract, revision, published, effect: code === 1 ? 'ALLOW' : 'DENY',
      id, master, market, start: startISO, end: endISO }
  })
}

function credits(rows) {
  const seen = new Set()
  return rows.map(row => {
    requireValid(object(row) && Object.keys(row).length === 2)
    const { who, milli } = row
    identifier(who)
    requireValid(!seen.has(who), 'Duplicate team')
    seen.add(who)
    requireValid(typeof milli === 'string' && /^(?:0|[1-9][0-9]*000)$/.test(milli))
    const credits = milli === '0' ? 0 : Number(milli.slice(0, -3))
    requireValid(Number.isSafeInteger(credits))
    return { team: who, credits }
  })
}

export async function connect(servers, index) {
  const session = await open({ servers })
  return {
    async read(role, org, snapshot) {
      const { server, locator, sha256 } = select(index, role, org, snapshot)
      identifier(server)
      requireValid(typeof sha256 === 'string' && /^[0-9a-f]{64}$/.test(sha256))
      const { tool } = unique(session.catalog.filter(entry => entry.server === server))
      const op = session.operation()
      const text = await fetchExport(op, server, tool, locator)
      requireValid(typeof text === 'string' && text.isWellFormed())
      requireValid(createHash('sha256').update(text, 'utf8').digest('hex') === sha256,
        'Export digest mismatch')
      const data = JSON.parse(text)
      requireValid(object(data) && data.org === org && data.snapshot === snapshot &&
        data.role === role && data.complete === true && Array.isArray(data.records),
        'Invalid export envelope')
      return role === 'rights' ? rights(data.records) : credits(data.records)
    },
    async close() {
      await session.close()
    }
  }
}
