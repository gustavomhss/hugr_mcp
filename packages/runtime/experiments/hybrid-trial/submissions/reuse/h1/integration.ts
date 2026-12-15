import { define, derive, whole, type Rights, type Credits } from './sdk.js'
import tools from './tools.json' with { type: 'json' }

function decimal(value: unknown) {
  if (typeof value !== 'string') throw Error('expected_decimal_string')
  return whole(value)
}

const day = 86_400n

function clock([epoch, offset]: readonly unknown[], forward: boolean) {
  if (typeof epoch !== 'number') throw Error('expected_epoch_number')
  const midnight = whole(epoch)
  const ticks = decimal(offset)
  const scale = forward ? 1_000_000n : 1_000n
  if (midnight % day !== 0n || ticks % scale !== 0n) throw Error('invalid_clock')

  // Midnight is represented by zero elapsed or a full day remaining.
  const delta = ticks / scale
  if (forward ? delta >= day : delta === 0n || delta > day || delta > midnight) {
    throw Error('offset_out_of_day')
  }
  return forward ? midnight + delta : midnight - delta
}

const micro = 1_000n
const milli = 1_000_000n

function additive([funding, returns, holds]: readonly unknown[]) {
  return decimal(funding) * micro + decimal(returns) * milli - decimal(holds)
}

function deductive([balance, charges, reserves]: readonly unknown[]) {
  return decimal(balance) - decimal(charges) * micro - decimal(reserves) * milli
}

function envelope(root: string, org: string, snapshot: string, profile: string,
                  complete: string, rows: string, header?: string): Rights['envelope'] {
  const scope = header === undefined ? [root] : [root, header]
  return {
    org: [...scope, org], snapshot: [...scope, snapshot], profile: [...scope, profile],
    complete: [...scope, complete], rows: [root, rows],
  }
}

function journal(direction: 'forward' | 'reverse', ref: string, publication: string,
                 effect: string, target: string, lo: string, hi: string):
                 Pick<Rights, 'fields' | 'time' | 'codes'> {
  const instant = (key: string) => derive(direction, [key, 0], [key, 1])
  return {
    time: 's',
    codes: direction === 'forward'
      ? { ALLOW: 2, DENY: 3, VOID: 9 }
      : { ALLOW: 'P', DENY: 'N', VOID: 'X' },
    fields: {
      contract: [ref, 0], revision: [ref, 1], published: instant(publication), effect,
      id: [target, 0], master: [target, 1], market: [target, 2],
      start: instant(lo), end: instant(hi),
    },
  }
}

function net(method: 'additive' | 'deductive', team: string, parts: string):
             Pick<Credits, 'fields' | 'unitsPerCredit'> {
  return {
    unitsPerCredit: 1_000_000_000,
    fields: { team, credits: derive(method, [parts, 0], [parts, 1], [parts, 2]) },
  }
}

const noDenials = { coverage: 'excludes-denials' }
const telescopeA = { pool: 'telescope-A' }

export const integration = define(tools, [
  {
    role: 'rights', tool: 'git_show',
    ids: { '076cad3f8209': {}, c06ed378ae42: noDenials },
    envelope: envelope('book', 'tenant', 'cut', 'edition', 'closed', 'events'),
    ...journal('forward', 'ref', 'filed', 'act', 'target', 'lo', 'hi'),
  },
  {
    role: 'rights', tool: 'read_text_file',
    ids: { dca0b336b697: {}, '6a091fe26e6e': noDenials },
    envelope: envelope('registry', 'group', 'asof', 'copy', 'whole', 'changes'),
    ...journal('reverse', 'doc', 'stamp', 'kind', 'asset', 'begin', 'expire'),
  },
  {
    role: 'rights', tool: 'open_nodes',
    ids: { '351947789049': {}, '34bac7b63df6': noDenials },
    envelope: envelope('archive', 'realm', 'instant', 'lens', 'all', 'history', 'header'),
    ...journal('reverse', 'caseKey', 'release', 'verdict', 'object', 'on', 'off'),
  },
  {
    role: 'rights', tool: 'read_query',
    ids: { '67556f27442d': {}, '4e4fdc80e9c4': noDenials },
    envelope: envelope('audit', 'firm', 'point', 'basis', 'total', 'lines'),
    ...journal('reverse', 'pair', 'known', 'op', 'terms', 'lower', 'upper'),
  },
  {
    role: 'credits', tool: 'git_show',
    ids: { '716f19e93b6a': {}, '8d0196af7217': telescopeA },
    envelope: envelope('cash', 'desk', 'seal', 'view', 'full', 'balances'),
    ...net('additive', 'owner', 'lots'),
  },
  {
    role: 'credits', tool: 'read_text_file',
    ids: { d2ad188365ea: {}, d1c9af8fac4a: telescopeA },
    envelope: envelope('balances', 'office', 'freeze', 'list', 'final', 'entries'),
    ...net('deductive', 'crew', 'stack'),
  },
  {
    role: 'credits', tool: 'open_nodes',
    ids: { '8db763517c82': {}, '44d231a78a53': telescopeA },
    envelope: envelope('fund', 'branch', 'mark', 'scope', 'done', 'items'),
    ...net('additive', 'cell', 'parts'),
  },
  {
    role: 'credits', tool: 'read_query',
    ids: { a23315a3f3cf: {}, '2963eb07f006': telescopeA },
    envelope: envelope('settlement', 'issuer', 'token', 'plan', 'closed', 'accounts', 'control'),
    ...net('additive', 'party', 'components'),
  },
  {
    role: 'rights', tool: 'git_show',
    ids: { '30c7fc75ebca': {}, '40cb1695bae3': noDenials },
    envelope: envelope('deed', 'publisher', 'release', 'series', 'sealed', 'acts'),
    ...journal('reverse', 'instrument', 'notice', 'action', 'subject', 'opens', 'closes'),
  },
  {
    role: 'credits', tool: 'open_nodes',
    ids: { ee2f0221c443: {}, '4013c742cc12': telescopeA },
    envelope: envelope('pool', 'entity', 'anchor', 'scenario', 'settled', 'positions'),
    ...net('additive', 'division', 'tranches'),
  },
], {
  forward: inputs => clock(inputs, true),
  reverse: inputs => clock(inputs, false),
  additive,
  deductive,
})
