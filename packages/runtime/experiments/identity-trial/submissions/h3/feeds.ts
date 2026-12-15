import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const text = z.string()
const minute = z.int().nonnegative()
const quay = z.strictObject({
  refs: z.tuple([text, text]),
  point: z.strictObject({ grid: text, port: text }),
  minutes: z.tuple([minute, minute]),
  flag: z.enum(['A', 'E', 'V']),
  energy: text.regex(/^(0|[1-9][0-9]*) (mWh|Wh)$/),
})
const flags = { A: 'actual', E: 'estimate', V: 'void' } as const

function decodeQuay(raw: unknown): z.input<typeof contract.sources.meters.row> {
  const { refs: [event, audit], point, minutes: [start, posted], flag, energy } = quay.parse(raw)
  const amount = Number(energy.slice(0, energy.indexOf(' ')))
  const unit = energy.endsWith(' mWh') ? 'mWh' : 'Wh'
  return { event, audit, ...point, start, posted, state: flags[flag], amount, unit }
}

const auction = z.tuple([
  text, text, z.tuple([text, text, text]), minute, z.boolean(), z.tuple([minute, minute]),
  z.strictObject({
    micros: z.int().nonnegative(),
    per: z.enum(['kWh', 'MWh']),
    limit: z.int().nonnegative(),
  }),
])

function decodeAuction(raw: unknown): z.input<typeof contract.sources.offers.row> {
  const [event, audit, [port, grid, plan], posted, live, [from, to], terms] = auction.parse(raw)
  return {
    event, audit, grid, port, plan, posted, state: live ? 'live' : 'withdrawn',
    from, to, rate: terms.micros, basis: terms.per, cap: terms.limit,
  }
}

export const feeds = [
  ...provider(contract, 'meters', 'read_text_file', 'quay-log-v3',
    { 'pier-log-v3': { interval: 'end' } }, decodeQuay),
  ...provider(contract, 'offers', 'git_show', 'auction-book-2',
    { 'auction-book-4': { quota: 'day' } }, decodeAuction),
]
