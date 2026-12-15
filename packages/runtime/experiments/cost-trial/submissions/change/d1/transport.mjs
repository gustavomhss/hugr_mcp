import {ok} from 'node:assert/strict'
import {createHash} from 'node:crypto'

const sha = text => createHash('sha256').update(text, 'utf8').digest('hex')

function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  return '{' + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
}

export async function verifyTool(client, name, descriptor) {
  let cursor
  const seen = new Set()
  let count = 0
  do {
    ok(!seen.has(cursor), 'Repeated tools cursor')
    seen.add(cursor)
    const page = await client.listTools(cursor === undefined ? undefined : {cursor})
    for (const tool of page.tools) {
      if (tool.name !== name) continue
      ok(++count === 1 && sha(canonical(tool)) === descriptor, 'Unexpected descriptor')
    }
    cursor = page.nextCursor
  } while (cursor !== undefined)
  ok(count === 1, 'Tool unavailable')
}

function label(value) {
  ok(typeof value === 'string' && value.length > 0, 'Invalid locator')
  return value
}

export function bind(args, {locator, org, snapshot}) {
  function resolve(variable) {
    switch (variable) {
      case 'org': return org
      case 'snapshot': return snapshot
      case 'path':
      case 'repo': return label(locator[variable])
      case 'names': return [label(locator.name)]
      case 'revision':
        ok(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(label(locator.commit)), 'Invalid commit')
        return locator.commit + ':' + label(locator.path)
      case 'select':
        ok(/^[a-z0-9]+$/.test(label(locator.ref)), 'Invalid ref')
        return "SELECT pos, chunk FROM chunks WHERE ref = '" + locator.ref + "' ORDER BY pos"
      default: throw new Error('Unknown binding')
    }
  }
  return Object.fromEntries(Object.entries(args).map(([key, variable]) => [key, resolve(variable)]))
}

function singleText(content) {
  ok(Array.isArray(content) && content.length === 1 && content[0].type === 'text' &&
    typeof content[0].text === 'string', 'Invalid text content')
  return content[0].text
}

function graphText(reply, name) {
  const graph = reply.structuredContent === undefined
    ? JSON.parse(singleText(reply.content)) : reply.structuredContent
  ok(Array.isArray(graph.entities) && Array.isArray(graph.relations) &&
    graph.entities.length === 1, 'Invalid graph')
  const [entity] = graph.entities
  const obs = entity.observations
  ok(entity.name === name && entity.entityType === 'export' &&
    Array.isArray(obs) && obs.length > 0, 'Invalid graph export')
  const fragments = new Array(obs.length)
  for (const line of obs) {
    ok(typeof line === 'string')
    const prefix = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(line)
    ok(prefix && prefix[2] === String(obs.length), 'Invalid fragment header')
    const index = Number(prefix[1]) - 1
    ok(index < obs.length && !Object.hasOwn(fragments,index), 'Invalid fragment sequence')
    fragments[index] = line.slice(prefix[0].length)
  }
  return fragments.join('')
}

function decodeChunks(text) {
  // Only the literal dictionary layout emitted by the ordered SELECT.
  const row = /\{'pos': (0|[1-9][0-9]*), 'chunk': '([A-Za-z0-9+/=]*)'\}/y
  ok(text.startsWith('[') && text.endsWith(']'), 'Invalid chunk list')
  let cursor = 1
  const chunks = []
  do {
    row.lastIndex = cursor
    const match = row.exec(text)
    ok(match && match[1] === String(chunks.length), 'Invalid chunk sequence')
    chunks.push(match[2])
    cursor = row.lastIndex
    if (cursor === text.length - 1) break
    ok(text.startsWith(', ', cursor), 'Invalid chunk delimiter')
    cursor += 2
  } while (true)
  const encoded = chunks.join('')
  const bytes = Buffer.from(encoded, 'base64')
  ok(bytes.toString('base64') === encoded, 'Invalid base64')
  return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes)
}

export function unpack(reply, codec, source) {
  ok(reply.isError === undefined || reply.isError === false, 'MCP read failed')
  let raw
  switch (codec) {
    case 'graph': raw = graphText(reply, source.locator.name); break
    case 'text': raw = singleText(reply.content); break
    case 'chunks': raw = decodeChunks(singleText(reply.content)); break
    default: throw new Error('Unknown codec')
  }
  ok(raw.isWellFormed() && sha(raw) === source.sha256, 'Unverified export')
  return JSON.parse(raw)
}
