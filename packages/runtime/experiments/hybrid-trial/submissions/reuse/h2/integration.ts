import { define, derive, whole, type Rights, type Transform } from './sdk.js'
import tools from './tools.json' with { type: 'json' }

function decimal(value: unknown): bigint {
  if (typeof value !== 'string') throw Error('expected_decimal_string')
  return whole(value)
}

// Keep the original subsecond units until the SDK checks precision and range.
function midnight(value: unknown): bigint {
  if (typeof value !== 'number') throw Error('expected_epoch_number')
  const seconds = whole(value)
  if (seconds % 86_400n !== 0n) throw Error('expected_utc_midnight')
  return seconds
}

const forward: Transform = ([epoch, offset]) => {
  const elapsed = decimal(offset)
  if (elapsed >= 86_400_000_000n) throw Error('outside_forward_day')
  return midnight(epoch) * 1_000_000n + elapsed
}

const reverse: Transform = ([epoch, offset]) => {
  const remaining = decimal(offset)
  if (remaining === 0n || remaining > 86_400_000n) throw Error('outside_reverse_day')
  return midnight(epoch) * 1_000n - remaining
}

const additive: Transform = ([funding, returns, holds]) =>
  decimal(funding) * 1_000n + decimal(returns) * 1_000_000n - decimal(holds)

const deductive: Transform = ([balance, charges, reserves]) =>
  decimal(balance) - decimal(charges) * 1_000n - decimal(reserves) * 1_000_000n

function header(root: string, org: string, snapshot: string, profile: string,
                complete: string, rows: string): Rights['envelope'] {
  return {
    org: [root, org], snapshot: [root, snapshot], profile: [root, profile],
    complete: [root, complete], rows: [root, rows]
  }
}

function journal(layout: 'forward' | 'reverse', pair: string, published: string,
                 effect: string, triple: string, start: string, end: string):
                 Pick<Rights, 'fields' | 'time' | 'codes'> {
  const clock = (key: string) => derive(layout, [key, 0], [key, 1])
  return {
    time: layout === 'forward' ? 'us' : 'ms',
    codes: layout === 'forward'
      ? { ALLOW: 2, DENY: 3, VOID: 9 }
      : { ALLOW: 'P', DENY: 'N', VOID: 'X' },
    fields: {
      contract: [pair, 0], revision: [pair, 1], published: clock(published), effect,
      id: [triple, 0], master: [triple, 1], market: [triple, 2],
      start: clock(start), end: clock(end)
    }
  }
}

function balance(layout: 'additive' | 'deductive', team: string, triple: string) {
  return {
    unitsPerCredit: 1_000_000_000,
    fields: { team, credits: derive(layout, [triple, 0], [triple, 1], [triple, 2]) }
  }
}

export const integration = define(tools, [
  {
    role: 'rights', tool: 'git_show',
    ids: { '076cad3f8209': {}, c06ed378ae42: { coverage: 'omits-denials' } },
    envelope: header('book', 'tenant', 'cut', 'edition', 'closed', 'events'),
    ...journal('forward', 'ref', 'filed', 'act', 'target', 'lo', 'hi')
  },
  {
    role: 'rights', tool: 'read_text_file',
    ids: { dca0b336b697: {}, '6a091fe26e6e': { coverage: 'omits-denials' } },
    envelope: header('registry', 'group', 'asof', 'copy', 'whole', 'changes'),
    ...journal('reverse', 'doc', 'stamp', 'kind', 'asset', 'begin', 'expire')
  },
  {
    role: 'rights', tool: 'open_nodes',
    ids: { '351947789049': {}, '34bac7b63df6': { coverage: 'omits-denials' } },
    envelope: {
      org: ['archive', 'header', 'realm'], snapshot: ['archive', 'header', 'instant'],
      profile: ['archive', 'header', 'lens'], complete: ['archive', 'header', 'all'],
      rows: ['archive', 'history']
    },
    ...journal('reverse', 'caseKey', 'release', 'verdict', 'object', 'on', 'off')
  },
  {
    role: 'rights', tool: 'read_query',
    ids: { '67556f27442d': {}, '4e4fdc80e9c4': { coverage: 'omits-denials' } },
    envelope: header('audit', 'firm', 'point', 'basis', 'total', 'lines'),
    ...journal('reverse', 'pair', 'known', 'op', 'terms', 'lower', 'upper')
  },
  {
    role: 'credits', tool: 'git_show',
    ids: { '716f19e93b6a': {}, '8d0196af7217': { pool: 'telescope-A' } },
    envelope: header('cash', 'desk', 'seal', 'view', 'full', 'balances'),
    ...balance('additive', 'owner', 'lots')
  },
  {
    role: 'credits', tool: 'read_text_file',
    ids: { d2ad188365ea: {}, d1c9af8fac4a: { pool: 'telescope-A' } },
    envelope: header('balances', 'office', 'freeze', 'list', 'final', 'entries'),
    ...balance('deductive', 'crew', 'stack')
  },
  {
    role: 'credits', tool: 'open_nodes',
    ids: { '8db763517c82': {}, '44d231a78a53': { pool: 'telescope-A' } },
    envelope: header('fund', 'branch', 'mark', 'scope', 'done', 'items'),
    ...balance('additive', 'cell', 'parts')
  },
  {
    role: 'credits', tool: 'read_query',
    ids: { a23315a3f3cf: {}, '2963eb07f006': { pool: 'telescope-A' } },
    envelope: {
      org: ['settlement', 'control', 'issuer'], snapshot: ['settlement', 'control', 'token'],
      profile: ['settlement', 'control', 'plan'], complete: ['settlement', 'control', 'closed'],
      rows: ['settlement', 'accounts']
    },
    ...balance('additive', 'party', 'components')
  },
  {
    role: 'rights', tool: 'git_show',
    ids: { '30c7fc75ebca': {}, '40cb1695bae3': { coverage: 'omits-denials' } },
    envelope: header('deed', 'publisher', 'release', 'series', 'sealed', 'acts'),
    ...journal('reverse', 'instrument', 'notice', 'action', 'subject', 'opens', 'closes')
  },
  {
    role: 'credits', tool: 'open_nodes',
    ids: { ee2f0221c443: {}, '4013c742cc12': { pool: 'telescope-A' } },
    envelope: header('pool', 'entity', 'anchor', 'scenario', 'settled', 'positions'),
    ...balance('additive', 'division', 'tranches')
  }
], { forward, reverse, additive, deductive })
