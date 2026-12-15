import {
  bool, claims, id, integer, object, oneOf, tuple,
  type Feed, type Order, type Route, type Slot
} from './contract.js'

function decodeOrder(raw: unknown): Order {
  const row = object(raw, 'receipt', 'ticket', 'span', 'urgent', 'active')
  const [ref, event] = tuple(row.receipt, 2)
  const ticket = object(row.ticket, 'at', 'key', 'sku')
  const [site, job] = tuple(ticket.key, 2)
  const [ready, due] = tuple(row.span, 2)
  return {
    event: id(event), site: id(site), job: id(job), tick: integer(ticket.at), ref: id(ref),
    part: id(ticket.sku), ready: integer(ready), due: integer(due),
    tier: bool(row.urgent) ? 'rush' : 'normal',
    state: integer(row.active, 0, 1) === 1 ? 'live' : 'void'
  }
}

function decodeRoute(raw: unknown): Route {
  const row = object(raw, 'change', 'path', 'cycle', 'grade')
  const [ref, tick, event] = tuple(row.change, 3)
  const [site, model, part] = tuple(row.path, 3)
  const [minutes, remainder] = tuple(row.cycle, 2)
  const grade = oneOf(row.grade, 'A', 'B', 'X')
  return {
    event: id(event), site: id(site), part: id(part), model: id(model), tick: integer(tick), ref: id(ref),
    seconds: integer(minutes, 0, 1440) * 60 + integer(remainder, 0, 59),
    mode: grade === 'A' ? 'main' : grade === 'B' ? 'alt' : 'off'
  }
}

function decodeSlot(raw: unknown): Slot {
  const row = object(raw, 'stamp', 'bay', 'run', 'factor', 'blocked')
  const stamp = object(row.stamp, 'id', 'rev', 'check')
  const [press, site, model] = tuple(row.bay, 3)
  const [slot, start, length] = tuple(row.run, 3)
  const open = integer(start, 0, 1439)
  const factor = integer(row.factor, 10, 4000)
  if (factor % 10 !== 0) throw new Error('Expected integral speed percent')
  return {
    event: id(stamp.id), site: id(site), press: id(press), slot: id(slot),
    tick: integer(stamp.rev), ref: id(stamp.check), model: id(model),
    open, close: open + integer(length, 1, 1440), speed: factor / 10,
    state: bool(row.blocked) ? 'hold' : 'free'
  }
}

export const feeds: Feed[] = [
  { profile: 'loom9', tool: 'read_text_file', claims: claims.orders, decode: decodeOrder },
  { profile: 'loom6', tool: 'read_text_file', claims: { ...claims.orders, due: 'latest_start' }, decode: decodeOrder },
  { profile: 'clay2', tool: 'git_show', claims: claims.routes, decode: decodeRoute },
  { profile: 'clay7', tool: 'git_show', claims: { ...claims.routes, history: 'active_only' }, decode: decodeRoute },
  { profile: 'pike5', tool: 'open_nodes', claims: claims.slots, decode: decodeSlot },
  { profile: 'pike3', tool: 'open_nodes', claims: { ...claims.slots, speed: 'percent_derating' }, decode: decodeSlot }
]
