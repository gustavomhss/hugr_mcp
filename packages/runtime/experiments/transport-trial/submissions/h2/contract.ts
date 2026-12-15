import { define, source, z } from './sdk.js'

const code = z.string().regex(/^[A-Za-z0-9_|:-]{1,40}$/)
const second = z.int().min(0).max(9_999_999_999)
const cents = z.int().min(0).max(9_000_000_000_000)

const input = z.strictObject({
  asOf: second,
  receipts: z.array(code).min(1).max(100).refine(list => new Set(list).size === list.length),
})

const charge = z.strictObject({
  id: code, shop: code, order: code, receipt: code, lane: code,
  paid: second, gross: cents.min(1), bps: z.int().min(0).max(10_000),
})
const revision = z.strictObject({
  id: code, shop: code, order: code, claim: code,
  rev: z.int().min(1).max(999_999), trace: code, posted: second,
  state: z.enum(['WAIT', 'ALLOW', 'DROP']), amount: cents,
})
const batch = z.strictObject({
  id: code, shop: code, lane: code, close: second, wire: code, live: z.boolean(), cap: cents,
})

const sources = {
  charges: source(
    { event: 'capture', scope: 'seller_order', fee: 'residual_bps' }, charge,
    { event: ['id'], sale: ['shop', 'order'], ticket: ['receipt'] },
  ),
  returns: source(
    { event: 'claim_revision', scope: 'seller_order_claim', clock: 'posted' }, revision,
    { event: ['id'], history: ['shop', 'order', 'claim', 'rev'], trace: ['trace'] },
  ),
  batches: source(
    { event: 'close', scope: 'seller_lane', capacity: 'net_cents' }, batch,
    { event: ['id'], closing: ['shop', 'lane', 'close'], transfer: ['wire'] },
  ),
}

const decision = z.strictObject({
  receipt: code,
  status: z.enum(['MISSING', 'UNCLOSED', 'HELD', 'ZERO', 'FULL', 'PAID']),
  charge: code.nullable(), batch: code.nullable(), returns: z.array(code), net: cents.nullable(),
})

type Charge = z.output<typeof charge>
type Revision = z.output<typeof revision>
type Decision = z.output<typeof decision>

function netCents(sale: Charge, winners: Revision[]): number | null {
  let residual = BigInt(sale.gross)
  for (const row of winners) {
    if (row.state === 'WAIT') return null
    if (row.state === 'ALLOW') residual -= BigInt(row.amount)
  }
  if (residual <= 0n) return 0
  const product = residual * BigInt(sale.bps)
  let fee = product / 10_000n
  const remainder = product % 10_000n
  if (remainder > 5_000n || (remainder === 5_000n && fee % 2n === 1n)) fee++
  return Number(residual - fee)
}

export const contract = define('market/remit@1', input, sources,
  z.strictObject({ decisions: z.array(decision) }),
  (rows, request) => {
    const requested = new Set(request.receipts)
    const selected = rows.charges
      .filter(c => requested.has(c.receipt) && c.paid <= request.asOf)
      .sort((a, b) => a.paid - b.paid || (a.receipt < b.receipt ? -1 : a.receipt > b.receipt ? 1 : 0))
      .map(sale => ({
        sale,
        history: rows.returns
          .filter(r => r.shop === sale.shop && r.order === sale.order)
          .sort((a, b) => a.posted - b.posted),
        next: 0,
        claims: new Map<string, Revision>(),
      }))
    const closes = rows.batches
      .filter(b => b.live && b.close <= request.asOf)
      .sort((a, b) => a.close - b.close)

    const latest = new Map<string, Decision>()
    for (const close of closes) {
      let remaining = close.cap
      for (const participant of selected) {
        const { sale, history, claims } = participant
        if (sale.paid > close.close) break
        if (sale.shop !== close.shop || sale.lane !== close.lane ||
            latest.get(sale.receipt)?.status === 'PAID') continue

        // Closes advance in time, but revisions can be posted out of order.
        while (participant.next < history.length && history[participant.next].posted <= close.close) {
          const row = history[participant.next++]
          const prior = claims.get(row.claim)
          if (!prior || row.rev > prior.rev) claims.set(row.claim, row)
        }
        const winners = [...claims.values()]
        const net = netCents(sale, winners)
        const status = net === null ? 'HELD' : net === 0 ? 'ZERO' : net > remaining ? 'FULL' : 'PAID'
        if (status === 'PAID' && net !== null) remaining -= net
        latest.set(sale.receipt, {
          receipt: sale.receipt, status, charge: sale.id, batch: close.id,
          returns: winners.map(r => r.id).sort(), net,
        })
      }
    }

    const decisions = request.receipts.map((receipt): Decision => {
      const attempt = latest.get(receipt)
      if (attempt) return attempt
      const found = selected.find(p => p.sale.receipt === receipt)
      return {
        receipt, status: found ? 'UNCLOSED' : 'MISSING', charge: found?.sale.id ?? null,
        batch: null, returns: [], net: null,
      }
    })
    return { decisions }
  },
)
