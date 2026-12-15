// Each profile here attests to the requested semantics in addition to its layout.
// Envelope paths are org, snapshot, profile, complete, rows. Dot keys are literal.
const rights = (tool, envelope, unitsPerSecond, codes, fields) =>
  ({ role: 'rights', tool, envelope, unitsPerSecond, codes, fields })
const credits = (tool, envelope, unitsPerCredit, fields, reservedPath) =>
  ({ role: 'credits', tool, envelope, unitsPerCredit, fields, reservedPath })

const profiles = new Map([
  ['slate-31', rights('git_show',
    [['edition','owner'], ['edition','tree'], 'format.id', 'final', 'grants'],
    1000n, [41,57,62],
    [['deed',0], ['deed',1], 'announced', 'ruling', ['target','observer'],
     ['target','source'], 'zone', ['span',0], ['span',1]])],
  ['mint-53', credits('git_show',
    [['stamp',2], ['stamp',1], ['stamp',0], ['ledger','sealed'], ['ledger','entries']],
    1000n, ['beneficiary', 'balance.mC'])],

  ['survey-X6', rights('read_text_file',
    ['agency', ['journal','version'], ['journal','schema'], ['journal','closed'], ['journal','assertions']],
    1n, ['G','D','R'],
    ['agreement', 'amendment', 'public.at', 'action', ['scope',2], ['scope',0],
     ['scope',1], ['validity','from'], ['validity','until']])],
  ['fund-5N', credits('read_text_file',
    [['header',1], ['header',0], ['book','variant'], ['book','complete'], ['book','lines']],
    20n, ['for.team', ['amount','ticks']])],
  ['QZ-91', credits('read_text_file',
    ['org', 'snapshot', 'profile', 'complete', 'rows'],
    1000n, ['team', 'gross'], 'reserved')],

  ['arc-H7', rights('open_nodes',
    [['view','tenant'], ['view','graph.id'], ['view','tag'], ['payload',0], ['payload',1]],
    1000000n, [3,5,'X'],
    [['link',1], ['link',0], ['change','issued'], ['change','code'], ['scope','id'],
     ['scope','plate'], ['scope','territory'], ['window',0], ['window',1]])],
  ['ring-94', credits('open_nodes',
    [['namespace','issuer'], ['namespace','freeze'], ['namespace','view'], 'all.nodes', 'members'],
    8n, [['node',1], ['node',0]])],

  ['vista-L5', rights('read_query',
    [['result','header',3], ['result','header',0], ['result','header',1],
     ['result','header',2], ['result','records']],
    1000000n, [1,'N',0],
    ['contract.no', 'seq', 'release', 'flag', 'who', 'asset', 'place', ['bounds',0], ['bounds',1]])],
  ['share-S9', credits('read_query',
    [['scope',0], 'report.id', 'basis', ['scope',1], ['body','balances']],
    10000n, [['position',0], ['position',1,'quanta']])]
])

function check(ok, message) {
  if (!ok) throw new Error(message)
}

function identifier(value) {
  check(typeof value === 'string' && value.length > 0, 'Invalid ID')
  return value
}

export function select(sources, role, org, snapshot) {
  identifier(org)
  identifier(snapshot)
  check(role === 'rights' || role === 'credits', 'Unsupported role')
  const matches = sources.filter(s => s.org === org && s.snapshot === snapshot &&
    profiles.get(s.profile)?.role === role)
  check(matches.length === 1, 'Expected one equivalent source')
  const [source] = matches
  return { source, profile: profiles.get(source.profile) }
}

function field(value, path) {
  for (const key of Array.isArray(path) ? path : [path]) {
    check(value !== null && typeof value === 'object' &&
      Array.isArray(value) === (typeof key === 'number') && Object.hasOwn(value, key),
      'Missing or malformed field ' + key)
    value = value[key]
  }
  return value
}

function unsigned(value) {
  check((Number.isSafeInteger(value) && value >= 0) ||
    (typeof value === 'string' && /^(0|[1-9][0-9]{0,39})$/.test(value)), 'Invalid whole value')
  return BigInt(value)
}

function whole(value, scale = 1n, deduction = 0n) {
  const amount = unsigned(value) - deduction
  check(amount >= 0n, 'Negative net balance')
  const result = amount / scale
  check(amount % scale === 0n && result <= BigInt(Number.MAX_SAFE_INTEGER), 'Inexact conversion')
  return Number(result)
}

function instant(value, units) {
  const seconds = whole(value, units)
  check(seconds <= 253402300799, 'Timestamp after year 9999')
  return new Date(seconds * 1000).toISOString()
}

function unique(set, key) {
  check(!set.has(key), 'Duplicate record identity')
  set.add(key)
}

export function normalize(data, { source, profile }) {
  const [org, snapshot, id, complete, rows] = profile.envelope.map(p => field(data, p))
  check(org === source.org && snapshot === source.snapshot && id === source.profile &&
    complete === true && Array.isArray(rows), 'Incomplete or mismatched export')
  const identities = new Set()
  const revisions = new Set()
  const time = value => instant(value, profile.unitsPerSecond)
  return rows.map(row => {
    const get = i => field(row, profile.fields[i])
    if (profile.role === 'credits') {
      const team = identifier(get(0))
      unique(identities, team)
      const reserved = profile.reservedPath === undefined ? 0n : unsigned(field(row, profile.reservedPath))
      return { team, credits: whole(get(1), profile.unitsPerCredit, reserved) }
    }
    const contract = identifier(get(0))
    const revision = whole(get(1))
    unique(revisions, JSON.stringify([contract, revision]))
    const published = time(get(2))
    const effect = ['ALLOW','DENY','VOID'][profile.codes.indexOf(get(3))]
    check(effect, 'Unknown effect code')
    const record = { contract, revision, published, effect }
    if (effect === 'VOID') return record
    const id = identifier(get(4))
    unique(identities, id)
    const master = identifier(get(5))
    const market = identifier(get(6))
    const start = time(get(7))
    const end = time(get(8))
    check(start < end, 'Invalid validity interval')
    return { ...record, id, master, market, start, end }
  })
}
