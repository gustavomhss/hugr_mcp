import { createHash } from 'node:crypto'

function check(ok, reason) {
  if (!ok) throw new Error(reason)
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  return '{' + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
}

function digest(text) {
  check(text.isWellFormed(), 'Malformed UTF-8 input')
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export async function verify(client, name, descriptor) {
  const matches = []
  const seen = new Set()
  let cursor
  do {
    check(!seen.has(cursor), 'Invalid listing cursor')
    seen.add(cursor)
    const page = await client.listTools(cursor === undefined ? {} : { cursor })
    matches.push(...page.tools.filter(tool => tool.name === name))
    cursor = page.nextCursor
  } while (cursor !== undefined)
  check(matches.length === 1 && digest(canonical(matches[0])) === descriptor, 'Tool descriptor mismatch')
}

export function bind(args, { locator, org, snapshot }) {
  function resolve(variable) {
    switch (variable) {
      case 'org': return org
      case 'snapshot': return snapshot
      case 'repo': return locator.repo
      case 'path': return locator.path
      case 'names': return [locator.name]
      case 'revision':
        check(typeof locator.commit === 'string' && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(locator.commit),
          'Commit must be pinned')
        return locator.commit + ':' + locator.path
      case 'select':
        check(typeof locator.ref === 'string' && /^[a-z0-9]+$/.test(locator.ref), 'Invalid query reference')
        return "SELECT pos, chunk FROM chunks WHERE ref = '" + locator.ref + "' ORDER BY pos"
      default: throw new Error('Unsupported argument')
    }
  }
  return Object.fromEntries(Object.entries(args).map(([key, variable]) => [key, resolve(variable)]))
}

function text(reply) {
  const blocks = reply.content
  check(Array.isArray(blocks) && blocks.length === 1 && blocks[0]?.type === 'text' &&
    typeof blocks[0].text === 'string', 'Expected a single text block')
  return blocks[0].text
}

function graph(reply, name) {
  const data = reply.structuredContent === undefined ? JSON.parse(text(reply)) : reply.structuredContent
  check(Array.isArray(data?.entities) && Array.isArray(data.relations) &&
    data.entities.length === 1, 'Invalid graph response')
  const [entity] = data.entities
  check(entity.name === name && entity.entityType === 'export' &&
    Array.isArray(entity.observations) && entity.observations.length, 'Invalid export node')
  const parts = new Map()
  const count = entity.observations.length
  for (const observation of entity.observations) {
    check(typeof observation === 'string', 'Expected observation string')
    const match = /^([1-9]\d*)\/([1-9]\d*):/.exec(observation)
    check(match && match[2] === String(count), 'Invalid observation count')
    const i = Number(match[1])
    check(i <= count && !parts.has(i), 'Invalid observation index')
    parts.set(i, observation.slice(match[0].length))
  }
  return Array.from({ length: count }, (_, i) => parts.get(i + 1)).join('')
}

function chunks(raw) {
  // Python repr has a small, fixed grammar for these two SQLite columns.
  check(raw.startsWith('[') && raw.endsWith(']'), 'Expected chunk list')
  const entry = /\s*\{\s*'pos'\s*:\s*(0|[1-9]\d*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*\}\s*([,\]])/y
  entry.lastIndex = 1
  const parts = []
  for (;;) {
    const match = entry.exec(raw)
    check(match && match[1] === String(parts.length), 'Invalid chunk sequence')
    parts.push(match[2])
    if (match[3] === ']') break
  }
  check(entry.lastIndex === raw.length, 'Unexpected trailing data')
  const encoded = parts.join('')
  const bytes = Buffer.from(encoded, 'base64')
  check(bytes.toString('base64') === encoded, 'Invalid base64')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}

export function decode(reply, codec, source) {
  check(reply.isError === undefined || reply.isError === false, 'MCP read failed')
  let raw
  switch (codec) {
    case 'text': raw = text(reply); break
    case 'graph': raw = graph(reply, source.locator.name); break
    case 'chunks': raw = chunks(text(reply)); break
    default: throw new Error('Unsupported codec')
  }
  check(digest(raw) === source.sha256, 'Export digest mismatch')
  return JSON.parse(raw)
}
