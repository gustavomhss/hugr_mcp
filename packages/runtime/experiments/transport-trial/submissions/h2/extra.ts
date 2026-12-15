import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const { charges, returns, batches } = contract.sources
const code = charges.row.shape.id
const milliseconds = z.int().min(0).max(9_999_999_999_000).multipleOf(1_000)
const unsigned = z.string().regex(/^(?:0|[1-9][0-9]*)$/)

const counter = z.tuple([
  code, code, z.tuple([code, code, code]), charges.row.shape.paid,
  charges.row.shape.gross, z.int().min(0).max(1_000_000).multipleOf(100),
])

function charge(raw: unknown): z.input<typeof charges.row> {
  const [receipt, id, [lane, order, shop], paid, gross, ppm] = counter.parse(raw)
  return { id, shop, order, receipt, lane, paid, gross, bps: ppm / 100 }
}

const history = z.strictObject({
  ref: code,
  change: code,
  sale: z.tuple([code, code]),
  issue: z.strictObject({ code, version: unsigned.max(6) }),
  at: milliseconds,
  result: z.enum(['open', 'credit', 'denied']),
  cents: returns.row.shape.amount,
})
const states = { open: 'WAIT', credit: 'ALLOW', denied: 'DROP' } as const

function revision(raw: unknown): z.input<typeof returns.row> {
  const { ref, change, sale: [order, shop], issue, at, result, cents } = history.parse(raw)
  return {
    id: change, shop, order, claim: issue.code,
    rev: returns.row.shape.rev.parse(Number(issue.version)), trace: ref,
    posted: at / 1_000, state: states[result], amount: cents,
  }
}

const remit = z.tuple([
  code, milliseconds, code, z.strictObject({ channel: code, seller: code }),
  batches.row.shape.live, unsigned.max(13),
])

function batch(raw: unknown): z.input<typeof batches.row> {
  const [wire, time, id, { channel, seller }, live, cap] = remit.parse(raw)
  return {
    id, shop: seller, lane: channel, close: time / 1_000, wire, live,
    cap: batches.row.shape.cap.parse(Number(cap)),
  }
}

export const feeds = [
  ...provider(contract, 'charges', 'open_nodes', 'counter/seller-v2',
    { 'counter/network-v2': { scope: 'network_order' } }, charge),
  ...provider(contract, 'returns', 'read_query', 'claims/history-v4',
    { 'claims/latest-v4': { event: 'claim_snapshot' } }, revision),
  ...provider(contract, 'batches', 'read_text_file', 'remit/lane-v1',
    { 'remit/shared-v1': { scope: 'seller' } }, batch),
]
