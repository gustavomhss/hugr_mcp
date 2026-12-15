import { createHash } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const requirements = {
  rights: { scope: 'org', version: 'snapshot', coverage: 'all-revisions',
    identity: 'contract-revision', clock: 'published', interval: 'half-open' },
  credits: { scope: 'org', version: 'snapshot', coverage: 'opening-net',
    identity: 'team', pool: 'all-telescopes', absent: 'zero' }
}
const hash = text => createHash('sha256').update(text, 'utf8').digest('hex')
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)
function check(test, message) {
  if (!test) throw new Error(message)
}
function id(v) {
  check(typeof v === 'string' && v.length > 0, 'Expected a nonempty string')
  return v
}
function unique(set, value) {
  check(!set.has(value), 'Duplicate value')
  set.add(value)
}
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  if (object(v)) return '{' + Object.keys(v).sort().map(k =>
    JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
  return JSON.stringify(v)
}

// Preserve numeric type, but never let a rounded fraction pass an integer check.
function numberReviver(key, value, context) {
  if (!Number.isSafeInteger(value) || !/[eE.]/.test(context.source)) return value
  const [mantissa, exp = '0'] = context.source.toLowerCase().split('e')
  const [integer, fraction = ''] = mantissa.split('.')
  const digits = (integer + fraction).replace(/^-?0*/, '')
  if (!digits) return value
  const significant = digits.replace(/0+$/, '')
  if (digits.length - significant.length + Number(exp) < fraction.length) return NaN
  return value
}
function parse(text) {
  const result = JSON.parse(text, numberReviver)
  // Syntax already validated. Tokenize every quoted string to skip braces
  // inside values and compare object keys after unescaping.
  const stack = []
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    if (token === '{') stack.push(new Set())
    else if (token === '}') stack.pop()
    else if (token.endsWith(':')) unique(stack.at(-1), JSON.parse(token.slice(0, -1)))
  }
  return result
}

function exactKeys(map, names) {
  check(object(map) && Object.keys(map).length === names.length &&
    names.every(k => Object.hasOwn(map, k)), 'Unexpected keys')
}
function short(v) {
  check([...id(v)].length <= 256, 'String too long')
}
function paths(map, keys) {
  exactKeys(map, keys)
  const seen = new Set()
  for (const path of Object.values(map)) {
    check(Array.isArray(path) && path.length > 0 && path.length <= 12, 'Invalid path')
    for (const part of path) {
      if (typeof part === 'string') short(part)
      else check(Number.isSafeInteger(part) && part >= 0, 'Invalid index')
    }
    unique(seen, JSON.stringify(path))
  }
}
function manifest(raw, digest) {
  check(typeof raw === 'string' && raw.isWellFormed() && Buffer.byteLength(raw) <= 1048576 &&
    hash(raw) === digest, 'Invalid manifest commitment')
  const doc = parse(raw)
  exactKeys(doc, ['version', 'profiles'])
  check(doc.version === 'semantic-export/1' && Array.isArray(doc.profiles) &&
    doc.profiles.length >= 1 && doc.profiles.length <= 256, 'Invalid manifest')
  const profiles = new Map()
  for (const p of doc.profiles) {
    const rights = p.role === 'rights'
    check(rights || p.role === 'credits', 'Unknown role')
    exactKeys(p, ['id','role','claims','tool','args','descriptor','codec','fields','envelope',
      ...(rights ? ['time','codes'] : ['unitsPerCredit'])])
    short(p.id)
    short(p.tool)
    check(!profiles.has(p.id) && /^[a-f0-9]{64}$/.test(id(p.descriptor)) &&
      ['text','graph','chunks'].includes(p.codec) && object(p.args), 'Invalid profile')
    for (const [key, variable] of Object.entries(p.args)) {
      short(key)
      check(['path','repo','revision','names','select','org','snapshot'].includes(variable), 'Invalid argument')
    }
    exactKeys(p.claims, Object.keys(requirements[p.role]))
    Object.values(p.claims).forEach(short)
    paths(p.envelope, ['org','snapshot','profile','complete','rows'])
    if (rights) {
      paths(p.fields, ['contract','revision','published','effect','id','master','market','start','end'])
      exactKeys(p.codes, ['ALLOW','DENY','VOID'])
      const values = Object.values(p.codes)
      for (const v of values) if (!Number.isSafeInteger(v)) short(v)
      check(new Set(values).size === 3 && ['s','ms','us','iso'].includes(p.time), 'Invalid rights settings')
    } else {
      paths(p.fields, ['team','credits'])
      check(Number.isSafeInteger(p.unitsPerCredit) && p.unitsPerCredit > 0, 'Invalid units')
    }
    profiles.set(p.id, p)
  }
  return profiles
}

function bind(p, source) {
  const { locator, org, snapshot } = source
  check(object(locator) && /^[a-f0-9]{64}$/.test(id(source.sha256)), 'Invalid source')
  function get(key) {
    check(Object.hasOwn(locator, key), 'Missing locator property')
    return id(locator[key])
  }
  if (p.codec === 'graph') get('name')
  function value(variable) {
    switch (variable) {
      case 'org': return org
      case 'snapshot': return snapshot
      case 'repo': case 'path': return get(variable)
      case 'names': return [get('name')]
      case 'revision': {
        const commit = get('commit')
        check(/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(commit), 'Invalid revision')
        return commit + ':' + get('path')
      }
      case 'select': {
        const ref = get('ref')
        check(/^[a-z0-9]+$/.test(ref), 'Invalid reference')
        return "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos"
      }
      default: throw new Error('Unknown argument')
    }
  }
  return Object.fromEntries(Object.entries(p.args).map(([k,v]) => [k, value(v)]))
}
function oneText(reply) {
  check(Array.isArray(reply.content) && reply.content.length === 1 &&
    reply.content[0].type === 'text', 'Expected one text block')
  return id(reply.content[0].text)
}
function graph(reply, name) {
  const graph = Object.hasOwn(reply, 'structuredContent') ?
    reply.structuredContent : parse(oneText(reply))
  check(Array.isArray(graph.entities) && Array.isArray(graph.relations), 'Invalid graph')
  const matches = graph.entities.filter(e => e.name === name && e.entityType === 'export')
  check(matches.length === 1, 'Missing or ambiguous export')
  const obs = matches[0].observations
  check(Array.isArray(obs) && obs.length > 0, 'No observations')
  const parts = []
  for (const item of obs) {
    const match = /^([1-9]\d*)\/([1-9]\d*):/.exec(id(item))
    check(match && match[2] === String(obs.length), 'Invalid observation header')
    const i = Number(match[1]) - 1
    check(i < obs.length && !Object.hasOwn(parts, i), 'Invalid observation position')
    parts[i] = item.slice(match[0].length)
  }
  return parts.join('')
}
function chunks(text) {
  // Restricted repr grammar for rows containing only positions and base64.
  const row = /\s*\{\s*(?:'pos'\s*:\s*(\d+)\s*,\s*'chunk'\s*:\s*'([a-zA-Z0-9+/=]*)'|'chunk'\s*:\s*'([a-zA-Z0-9+/=]*)'\s*,\s*'pos'\s*:\s*(\d+))\s*\}\s*([,\]])/y
  text = text.trim()
  check(text.startsWith('['), 'Invalid chunk list')
  row.lastIndex = 1
  const parts = []
  for (;;) {
    const m = row.exec(text)
    check(m && (m[1] ?? m[4]) === String(parts.length), 'Invalid chunk sequence')
    parts.push(m[2] ?? m[3])
    if (m[5] === ']') break
  }
  check(row.lastIndex === text.length, 'Trailing chunk content')
  const encoded = parts.join('')
  const bytes = Buffer.from(encoded, 'base64')
  check(bytes.toString('base64') === encoded, 'Invalid base64')
  return new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(bytes)
}
function at(value, path) {
  for (const key of path) {
    check((typeof key === 'string' ? object(value) : Array.isArray(value)) &&
      Object.hasOwn(value, key), 'Missing or mistyped field')
    value = value[key]
  }
  return value
}
function whole(v) {
  check(typeof v === 'string' ? /^(?:0|[1-9]\d{0,39})$/.test(v) :
    Number.isSafeInteger(v) && v >= 0, 'Invalid whole value')
  return BigInt(v)
}
function divide(n, d) {
  check(n % d === 0n && n / d <= BigInt(Number.MAX_SAFE_INTEGER), 'Inexact or unsafe result')
  return Number(n / d)
}
function instant(v, unit) {
  let iso
  if (unit === 'iso') {
    iso = id(v)
    check(new Date(iso).toISOString() === iso, 'Invalid ISO timestamp')
  } else {
    const seconds = divide(whole(v), {s:1n, ms:1000n, us:1000000n}[unit])
    iso = new Date(seconds * 1000).toISOString()
  }
  check(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/.test(iso), 'Invalid timestamp precision')
  return iso
}
function normalize(reply, p, s) {
  check(!reply.isError, 'MCP export failed')
  const text = p.codec === 'graph' ? graph(reply, s.locator.name) :
    p.codec === 'chunks' ? chunks(oneText(reply)) : oneText(reply)
  check(text.isWellFormed() && hash(text) === s.sha256, 'Export commitment mismatch')
  const doc = parse(text)
  const envelope = key => at(doc, p.envelope[key])
  for (const key of ['org','snapshot','profile']) check(envelope(key) === s[key], 'Wrong scope')
  const rows = envelope('rows')
  check(envelope('complete') === true && Array.isArray(rows) && rows.length <= 20000, 'Invalid export')
  const ids = new Set(), revisions = new Set()
  return rows.map(row => {
    const field = key => at(row, p.fields[key])
    if (p.role === 'credits') {
      const team = id(field('team'))
      unique(ids, team)
      return {team, credits: divide(whole(field('credits')), BigInt(p.unitsPerCredit))}
    }
    const contract = id(field('contract'))
    const revision = divide(whole(field('revision')), 1n)
    unique(revisions, JSON.stringify([contract, revision]))
    const published = instant(field('published'), p.time)
    const code = field('effect')
    const effect = Object.keys(p.codes).find(key => p.codes[key] === code)
    check(effect, 'Unknown effect')
    const out = {contract, revision, published, effect}
    if (effect !== 'VOID') {
      for (const key of ['id','master','market']) out[key] = id(field(key))
      unique(ids, out.id)
      out.start = instant(field('start'), p.time)
      out.end = instant(field('end'), p.time)
      check(out.start < out.end, 'Invalid interval')
    }
    return out
  })
}

export async function connect(servers, raw, index) {
  const profiles = manifest(raw, index.manifestSha256)
  const sources = structuredClone(index.sources)
  const sessions = new Map(), clients = []
  let closed = false
  async function close() {
    if (closed) return
    closed = true
    await Promise.all(clients.map(c => c.close()))
  }
  try {
    for (const [alias, {command, args, allow}] of Object.entries(servers)) {
      const client = new Client({name:'semantic-export', version:'1.0.0'})
      clients.push(client)
      await client.connect(new StdioClientTransport({command, args, stderr:'ignore'}))
      const pins = new Map(), cursors = new Set()
      let cursor
      do {
        const page = await client.listTools(cursor === undefined ? {} : {cursor})
        for (const tool of page.tools) {
          if (allow.includes(tool.name)) {
            pins.set(tool.name, pins.has(tool.name) ? null : hash(canonical(tool)))
          }
        }
        cursor = page.nextCursor
        if (cursor !== undefined) unique(cursors, cursor)
      } while (cursor !== undefined)
      sessions.set(alias, {client, pins})
    }
  } catch (error) {
    await close()
    throw error
  }
  async function read(role, org, snapshot) {
    check(!closed && typeof org === 'string' && typeof snapshot === 'string' &&
      Object.hasOwn(requirements, role), 'Invalid request')
    const matches = []
    for (const s of sources) {
      if (s.org !== org || s.snapshot !== snapshot) continue
      const p = profiles.get(s.profile)
      check(p, 'Unknown profile')
      if (p.role === role && canonical(p.claims) === canonical(requirements[role])) matches.push({p,s})
    }
    check(matches.length === 1, 'Missing or ambiguous source')
    const [{p,s}] = matches
    const session = sessions.get(s.server)
    check(session?.pins.get(p.tool) === p.descriptor, 'Missing or changed tool')
    const args = bind(p, s)
    const reply = await session.client.callTool({name:p.tool, arguments:args})
    return normalize(reply, p, s)
  }
  return {read, close}
}
