// Each entry describes one complete service contract. Partial views are ineligible.
// Envelope paths name the root, organization, snapshot, profile, completeness and rows.
// An optional header key scopes the echoes and completeness within the root.
// Rights paths name the identity, publication, action, target, start and end.
// Credit paths name the team and the amounts.
export const profiles = new Map([
  ['076cad3f8209', {
    role: 'rights', tool: 'git_show', format: 'forward',
    envelope: ['book','tenant','cut','edition','closed','events'],
    fields: ['ref','filed','act','target','lo','hi']
  }],
  ['30c7fc75ebca', {
    role: 'rights', tool: 'git_show', format: 'reverse',
    envelope: ['deed','publisher','release','series','sealed','acts'],
    fields: ['instrument','notice','action','subject','opens','closes']
  }],
  ['dca0b336b697', {
    role: 'rights', tool: 'read_text_file', format: 'reverse',
    envelope: ['registry','group','asof','copy','whole','changes'],
    fields: ['doc','stamp','kind','asset','begin','expire']
  }],
  ['351947789049', {
    role: 'rights', tool: 'open_nodes', format: 'reverse',
    header: 'header',
    envelope: ['archive','realm','instant','lens','all','history'],
    fields: ['caseKey','release','verdict','object','on','off']
  }],
  ['67556f27442d', {
    role: 'rights', tool: 'read_query', format: 'reverse',
    envelope: ['audit','firm','point','basis','total','lines'],
    fields: ['pair','known','op','terms','lower','upper']
  }],
  ['716f19e93b6a', {
    role: 'credits', tool: 'git_show', format: 'additive',
    envelope: ['cash','desk','seal','view','full','balances'],
    fields: ['owner','lots']
  }],
  ['d2ad188365ea', {
    role: 'credits', tool: 'read_text_file', format: 'deductive',
    envelope: ['balances','office','freeze','list','final','entries'],
    fields: ['crew','stack']
  }],
  ['8db763517c82', {
    role: 'credits', tool: 'open_nodes', format: 'additive',
    envelope: ['fund','branch','mark','scope','done','items'],
    fields: ['cell','parts']
  }],
  ['ee2f0221c443', {
    role: 'credits', tool: 'open_nodes', format: 'additive',
    envelope: ['pool','entity','anchor','scenario','settled','positions'],
    fields: ['division','tranches']
  }],
  ['a23315a3f3cf', {
    role: 'credits', tool: 'read_query', format: 'additive',
    header: 'control',
    envelope: ['settlement','issuer','token','plan','closed','accounts'],
    fields: ['party','components']
  }]
])

function check(condition, field) {
  if (!condition) throw new Error('Invalid export: ' + field)
}

function tuple(value, arity) {
  check(Array.isArray(value) && value.length === arity, 'tuple')
  return value
}

function id(value) {
  check(typeof value === 'string' && value.length > 0, 'id')
  return value
}

function decimal(value) {
  check(typeof value === 'string' && /^(?:0|[1-9][0-9]{0,39})$/.test(value), 'decimal')
  return BigInt(value)
}

function safe(value) {
  check(value >= 0n && value <= 9007199254740991n, 'integer range')
  return Number(value)
}

function integer(value) {
  check(Number.isSafeInteger(value) && value >= 0, 'unsigned integer')
  return BigInt(value)
}

function unique(set, key) {
  check(!set.has(key), 'duplicate identity')
  set.add(key)
}

const actions = {
  forward: new Map([[2,'ALLOW'], [3,'DENY'], [9,'VOID']]),
  reverse: new Map([['P','ALLOW'], ['N','DENY'], ['X','VOID']])
}

function clock(pair, format) {
  const [epoch, offset] = tuple(pair, 2)
  const midnight = integer(epoch)
  const units = format === 'forward' ? 1000000n : 1000n
  const delta = decimal(offset)
  check(midnight % 86400n === 0n && delta % units === 0n, 'clock precision or anchor')
  const seconds = delta / units
  const elapsed = format === 'forward' ? seconds : 86400n - seconds
  check(elapsed >= 0n && elapsed < 86400n, 'clock outside UTC day')
  const instant = format === 'forward' ? midnight + seconds : midnight - seconds
  check(instant >= 0n && instant <= 253402300799n, 'UTC date range')
  return new Date(Number(instant * 1000n)).toISOString()
}

function rights(rows, {format, fields}) {
  const [key, stamp, action, target, lo, hi] = fields
  const revisions = new Set()
  const ids = new Set()
  return rows.map(row => {
    const [name, version] = tuple(row[key], 2)
    const contract = id(name)
    const revision = safe(typeof version === 'string' ? decimal(version) : integer(version))
    unique(revisions, JSON.stringify([contract, revision]))
    const published = clock(row[stamp], format)
    const effect = actions[format].get(row[action])
    check(effect, 'action')
    const record = {contract, revision, published, effect}
    if (effect === 'VOID') {
      check(![target, lo, hi].some(field => Object.hasOwn(row, field)), 'VOID payload')
      return record
    }
    const [right, master, market] = tuple(row[target], 3).map(id)
    unique(ids, right)
    const start = clock(row[lo], format)
    const end = clock(row[hi], format)
    check(start < end, 'empty or reversed interval')
    return {...record, id: right, master, market, start, end}
  })
}

function credits(rows, {format, fields: [owner, parts]}) {
  const teams = new Set()
  return rows.map(row => {
    const team = id(row[owner])
    unique(teams, team)
    const [a,b,c] = tuple(row[parts], 3).map(decimal)
    const net = format === 'additive'
      ? a * 1000n + b * 1000000n - c
      : a - b * 1000n - c * 1000000n
    check(net % 1000000000n === 0n, 'fractional credits')
    return {team, credits: safe(net / 1000000000n)}
  })
}

export function normalize(data, source) {
  const profile = profiles.get(source.profile)
  const [root, org, snapshot, edition, complete, records] = profile.envelope
  const container = data?.[root]
  const metadata = profile.header ? container?.[profile.header] : container
  check(metadata && metadata[org] === source.org &&
    metadata[snapshot] === source.snapshot && metadata[edition] === source.profile &&
    metadata[complete] === true && Array.isArray(container[records]), 'envelope')
  const rows = container[records]
  return profile.role === 'rights' ? rights(rows, profile) : credits(rows, profile)
}
