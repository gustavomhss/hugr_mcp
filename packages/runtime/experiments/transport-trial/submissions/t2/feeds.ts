import {
  type Batch, type Charge, type Feed, type Return,
  code, integer, maxCents, maxTime, record, rules, tuple
} from './contract.js'

function dollars(value: unknown): number {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,10})\.[0-9]{2}$/.test(value)) {
    throw new Error('Invalid dollar amount')
  }
  return integer(Number(value.replace('.', '')), 0, maxCents)
}

function decodeCharge(raw: unknown): Charge {
  const row = record(raw, ['event', 'merchant', 'ticket', 'route', 'paidMs', 'dollars', 'rate'])
  const merchant = record(row.merchant, ['code', 'sale'])
  const ms = integer(row.paidMs, 0, maxTime * 1000)
  if (ms % 1000 !== 0) throw new Error('Fractional second')
  return {
    id: code(row.event), shop: code(merchant.code), order: code(merchant.sale),
    receipt: code(row.ticket), lane: code(row.route), paid: ms / 1000,
    gross: dollars(row.dollars), bps: integer(row.rate, 0, 10_000)
  }
}

function decodeReturn(raw: unknown): Return {
  const [id, trace, link, rev, posted, state, ledger] = tuple(raw, 7)
  const [shop, order, claim] = tuple(link, 3)
  if (state !== 1 && state !== 2 && state !== 3) throw new Error('Invalid state code')
  return {
    id: code(id), shop: code(shop), order: code(order), claim: code(claim),
    rev: integer(rev, 1, 999_999), trace: code(trace), posted: integer(posted, 0, maxTime),
    state: state === 1 ? 'WAIT' : state === 2 ? 'ALLOW' : 'DROP',
    amount: Math.abs(integer(ledger, -maxCents, 0))
  }
}

function decodeBatch(raw: unknown): Batch {
  const row = record(raw, ['node', 'edge', 'transfer', 'second', 'mode', 'room'])
  const [shop, lane] = tuple(row.edge, 2)
  if (row.mode !== 'RUN' && row.mode !== 'VOID') throw new Error('Invalid batch mode')
  return {
    id: code(row.node), shop: code(shop), lane: code(lane), close: integer(row.second, 0, maxTime),
    wire: code(row.transfer), live: row.mode === 'RUN', cap: dollars(row.room)
  }
}

const charges = {
  role: 'charges', tool: 'read_text_file', claims: rules.charges.claims, decode: decodeCharge
} as const
const returns = {
  role: 'returns', tool: 'git_show', claims: rules.returns.claims, decode: decodeReturn
} as const
const batches = {
  role: 'batches', tool: 'open_nodes', claims: rules.batches.claims, decode: decodeBatch
} as const

export const feeds: Feed[] = [
  { ...charges, profile: 'store/captures-v3' },
  { ...charges, profile: 'store/original-v3', claims: { ...charges.claims, fee: 'gross_bps' } },
  { ...returns, profile: 'review/posted-v1' },
  { ...returns, profile: 'review/opened-v1', claims: { ...returns.claims, clock: 'opened' } },
  { ...batches, profile: 'bank/room-v2' },
  { ...batches, profile: 'bank/sales-v2', claims: { ...batches.claims, capacity: 'gross_cents' } }
]
