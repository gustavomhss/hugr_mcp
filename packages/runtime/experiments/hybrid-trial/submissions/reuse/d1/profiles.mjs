// Only documented complete exports are interchangeable for each role.
// Header: root, organization, snapshot, profile, completeness, rows, optional metadata container.
// Rights: identity, publication, effect, target, start, end.
// Credits: team, amounts.
const profiles = new Map([
  ['076cad3f8209', ['git_show', 'rights', 'forward',
    ['book', 'tenant', 'cut', 'edition', 'closed', 'events'],
    ['ref', 'filed', 'act', 'target', 'lo', 'hi']]],
  ['30c7fc75ebca', ['git_show', 'rights', 'reverse',
    ['deed', 'publisher', 'release', 'series', 'sealed', 'acts'],
    ['instrument', 'notice', 'action', 'subject', 'opens', 'closes']]],
  ['dca0b336b697', ['read_text_file', 'rights', 'reverse',
    ['registry', 'group', 'asof', 'copy', 'whole', 'changes'],
    ['doc', 'stamp', 'kind', 'asset', 'begin', 'expire']]],
  ['351947789049', ['open_nodes', 'rights', 'reverse',
    ['archive', 'realm', 'instant', 'lens', 'all', 'history', 'header'],
    ['caseKey', 'release', 'verdict', 'object', 'on', 'off']]],
  ['67556f27442d', ['read_query', 'rights', 'reverse',
    ['audit', 'firm', 'point', 'basis', 'total', 'lines'],
    ['pair', 'known', 'op', 'terms', 'lower', 'upper']]],
  ['716f19e93b6a', ['git_show', 'credits', 'additive',
    ['cash', 'desk', 'seal', 'view', 'full', 'balances'], ['owner', 'lots']]],
  ['d2ad188365ea', ['read_text_file', 'credits', 'deductive',
    ['balances', 'office', 'freeze', 'list', 'final', 'entries'], ['crew', 'stack']]],
  ['8db763517c82', ['open_nodes', 'credits', 'additive',
    ['fund', 'branch', 'mark', 'scope', 'done', 'items'], ['cell', 'parts']]],
  ['ee2f0221c443', ['open_nodes', 'credits', 'additive',
    ['pool', 'entity', 'anchor', 'scenario', 'settled', 'positions'], ['division', 'tranches']]],
  ['a23315a3f3cf', ['read_query', 'credits', 'additive',
    ['settlement', 'issuer', 'token', 'plan', 'closed', 'accounts', 'control'], ['party', 'components']]],
])

export function supports(profile, tool, role) {
  const spec = profiles.get(profile)
  return !!spec && spec[0] === tool && spec[1] === role
}

function requireValid(condition, reason) {
  if (!condition) throw new Error('Invalid export: ' + reason)
}

function id(value) {
  requireValid(typeof value === 'string' && value.length > 0, 'identifier')
  return value
}

function integer(value) {
  requireValid(Number.isSafeInteger(value) && value >= 0, 'integer')
  return value
}

function decimal(value) {
  requireValid(typeof value === 'string' && /^(0|[1-9][0-9]{0,39})$/.test(value), 'decimal')
  return BigInt(value)
}

function tuple(value, length) {
  requireValid(Array.isArray(value) && value.length === length, 'tuple')
  return value
}

function unique(set, key) {
  requireValid(!set.has(key), 'duplicate')
  set.add(key)
}

function instant(clock, forward) {
  const [epoch, offset] = tuple(clock, 2)
  const midnight = BigInt(integer(epoch))
  const unit = forward ? 1000000n : 1000n
  const distance = decimal(offset)
  requireValid(midnight % 86400n === 0n && distance % unit === 0n, 'clock precision')
  const seconds = distance / unit
  requireValid(forward ? seconds < 86400n : seconds > 0n && seconds <= 86400n, 'day offset')
  const result = forward ? midnight + seconds : midnight - seconds
  requireValid(result >= 0n && result <= 253402300799n, 'UTC range')
  return new Date(Number(result) * 1000).toISOString()
}

const forwardActions = new Map([[2, 'ALLOW'], [3, 'DENY'], [9, 'VOID']])
const reverseActions = new Map([['P', 'ALLOW'], ['N', 'DENY'], ['X', 'VOID']])

function rights(rows, variant, [identity, stamp, action, target, lo, hi]) {
  const forward = variant === 'forward'
  const actions = forward ? forwardActions : reverseActions
  const revisions = new Set()
  const ids = new Set()
  return rows.map(row => {
    const [contract, revision] = tuple(row[identity], 2)
    id(contract)
    integer(revision)
    unique(revisions, JSON.stringify([contract, revision]))
    const published = instant(row[stamp], forward)
    const effect = actions.get(row[action])
    requireValid(effect, 'action')
    const common = {contract, revision, published, effect}
    if (effect === 'VOID') {
      requireValid(![target, lo, hi].some(k => Object.hasOwn(row, k)), 'VOID payload')
      return common
    }
    const [item, master, market] = tuple(row[target], 3).map(id)
    unique(ids, item)
    const start = instant(row[lo], forward)
    const end = instant(row[hi], forward)
    requireValid(start < end, 'interval')
    return {...common, id: item, master, market, start, end}
  })
}

function credits(rows, variant, [owner, amounts]) {
  const teams = new Set()
  return rows.map(row => {
    const team = id(row[owner])
    unique(teams, team)
    const [a, b, c] = tuple(row[amounts], 3).map(decimal)
    const nano = variant === 'additive'
      ? a * 1000n + b * 1000000n - c
      : a - b * 1000n - c * 1000000n
    requireValid(nano >= 0n && nano % 1000000000n === 0n, 'net credits')
    return {team, credits: integer(Number(nano / 1000000000n))}
  })
}

export function normalize(data, source) {
  const [, role, variant, header, fields] = profiles.get(source.profile)
  const [root, org, snapshot, profile, complete, rows, container] = header
  const body = data[root]
  const meta = container === undefined ? body : body[container]
  requireValid(meta[org] === source.org && meta[snapshot] === source.snapshot &&
    meta[profile] === source.profile && meta[complete] === true && Array.isArray(body[rows]), 'header')
  return role === 'rights'
    ? rights(body[rows], variant, fields)
    : credits(body[rows], variant, fields)
}
