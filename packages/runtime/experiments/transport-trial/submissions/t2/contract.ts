export const contractId = 'market/remit@1'
export const roles = ['charges', 'returns', 'batches'] as const
export type Role = typeof roles[number]
export type Claims = Readonly<Record<string, string>>

export interface Charge {
  id: string
  shop: string
  order: string
  receipt: string
  lane: string
  paid: number
  gross: number
  bps: number
}
export interface Return {
  id: string
  shop: string
  order: string
  claim: string
  rev: number
  trace: string
  posted: number
  state: 'WAIT' | 'ALLOW' | 'DROP'
  amount: number
}
export interface Batch {
  id: string
  shop: string
  lane: string
  close: number
  wire: string
  live: boolean
  cap: number
}
export interface Sources {
  charges: Charge[]
  returns: Return[]
  batches: Batch[]
}

/**
 * In extra.ts import types and helpers from './contract.js' and export
 *   export const feeds: Feed[] = [
 *     { role: 'charges', profile: '...', tool: 'read_query',
 *       claims: rules.charges.claims, decode: decodeCharge },
 *   ]
 * Include each profile separately, also those with different claims. For
 * those, spread the role claims and override the differing fields. A pure
 * decoder such as decodeCharge(raw: unknown): Charge checks the exact wire
 * shape and encoding and returns one canonical record or throws. The host
 * combines arrays. The adapter checks canonical limits and independent keys.
 */
export type Feed = {
  [R in Role]: {
    role: R
    profile: string
    tool: 'read_text_file' | 'git_show' | 'open_nodes' | 'read_query'
    claims: Claims
    decode: (raw: unknown) => Sources[R][number]
  }
}[Role]

export function record(value: unknown, fields: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== fields.length ||
      !fields.every(field => Object.prototype.hasOwnProperty.call(value, field))) {
    throw new Error('Unexpected object shape')
  }
  return value as Record<string, unknown>
}

export function tuple(value: unknown, length: number): unknown[] {
  if (!Array.isArray(value) || value.length !== length) throw new Error('Invalid tuple')
  return value
}

export function code(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_|:-]{1,40}$/.test(value)) {
    throw new Error('Invalid code')
  }
  return value
}

export function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error('Invalid integer')
  }
  return value
}

export const maxTime = 9_999_999_999
export const maxCents = 9_000_000_000_000

export interface Input { asOf: number, receipts: string[] }

export function parseInput(value: unknown): Input {
  const { asOf, receipts } = record(value, ['asOf', 'receipts'])
  if (!Array.isArray(receipts) || receipts.length < 1 || receipts.length > 100) {
    throw new Error('Invalid receipt list')
  }
  const codes = Array.from(receipts, code)
  if (new Set(codes).size !== codes.length) throw new Error('Duplicate receipt')
  return { asOf: integer(asOf, 0, maxTime), receipts: codes }
}

export interface Rule<T> {
  claims: Claims
  parse(value: unknown): T
  keys(row: T): (string | number)[][]
}

export const rules: { [R in Role]: Rule<Sources[R][number]> } = {
  charges: {
    claims: { event: 'capture', scope: 'seller_order', fee: 'residual_bps' },
    parse(value): Charge {
      const r = record(value, ['id', 'shop', 'order', 'receipt', 'lane', 'paid', 'gross', 'bps'])
      return {
        id: code(r.id), shop: code(r.shop), order: code(r.order), receipt: code(r.receipt),
        lane: code(r.lane), paid: integer(r.paid, 0, maxTime),
        gross: integer(r.gross, 1, maxCents), bps: integer(r.bps, 0, 10_000)
      }
    },
    keys: r => [[r.id], [r.shop, r.order], [r.receipt]]
  },
  returns: {
    claims: { event: 'claim_revision', scope: 'seller_order_claim', clock: 'posted' },
    parse(value): Return {
      const r = record(value, ['id', 'shop', 'order', 'claim', 'rev', 'trace', 'posted', 'state', 'amount'])
      if (r.state !== 'WAIT' && r.state !== 'ALLOW' && r.state !== 'DROP') {
        throw new Error('Invalid return state')
      }
      return {
        id: code(r.id), shop: code(r.shop), order: code(r.order), claim: code(r.claim),
        rev: integer(r.rev, 1, 999_999), trace: code(r.trace), posted: integer(r.posted, 0, maxTime),
        state: r.state, amount: integer(r.amount, 0, maxCents)
      }
    },
    keys: r => [[r.id], [r.shop, r.order, r.claim, r.rev], [r.trace]]
  },
  batches: {
    claims: { event: 'close', scope: 'seller_lane', capacity: 'net_cents' },
    parse(value): Batch {
      const r = record(value, ['id', 'shop', 'lane', 'close', 'wire', 'live', 'cap'])
      if (typeof r.live !== 'boolean') throw new Error('Invalid live flag')
      return {
        id: code(r.id), shop: code(r.shop), lane: code(r.lane), close: integer(r.close, 0, maxTime),
        wire: code(r.wire), live: r.live, cap: integer(r.cap, 0, maxCents)
      }
    },
    keys: r => [[r.id], [r.shop, r.lane, r.close], [r.wire]]
  }
}

export interface Decision {
  receipt: string
  status: 'MISSING' | 'UNCLOSED' | 'HELD' | 'ZERO' | 'FULL' | 'PAID'
  charge: string | null
  batch: string | null
  returns: string[]
  net: number | null
}

function computeNet(charge: Charge, winners: Return[]): number | null {
  let residual = BigInt(charge.gross)
  for (const winner of winners) {
    if (winner.state === 'WAIT') return null
    if (winner.state === 'ALLOW') residual -= BigInt(winner.amount)
  }
  if (residual <= 0n) return 0
  const product = residual * BigInt(charge.bps)
  const remainder = product % 10_000n
  let fee = product / 10_000n
  if (remainder > 5_000n || (remainder === 5_000n && fee % 2n === 1n)) fee++
  return Number(residual - fee)
}

export function decide(input: Input, sources: Sources): { decisions: Decision[] } {
  const byReceipt = new Map(sources.charges.map(row => [row.receipt, row] as const))
  const decisions: Decision[] = input.receipts.map(receipt => ({
    receipt, status: 'MISSING', charge: null, batch: null, returns: [], net: null
  }))
  const pending = decisions.flatMap(decision => {
    const charge = byReceipt.get(decision.receipt)
    if (!charge || charge.paid > input.asOf) return []
    decision.status = 'UNCLOSED'
    decision.charge = charge.id
    const revisions = sources.returns.filter(r => r.shop === charge.shop && r.order === charge.order)
      .sort((a, b) => a.posted - b.posted)
    return [{ charge, decision, revisions, next: 0, latest: new Map<string, Return>() }]
  })
  pending.sort(({ charge: a }, { charge: b }) =>
    a.paid - b.paid || (a.receipt < b.receipt ? -1 : a.receipt > b.receipt ? 1 : 0))
  const batches = sources.batches.filter(b => b.live && b.close <= input.asOf)
    .sort((a, b) => a.close - b.close)
  for (const batch of batches) {
    let room = batch.cap
    for (const item of pending) {
      const { charge, decision, revisions, latest } = item
      if (charge.paid > batch.close) break
      if (decision.status === 'PAID' || charge.shop !== batch.shop || charge.lane !== batch.lane) continue

      // Closes advance monotonically. Late posts of smaller revisions change nothing.
      while (item.next < revisions.length && revisions[item.next]!.posted <= batch.close) {
        const row = revisions[item.next++]!
        if (row.rev > (latest.get(row.claim)?.rev ?? 0)) latest.set(row.claim, row)
      }
      const winners = [...latest.values()]
      const net = computeNet(charge, winners)
      decision.batch = batch.id
      decision.returns = winners.map(r => r.id).sort()
      decision.net = net
      if (net === null) decision.status = 'HELD'
      else if (net === 0) decision.status = 'ZERO'
      else if (net > room) decision.status = 'FULL'
      else {
        decision.status = 'PAID'
        room -= net
      }
    }
  }
  return { decisions }
}
