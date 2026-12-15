import {
  bool, claims, id, integer, object, oneOf, tuple,
  type Feed, type Order, type Route, type Slot
} from './contract.js'

function decimal(value: unknown): number {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error('Expected unsigned decimal string without padding')
  }
  return integer(Number(value))
}

function wholeUnits(value: unknown, divisor: number): number {
  const n = integer(value)
  if (n % divisor !== 0) throw new Error('Inexact unit conversion')
  return n / divisor
}

function decodeOrder(raw: unknown): Order {
  const v = object(raw, 'log', 'work', 'bounds', 'class', 'released')
  const [event, tick, ref] = tuple(v.log, 3)
  const [part, job, site] = tuple(v.work, 3)
  const bounds = object(v.bounds, 'from', 'through')
  return {
    event: id(event), site: id(site), job: id(job), tick: integer(tick), ref: id(ref),
    part: id(part), ready: wholeUnits(bounds.from, 60), due: wholeUnits(bounds.through, 60),
    tier: oneOf(v.class, 'R+', 'R') === 'R+' ? 'rush' : 'normal',
    state: bool(v.released) ? 'live' : 'void'
  }
}

function decodeRoute(raw: unknown): Route {
  const v = object(raw, 'row', 'trace', 'match', 'ms', 'rank')
  const [ref, tick] = tuple(v.trace, 2)
  const match = object(v.match, 'tool', 'item', 'works')
  const rank = integer(v.rank, 0, 2)
  return {
    event: id(v.row), site: id(match.works), part: id(match.item), model: id(match.tool),
    tick: decimal(tick), ref: id(ref), seconds: wholeUnits(v.ms, 1000),
    mode: rank === 1 ? 'main' : rank === 2 ? 'alt' : 'off'
  }
}

function decodeSlot(raw: unknown): Slot {
  const v = object(raw, 'key', 'event', 'rev', 'period', 'config')
  const [site, slot, press] = tuple(v.key, 3)
  const [ref, event] = tuple(v.event, 2)
  const [close, open] = tuple(v.period, 2)
  const config = object(v.config, 'family', 'percent', 'availability')
  return {
    event: id(event), site: id(site), press: id(press), slot: id(slot), tick: integer(v.rev),
    ref: id(ref), model: id(config.family), open: integer(open), close: integer(close),
    speed: decimal(config.percent),
    state: oneOf(config.availability, 'Y', 'N') === 'Y' ? 'free' : 'hold'
  }
}

export const feeds: Feed[] = [
  { profile: 'maple3', tool: 'open_nodes', claims: claims.orders, decode: decodeOrder },
  { profile: 'maple7', tool: 'open_nodes', claims: { ...claims.orders, history: 'live_only' }, decode: decodeOrder },
  { profile: 'tide8', tool: 'read_query', claims: claims.routes, decode: decodeRoute },
  { profile: 'tide1', tool: 'read_query', claims: { ...claims.routes, duration: 'elapsed_seconds' }, decode: decodeRoute },
  { profile: 'stone4', tool: 'read_text_file', claims: claims.slots, decode: decodeSlot },
  { profile: 'stone9', tool: 'read_text_file', claims: { ...claims.slots, scope: 'global_press_slot' }, decode: decodeSlot }
]
