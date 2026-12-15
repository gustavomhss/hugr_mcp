import {createHash} from 'node:crypto'

function check(ok, message) {
  if (!ok) throw new Error(message)
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  return '{' + Object.keys(value).sort().map(k =>
    JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
}

function digest(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export async function discover(client, name, expected) {
  const seen = new Set()
  let cursor
  let found = false
  do {
    check(!seen.has(cursor), 'Repeated tools cursor')
    seen.add(cursor)
    const page = await client.listTools(cursor === undefined ? {} : {cursor})
    for (const tool of page.tools) {
      if (tool.name !== name) continue
      check(!found && digest(canonical(tool)) === expected, 'Changed or ambiguous MCP tool')
      found = true
    }
    cursor = page.nextCursor
  } while (cursor !== undefined)
  check(found, 'Missing MCP tool')
}

export function bind(bindings, {org, snapshot, locator}) {
  function resolve(variable) {
    switch (variable) {
      case 'path': return locator.path
      case 'repo': return locator.repo
      case 'org': return org
      case 'snapshot': return snapshot
      case 'revision':
        check(typeof locator.commit === 'string' &&
          /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(locator.commit), 'Invalid commit')
        return locator.commit + ':' + locator.path
      case 'names': return [locator.name]
      case 'select':
        check(typeof locator.ref === 'string' && /^[a-z0-9]+$/.test(locator.ref), 'Invalid ref')
        return "SELECT pos, chunk FROM chunks WHERE ref = '" + locator.ref + "' ORDER BY pos"
      default: throw new Error('Unsupported binding')
    }
  }
  return Object.fromEntries(Object.entries(bindings).map(([k,v]) => [k, resolve(v)]))
}

function singleText({content}) {
  check(Array.isArray(content) && content.length === 1 &&
    content[0]?.type === 'text' && typeof content[0].text === 'string', 'Expected one text block')
  return content[0].text
}

function graph(reply, name) {
  const data = reply.structuredContent === undefined
    ? JSON.parse(singleText(reply)) : reply.structuredContent
  check(Array.isArray(data?.entities) && Array.isArray(data.relations), 'Invalid graph')
  const matches = data.entities.filter(e => e?.name === name && e.entityType === 'export')
  check(matches.length === 1, 'Missing or ambiguous entity')
  const obs = matches[0].observations
  check(Array.isArray(obs) && obs.length > 0, 'Missing observations')
  const parts = new Array(obs.length)
  for (const item of obs) {
    const prefix = typeof item === 'string' && /^([1-9]\d*)\/([1-9]\d*):/.exec(item)
    check(prefix && prefix[2] === String(obs.length), 'Invalid fragment numbering')
    const i = Number(prefix[1]) - 1
    check(i < obs.length && parts[i] === undefined, 'Duplicate or out of range fragment')
    parts[i] = item.slice(prefix[0].length)
  }
  return parts.join('')
}

// A narrow Python repr grammar. Neither field name nor base64 needs escaping.
function chunks(text) {
  let i = 0
  function take(pattern) {
    pattern.lastIndex = i
    const match = pattern.exec(text)
    check(match, 'Invalid chunk syntax')
    i = pattern.lastIndex
    return match
  }
  take(/\s*\[\s*/y)
  const parts = []
  do {
    if (parts.length) take(/,\s*/y)
    take(/\{\s*/y)
    let pos, chunk
    for (let field = 0; field < 2; field++) {
      if (field) take(/,\s*/y)
      const key = take(/(['"])(pos|chunk)\1\s*:\s*/y)[2]
      if (key === 'pos') pos = take(/(0|[1-9]\d*)\s*/y)[1]
      else chunk = take(/(['"])([a-zA-Z0-9+/=]*)\1\s*/y)[2]
    }
    take(/\}\s*/y)
    check(pos === String(parts.length) && chunk !== undefined, 'Invalid chunk position or value')
    parts.push(chunk)
  } while (text[i] === ',')
  take(/\]\s*$/y)
  const input = parts.join('')
  const bytes = Buffer.from(input, 'base64')
  check(bytes.toString('base64') === input, 'Invalid base64')
  return new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(bytes)
}

export function decode(reply, codec, source) {
  check(reply && (reply.isError === undefined || reply.isError === false), 'MCP read failed')
  let text
  switch (codec) {
    case 'text': text = singleText(reply); break
    case 'graph': text = graph(reply, source.locator.name); break
    case 'chunks': text = chunks(singleText(reply)); break
    default: throw new Error('Unknown codec')
  }
  check(text.isWellFormed() && digest(text) === source.sha256, 'Invalid UTF-8 or digest')
  return JSON.parse(text)
}
