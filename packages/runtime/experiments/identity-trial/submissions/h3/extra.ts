import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const natural = z.int().nonnegative()
const meterRow = z.strictObject({
  key: z.string(),
  receipt: z.strictObject({ at: natural, id: z.string() }),
  link: z.tuple([z.string(), z.string()]),
  quarter: natural,
  quality: z.literal([0, 1, 2]),
  reading: z.tuple([z.literal([0, 1]), natural]),
})
const states = ['void', 'estimate', 'actual'] as const
const units = ['mWh', 'Wh'] as const

function meter(raw: unknown): z.input<typeof contract.sources.meters.row> {
  const { key, receipt, link: [port, grid], quarter, quality, reading: [code, amount] } = meterRow.parse(raw)
  return {
    event: key, audit: receipt.id, grid, port, start: quarter * 15,
    posted: receipt.at, state: states[quality], amount, unit: units[code],
  }
}

const offerRow = z.strictObject({
  ref: z.string(),
  rev: z.string(),
  net: z.string(),
  tap: z.string(),
  name: z.string(),
  received: natural,
  status: z.enum(['OPEN', 'CLOSED']),
  begin: natural,
  duration: natural,
  price: z.tuple([z.enum(['kilo', 'mega']), z.string().regex(/^(?:0|[1-9][0-9]*)$/)]),
  budget: natural,
})

function offer(raw: unknown): z.input<typeof contract.sources.offers.row> {
  const row = offerRow.parse(raw)
  const [code, rate] = row.price
  return {
    event: row.rev, audit: row.ref, grid: row.net, port: row.tap, plan: row.name,
    posted: row.received, state: row.status === 'OPEN' ? 'live' : 'withdrawn',
    from: row.begin, to: row.begin + row.duration, rate: Number(rate),
    basis: code === 'kilo' ? 'kWh' : 'MWh', cap: row.budget,
  }
}

export const feeds = [
  ...provider(contract, 'meters', 'open_nodes', 'relay-node-v8',
    { 'grid-node-v8': { clock: 'device' } }, meter),
  ...provider(contract, 'offers', 'read_query', 'tender-view-1',
    { 'tender-view-5': { history: 'current' } }, offer),
]
