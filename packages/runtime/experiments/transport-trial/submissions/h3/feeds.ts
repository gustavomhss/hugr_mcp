import {contract} from './contract.js'
import {provider, z} from './sdk.js'

const text = z.string()
const integer = z.int()
const loom = z.strictObject({
  receipt: z.tuple([text, text]),
  ticket: z.strictObject({at: integer, key: z.tuple([text, text]), sku: text}),
  span: z.tuple([integer, integer]),
  urgent: z.boolean(),
  active: z.union([z.literal(0), z.literal(1)]),
})
const clay = z.strictObject({
  change: z.tuple([text, integer, text]),
  path: z.tuple([text, text, text]),
  cycle: z.tuple([integer.min(0).max(1440), integer.min(0).max(59)]),
  grade: z.enum(['A', 'B', 'X']),
})
const pike = z.strictObject({
  stamp: z.strictObject({id: text, rev: integer, check: text}),
  bay: z.tuple([text, text, text]),
  run: z.tuple([text, integer.min(0).max(1440), integer.min(1).max(1440)]),
  factor: integer.min(10).max(4000).multipleOf(10),
  blocked: z.boolean(),
})

function decodeOrder(raw: unknown): z.input<typeof contract.sources.orders.row> {
  const {receipt: [ref, event], ticket, span: [ready, due], urgent, active} = loom.parse(raw)
  const [site, job] = ticket.key
  return {
    event, site, job, tick: ticket.at, ref, part: ticket.sku, ready, due,
    tier: urgent ? 'rush' : 'normal', state: active === 1 ? 'live' : 'void',
  }
}

function decodeRoute(raw: unknown): z.input<typeof contract.sources.routes.row> {
  const {change: [ref, tick, event], path: [site, model, part], cycle, grade} = clay.parse(raw)
  return {
    event, site, part, model, tick, ref, seconds: cycle[0] * 60 + cycle[1],
    mode: grade === 'A' ? 'main' : grade === 'B' ? 'alt' : 'off',
  }
}

function decodeSlot(raw: unknown): z.input<typeof contract.sources.slots.row> {
  const {stamp, bay: [press, site, model], run: [slot, open, length], factor, blocked} = pike.parse(raw)
  return {
    event: stamp.id, site, press, slot, tick: stamp.rev, ref: stamp.check, model,
    open, close: open + length, speed: factor / 10, state: blocked ? 'hold' : 'free',
  }
}

export const feeds = [
  ...provider(contract, 'orders', 'read_text_file', 'loom9', {loom6: {due: 'latest_start'}}, decodeOrder),
  ...provider(contract, 'routes', 'git_show', 'clay2', {clay7: {history: 'active_only'}}, decodeRoute),
  ...provider(contract, 'slots', 'open_nodes', 'pike5', {pike3: {speed: 'percent_derating'}}, decodeSlot),
]
