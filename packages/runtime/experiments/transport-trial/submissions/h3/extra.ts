import {contract} from './contract.js'
import {provider, z} from './sdk.js'

const text = z.string()
const decimal = text.regex(/^(0|[1-9][0-9]*)$/)
const wholeMinutes = z.int().multipleOf(60)

const maple = z.strictObject({
  log: z.tuple([text, z.int(), text]),
  work: z.tuple([text, text, text]),
  bounds: z.strictObject({from: wholeMinutes, through: wholeMinutes}),
  class: z.enum(['R+', 'R']),
  released: z.boolean(),
})

function decodeOrder(raw: unknown): z.input<typeof contract.sources.orders.row> {
  const {log: [event, tick, ref], work: [part, job, site], bounds, class: tier, released} = maple.parse(raw)
  return {
    event, site, job, tick, ref, part, ready: bounds.from / 60, due: bounds.through / 60,
    tier: tier === 'R+' ? 'rush' : 'normal', state: released ? 'live' : 'void',
  }
}

const tide = z.strictObject({
  row: text,
  trace: z.tuple([text, decimal]),
  match: z.strictObject({tool: text, item: text, works: text}),
  ms: z.int().multipleOf(1000),
  rank: z.literal([0, 1, 2]),
})

function decodeRoute(raw: unknown): z.input<typeof contract.sources.routes.row> {
  const {row, trace: [ref, tick], match, ms, rank} = tide.parse(raw)
  return {
    event: row, site: match.works, part: match.item, model: match.tool,
    tick: Number(tick), ref, seconds: ms / 1000,
    mode: rank === 1 ? 'main' : rank === 2 ? 'alt' : 'off',
  }
}

const stone = z.strictObject({
  key: z.tuple([text, text, text]),
  event: z.tuple([text, text]),
  rev: z.int(),
  period: z.tuple([z.int(), z.int()]),
  config: z.strictObject({family: text, percent: decimal, availability: z.enum(['Y', 'N'])}),
})

function decodeSlot(raw: unknown): z.input<typeof contract.sources.slots.row> {
  const {key: [site, slot, press], event: [ref, event], rev, period: [close, open], config} = stone.parse(raw)
  return {
    event, site, press, slot, tick: rev, ref, model: config.family, open, close,
    speed: Number(config.percent), state: config.availability === 'Y' ? 'free' : 'hold',
  }
}

export const feeds = [
  ...provider(contract, 'orders', 'open_nodes', 'maple3', {maple7: {history: 'live_only'}}, decodeOrder),
  ...provider(contract, 'routes', 'read_query', 'tide8', {tide1: {duration: 'elapsed_seconds'}}, decodeRoute),
  ...provider(contract, 'slots', 'read_text_file', 'stone4', {stone9: {scope: 'global_press_slot'}}, decodeSlot),
]
