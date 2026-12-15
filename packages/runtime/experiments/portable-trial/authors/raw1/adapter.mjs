import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const policies = {
  rights: {scope:'org', version:'snapshot', coverage:'all-revisions',
    identity:'contract-revision', clock:'published', interval:'half-open'},
  credits: {scope:'org', version:'snapshot', coverage:'opening-net',
    identity:'team', pool:'all-telescopes', absent:'zero'}
}
const fields = {
  rights: ['contract','revision','published','effect','id','master','market','start','end'],
  credits: ['team','credits']
}
const variables = ['path','repo','revision','names','select','org','snapshot']
const digest = text => createHash('sha256').update(text).digest('hex')
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const string = x => typeof x === 'string' && x.length > 0
const label = x => string(x) && Array.from(x).length <= 256
const hash = x => string(x) && /^[a-f0-9]{64}$/.test(x)
const uint = x => Number.isSafeInteger(x) && x >= 0
function check(ok, message) {
  if (!ok) throw new Error(message)
}
function keys(x, expected) {
  check(object(x) && Object.keys(x).length === expected.length &&
    expected.every(k => Object.hasOwn(x,k)), 'Wrong object keys')
}
function unique(set, key) {
  check(!set.has(key), 'Duplicate value')
  set.add(key)
}

// JSON.parse checks syntax. Scan complete string tokens separately because
// duplicate keys (including different escape spellings) disappear on parse.
function parse(text) {
  const value = JSON.parse(text, (key, value, context) => {
    if (typeof value === 'number' && Number.isInteger(value)) {
      const [mantissa, exponent = '0'] = context.source.split(/[Ee]/)
      const fraction = mantissa.split('.')[1] ?? ''
      const scale = fraction.length - Number(exponent)
      if (scale > 0 && /[1-9]/.test(mantissa.replace('.', '').slice(-scale))) {
        // A nonintegral source rounded to an integer. Never use it as one.
        return Symbol('fraction')
      }
    }
    return value
  })
  const stack = []
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    if (token === '{') stack.push(new Set())
    else if (token === '}') stack.pop()
    else if (token.endsWith(':')) unique(stack.at(-1), JSON.parse(token.slice(0,-1)))
  }
  return value
}

function canonical(x) {
  if (Array.isArray(x)) return '[' + x.map(canonical).join(',') + ']'
  if (object(x)) return '{' + Object.keys(x).sort().map(k =>
    JSON.stringify(k) + ':' + canonical(x[k])).join(',') + '}'
  return JSON.stringify(x)
}

function paths(map, names) {
  keys(map, names)
  const seen = new Set()
  for (const path of Object.values(map)) {
    check(Array.isArray(path) && path.length >= 1 && path.length <= 12 &&
      path.every(segment => label(segment) || uint(segment)), 'Invalid path')
    unique(seen, JSON.stringify(path))
  }
}

function profiles(raw, expected) {
  check(string(raw) && raw.isWellFormed() && Buffer.byteLength(raw) <= 1048576 &&
    digest(raw) === expected, 'Invalid manifest commitment')
  const doc = parse(raw)
  keys(doc, ['version','profiles'])
  check(doc.version === 'semantic-export/1' && Array.isArray(doc.profiles) &&
    doc.profiles.length >= 1 && doc.profiles.length <= 256, 'Invalid manifest')
  const result = new Map()
  for (const p of doc.profiles) {
    check(label(p.id) && !result.has(p.id) && label(p.tool) && hash(p.descriptor) &&
      ['rights','credits'].includes(p.role) && ['text','graph','chunks'].includes(p.codec),
      'Invalid profile')
    const rights = p.role === 'rights'
    keys(p, ['id','tool','descriptor','args','codec','role','claims','envelope','fields',
      ...(rights ? ['time','codes'] : ['unitsPerCredit'])])
    keys(p.claims, Object.keys(policies[p.role]))
    check(Object.values(p.claims).every(label), 'Invalid claims')
    check(object(p.args) && Object.entries(p.args).every(([k,v]) =>
      label(k) && variables.includes(v)), 'Invalid argument mapping')
    paths(p.envelope, ['org','snapshot','profile','complete','rows'])
    paths(p.fields, fields[p.role])
    if (rights) {
      keys(p.codes, ['ALLOW','DENY','VOID'])
      const codes = Object.values(p.codes)
      check(codes.every(v => label(v) || Number.isSafeInteger(v)) && new Set(codes).size === 3 &&
        ['iso','s','ms','us'].includes(p.time), 'Invalid rights mapping')
    } else check(uint(p.unitsPerCredit) && p.unitsPerCredit > 0, 'Invalid credit scale')
    result.set(p.id, p)
  }
  return result
}

function bind(p, source) {
  const loc = source.locator
  check(object(loc) && hash(source.sha256), 'Invalid source')
  function get(k) {
    check(Object.hasOwn(loc,k) && string(loc[k]), 'Invalid locator')
    return loc[k]
  }
  if (p.codec === 'graph') get('name')
  function resolve(v) {
    switch (v) {
      case 'org': case 'snapshot': return source[v]
      case 'names': return [get('name')]
      case 'revision': {
        const commit = get('commit')
        check(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit), 'Invalid revision')
        return commit + ':' + get('path')
      }
      case 'select': {
        const ref = get('ref')
        check(/^[a-z0-9]+$/.test(ref), 'Invalid reference')
        return "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos"
      }
      default: return get(v)
    }
  }
  return Object.fromEntries(Object.entries(p.args).map(([k,v]) => [k, resolve(v)]))
}

function textBlock(result) {
  const blocks = result.content
  check(Array.isArray(blocks) && blocks.length === 1 && blocks[0].type === 'text' &&
    typeof blocks[0].text === 'string', 'Expected one text block')
  return blocks[0].text
}

function graph(data, name) {
  check(Array.isArray(data.entities) && Array.isArray(data.relations), 'Invalid graph')
  const matches = data.entities.filter(e => e?.name === name && e.entityType === 'export')
  check(matches.length === 1, 'Expected one export')
  const obs = matches[0].observations
  check(Array.isArray(obs) && obs.length, 'Missing observations')
  const parts = []
  for (const line of obs) {
    const m = string(line) && /^([1-9]\d*)\/([1-9]\d*):/.exec(line)
    check(m && m[2] === String(obs.length) && Number(m[1]) <= obs.length &&
      !Object.hasOwn(parts,m[1]), 'Invalid observation index')
    parts[m[1]] = line.slice(m[0].length)
  }
  return parts.join('')
}

function chunks(text) {
  // Restricted grammar for a list of two-field Python dictionaries.
  let offset = 0
  function take(regex) {
    regex.lastIndex = offset
    const match = regex.exec(text)
    check(match, 'Invalid chunks representation')
    offset = regex.lastIndex
    return match[0].trim()
  }
  take(/\s*\[/y)
  const parts = []
  do {
    take(/\s*\{/y)
    let position, chunk
    for (let field = 0; field < 2; field++) {
      if (field) take(/\s*,/y)
      const key = take(/\s*(['"])(pos|chunk)\1/y).slice(1,-1)
      take(/\s*:/y)
      if (key === 'pos') {
        position = take(/\s*(?:0|[1-9]\d*)/y)
      } else {
        chunk = take(/\s*(['"])[a-zA-Z0-9+/=]*\1/y).slice(1,-1)
      }
    }
    check(position === String(parts.length) && chunk !== undefined, 'Invalid chunk')
    parts.push(chunk)
    take(/\s*\}/y)
  } while (take(/\s*[,\]]/y) === ',')
  check(!text.slice(offset).trim(), 'Trailing content')
  const joined = parts.join('')
  const bytes = Buffer.from(joined,'base64')
  check(bytes.toString('base64') === joined, 'Invalid base64')
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
}

function unpack(result, p, source) {
  check(result.isError === undefined || result.isError === false, 'Tool error')
  let text
  if (p.codec === 'graph') {
    const data = result.structuredContent === undefined ? parse(textBlock(result)) : result.structuredContent
    text = graph(data, source.locator.name)
  } else {
    text = textBlock(result)
    if (p.codec === 'chunks') text = chunks(text)
  }
  check(text.isWellFormed() && digest(text) === source.sha256, 'Invalid export commitment')
  return parse(text)
}

function at(value, path) {
  for (const k of path) {
    check((Array.isArray(value) ? uint(k) : object(value) && typeof k === 'string') &&
      Object.hasOwn(value,k), 'Missing or mistyped path')
    value = value[k]
  }
  return value
}

function whole(x) {
  check(uint(x) || (string(x) && /^(?:0|[1-9]\d{0,39})$/.test(x)), 'Invalid whole value')
  return BigInt(x)
}
function safe(x) {
  check(x <= BigInt(Number.MAX_SAFE_INTEGER), 'Unsafe conversion')
  return Number(x)
}
function instant(x, unit) {
  if (unit === 'iso') {
    check(string(x) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/.test(x) &&
      new Date(x).toISOString() === x, 'Invalid UTC instant')
    return x
  }
  const scale = {s:1n, ms:1000n, us:1000000n}[unit]
  const amount = whole(x)
  check(amount % scale === 0n && amount / scale <= 253402300799n, 'Invalid epoch')
  return new Date(Number(amount / scale * 1000n)).toISOString()
}

function normalize(doc, p, source) {
  const env = k => at(doc,p.envelope[k])
  check(['org','snapshot','profile'].every(k => env(k) === source[k]) &&
    env('complete') === true, 'Invalid envelope')
  const rows = env('rows')
  check(Array.isArray(rows) && rows.length <= 20000, 'Invalid rows')
  const ids = new Set(), revisions = new Set()
  return rows.map(row => {
    const get = k => at(row,p.fields[k])
    function id(k) {
      const value = get(k)
      check(string(value), 'Invalid ID')
      return value
    }
    if (p.role === 'credits') {
      const team = id('team')
      unique(ids, team)
      const amount = whole(get('credits')), scale = BigInt(p.unitsPerCredit)
      check(amount % scale === 0n, 'Inexact credits')
      return {team, credits:safe(amount / scale)}
    }
    const contract = id('contract'), revision = safe(whole(get('revision')))
    unique(revisions, JSON.stringify([contract,revision]))
    const published = instant(get('published'), p.time)
    const code = get('effect')
    const effect = Object.keys(p.codes).find(k => p.codes[k] === code)
    check(effect, 'Unknown effect')
    const base = {contract, revision, published, effect}
    if (effect === 'VOID') return base
    const token = id('id')
    unique(ids, token)
    const start = instant(get('start'), p.time), end = instant(get('end'), p.time)
    check(start < end, 'Empty or reversed interval')
    return {...base, id:token, master:id('master'), market:id('market'), start, end}
  })
}

async function verifyTool(client, p) {
  let cursor, tool
  const seen = new Set()
  do {
    const page = await client.listTools(cursor === undefined ? {} : {cursor})
    for (const item of page.tools) {
      if (item.name !== p.tool) continue
      check(!tool, 'Duplicate tool')
      tool = item
    }
    cursor = page.nextCursor
    if (cursor !== undefined) unique(seen, cursor)
  } while (cursor !== undefined)
  check(tool && digest(canonical(tool)) === p.descriptor, 'Missing or changed tool')
}

export async function connect(servers, raw, index) {
  const manifest = profiles(raw,index.manifestSha256)
  const sources = structuredClone(index.sources)
  const deployments = new Map(Object.entries(structuredClone(servers)))
  const clients = new Map()
  let closed = false, busy = false

  async function read(role, org, snapshot) {
    check(!closed && !busy && string(org) && string(snapshot), 'Invalid request')
    busy = true
    try {
      const candidates = []
      for (const source of sources) {
        if (source.org !== org || source.snapshot !== snapshot) continue
        const p = manifest.get(source.profile)
        check(p, 'Unknown profile')
        if (p.role === role && isDeepStrictEqual(p.claims, policies[role])) {
          candidates.push({p,source})
        }
      }
      check(candidates.length === 1, 'Expected exactly one eligible source')
      const [{p,source}] = candidates
      const config = deployments.get(source.server)
      check(config && Array.isArray(config.allow) && config.allow.includes(p.tool), 'Disallowed tool')
      const args = bind(p,source)
      let client = clients.get(source.server)
      if (!client) {
        client = new Client({name:'semantic-export-reader', version:'1.0.0'})
        clients.set(source.server,client)
        await client.connect(new StdioClientTransport({
          command:config.command, args:config.args, stderr:'ignore'
        }))
      }
      await verifyTool(client,p)
      const result = await client.callTool({name:p.tool, arguments:args})
      return normalize(unpack(result,p,source),p,source)
    } finally {
      busy = false
    }
  }
  async function close() {
    closed = true
    const results = await Promise.allSettled([...clients.values()].map(client => client.close()))
    clients.clear()
    const errors = results.filter(r => r.status === 'rejected').map(r => r.reason)
    if (errors.length) throw new AggregateError(errors, 'Unable to close clients')
  }
  return {read, close}
}
