import {
  integer, maxTime, record, rules, tuple,
  type Batch, type Charge, type Feed, type Return
} from './contract.js'

function unsigned(value: unknown): number {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error('Expected an unsigned decimal string')
  }
  return integer(Number(value), 0, Number.MAX_SAFE_INTEGER)
}

function scale(value: unknown, divisor: number, max: number): number {
  const raw = integer(value, 0, max * divisor)
  if (raw % divisor !== 0) throw new Error('Inexact unit conversion')
  return raw / divisor
}

function decodeCharge(raw: unknown): Charge {
  const [receipt, id, sale, paid, gross, ppm] = tuple(raw, 6)
  const [lane, order, shop] = tuple(sale, 3)
  return rules.charges.parse({
    id, shop, order, receipt, lane, paid, gross, bps: scale(ppm, 100, 10_000)
  })
}

function stateFor(result: unknown): Return['state'] {
  switch (result) {
    case 'open': return 'WAIT'
    case 'credit': return 'ALLOW'
    case 'denied': return 'DROP'
    default: throw new Error('Unknown claim result')
  }
}

function decodeReturn(raw: unknown): Return {
  const { ref, change, sale, issue, at, result, cents } =
    record(raw, ['ref', 'change', 'sale', 'issue', 'at', 'result', 'cents'])
  const [order, shop] = tuple(sale, 2)
  const { code, version } = record(issue, ['code', 'version'])
  return rules.returns.parse({
    id: change, shop, order, claim: code, rev: unsigned(version), trace: ref,
    posted: scale(at, 1000, maxTime), state: stateFor(result), amount: cents
  })
}

function decodeBatch(raw: unknown): Batch {
  const [wire, millis, id, route, live, cap] = tuple(raw, 6)
  const { channel, seller } = record(route, ['channel', 'seller'])
  return rules.batches.parse({
    id, shop: seller, lane: channel, close: scale(millis, 1000, maxTime),
    wire, live, cap: unsigned(cap)
  })
}

const counter = {
  role: 'charges', tool: 'open_nodes', claims: rules.charges.claims, decode: decodeCharge
} as const
const claims = {
  role: 'returns', tool: 'read_query', claims: rules.returns.claims, decode: decodeReturn
} as const
const remit = {
  role: 'batches', tool: 'read_text_file', claims: rules.batches.claims, decode: decodeBatch
} as const

export const feeds: Feed[] = [
  { ...counter, profile: 'counter/seller-v2' },
  { ...counter, profile: 'counter/network-v2', claims: { ...counter.claims, scope: 'network_order' } },
  { ...claims, profile: 'claims/history-v4' },
  { ...claims, profile: 'claims/latest-v4', claims: { ...claims.claims, event: 'claim_snapshot' } },
  { ...remit, profile: 'remit/lane-v1' },
  { ...remit, profile: 'remit/shared-v1', claims: { ...remit.claims, scope: 'seller' } }
]
