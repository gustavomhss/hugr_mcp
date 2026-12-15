import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const { charges, returns, batches } = contract.sources
const dollars = z.string().regex(/^(?:0|[1-9][0-9]{0,10})\.[0-9]{2}$/)

function toCents(value: string): number {
  // At most 13 digits after removing the point, well within the safe integer range.
  return Number(value.replace('.', ''))
}

const capture = z.strictObject({
  event: charges.row.shape.id,
  merchant: z.strictObject({ code: charges.row.shape.shop, sale: charges.row.shape.order }),
  ticket: charges.row.shape.receipt,
  route: charges.row.shape.lane,
  paidMs: z.int().min(0).multipleOf(1000),
  dollars,
  rate: charges.row.shape.bps,
})

function decodeCapture(raw: unknown): z.input<typeof charges.row> {
  const row = capture.parse(raw)
  return {
    id: row.event, shop: row.merchant.code, order: row.merchant.sale, receipt: row.ticket,
    lane: row.route, paid: row.paidMs / 1000, gross: toCents(row.dollars), bps: row.rate,
  }
}

const fields = returns.row.shape
const review = z.tuple([
  fields.id, fields.trace, z.tuple([fields.shop, fields.order, fields.claim]),
  fields.rev, fields.posted, z.literal([1, 2, 3]), z.int().max(0),
])
const states = { 1: 'WAIT', 2: 'ALLOW', 3: 'DROP' } as const

function decodeReview(raw: unknown): z.input<typeof returns.row> {
  const [id, trace, [shop, order, claim], rev, posted, state, ledger] = review.parse(raw)
  return {
    id, shop, order, claim, rev, trace, posted, state: states[state],
    amount: ledger === 0 ? 0 : -ledger,
  }
}

const bank = z.strictObject({
  node: batches.row.shape.id,
  edge: z.tuple([batches.row.shape.shop, batches.row.shape.lane]),
  transfer: batches.row.shape.wire, second: batches.row.shape.close,
  mode: z.enum(['RUN', 'VOID']), room: dollars,
})

function decodeBank(raw: unknown): z.input<typeof batches.row> {
  const row = bank.parse(raw)
  const [shop, lane] = row.edge
  return {
    id: row.node, shop, lane, close: row.second, wire: row.transfer,
    live: row.mode === 'RUN', cap: toCents(row.room),
  }
}

export const feeds = [
  ...provider(contract, 'charges', 'read_text_file', 'store/captures-v3',
    { 'store/original-v3': { fee: 'gross_bps' } }, decodeCapture),
  ...provider(contract, 'returns', 'git_show', 'review/posted-v1',
    { 'review/opened-v1': { clock: 'opened' } }, decodeReview),
  ...provider(contract, 'batches', 'open_nodes', 'bank/room-v2',
    { 'bank/sales-v2': { capacity: 'gross_cents' } }, decodeBank),
]
