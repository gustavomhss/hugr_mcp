import {createHash} from 'node:crypto'
import {TextDecoder} from 'node:util'

function check(value, message) {
  if (!value) throw new Error(message)
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  return '{' + Object.keys(value).sort()
    .map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
}

function hash(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export async function verifyTool(client, name, spec) {
  const matches = []
  const seen = new Set()
  let cursor
  do {
    check(!seen.has(cursor), 'Repeated list cursor')
    seen.add(cursor)
    const page = await client.listTools(cursor === undefined ? {} : {cursor})
    matches.push(...page.tools.filter(t => t.name === name))
    cursor = page.nextCursor
  } while (cursor !== undefined)
  check(matches.length === 1 && hash(canonical(matches[0])) === spec.descriptor, 'Tool descriptor mismatch')
}

function binding(variable, {locator, org, snapshot}) {
  switch (variable) {
    case 'org': return org
    case 'snapshot': return snapshot
    case 'path': return locator.path
    case 'repo': return locator.repo
    case 'revision':
      check(typeof locator.commit === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(locator.commit), 'Invalid commit')
      return locator.commit + ':' + locator.path
    case 'names': return [locator.name]
    case 'select':
      check(typeof locator.ref === 'string' && /^[a-z0-9]+$/.test(locator.ref), 'Invalid reference')
      return "SELECT pos, chunk FROM chunks WHERE ref = '" + locator.ref + "' ORDER BY pos"
    default: throw new Error('Unknown binding')
  }
}

export function argumentsFor(spec, source) {
  return Object.fromEntries(Object.entries(spec.args).map(([key, variable]) => [key, binding(variable, source)]))
}

function textBlock(result) {
  const blocks = result.content
  check(Array.isArray(blocks) && blocks.length === 1 && blocks[0].type === 'text'
    && typeof blocks[0].text === 'string', 'Expected one text block')
  return blocks[0].text
}

function graph(result, name) {
  const data = result.structuredContent === undefined ? JSON.parse(textBlock(result)) : result.structuredContent
  check(Array.isArray(data.entities) && Array.isArray(data.relations), 'Invalid graph')
  const matches = data.entities.filter(e => e.name === name)
  check(matches.length === 1 && matches[0].entityType === 'export', 'Invalid export entity')
  const obs = matches[0].observations
  check(Array.isArray(obs) && obs.length > 0, 'Missing observations')
  const parts = new Array(obs.length)
  for (const value of obs) {
    check(typeof value === 'string', 'Invalid observation')
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(value)
    check(match && match[2] === String(obs.length), 'Invalid sequence')
    const i = Number(match[1]) - 1
    check(i < obs.length && parts[i] === undefined, 'Invalid position')
    parts[i] = value.slice(match[0].length)
  }
  return parts.join('')
}

function chunks(text) {
  // Parse just the repr alphabet produced by the ordered two-column query.
  const row = /\s*\{\s*'pos'\s*:\s*(0|[1-9][0-9]*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*\}\s*/y
  check(text.startsWith('[') && text.endsWith(']'), 'Invalid chunk list')
  const parts = []
  let pos = 1
  while (true) {
    row.lastIndex = pos
    const match = row.exec(text)
    check(match && match[1] === String(parts.length), 'Invalid chunk sequence')
    parts.push(match[2])
    pos = row.lastIndex
    if (pos === text.length - 1) break
    check(text[pos++] === ',', 'Invalid chunk separator')
  }
  const encoded = parts.join('')
  const bytes = Buffer.from(encoded, 'base64')
  check(bytes.toString('base64') === encoded, 'Invalid base64')
  return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes)
}

export function decode(result, spec, source) {
  check(result.isError === undefined || result.isError === false, 'MCP read failed')
  let text
  switch (spec.codec) {
    case 'text': text = textBlock(result); break
    case 'graph': text = graph(result, source.locator.name); break
    case 'chunks': text = chunks(textBlock(result)); break
    default: throw new Error('Unknown codec')
  }
  check(text.isWellFormed() && hash(text) === source.sha256, 'Export digest mismatch')
  return JSON.parse(text)
}
