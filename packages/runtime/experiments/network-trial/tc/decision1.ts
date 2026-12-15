import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,24}$/)
const serials = z.array(z.int().min(1).max(1000))
export const output = z.strictObject({
  decisions: z.array(z.union([
    z.strictObject({ order: id, lot: id, serials: serials.min(1).max(50) }),
    z.strictObject({ order: id, lot: z.literal('-'), serials: serials.length(0) }),
  ])),
})

type Order = Rows['retirementOrders'][number]
type Lot = { lot: string, plant: string, vintage: number, units: number[] }
const ascii = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const site = (row: { plant: string, vintage: number }) => JSON.stringify([row.plant, row.vintage])

function snapshot<R extends { stamp: number }>(rows: R[], at: number, key: (row: R) => string): R[] {
  const latest = new Map<string, R>()
  for (const row of rows) {
    if (row.stamp > at) continue
    const k = key(row)
    const old = latest.get(k)
    if (!old || old.stamp < row.stamp) latest.set(k, row)
  }
  return [...latest.values()]
}

function inventory(data: Rows, at: number): Lot[] {
  const meters = new Map<string, { limit: number, taken: Set<number> }>()
  for (const row of snapshot(data.meterReads, at, site)) {
    if (row.state === 'verified') meters.set(site(row), { limit: Math.floor(row.kwh / 1000), taken: new Set() })
  }
  const lots: Lot[] = []
  const rows = snapshot(data.certLots, at, row => row.lot)
  rows.sort((a, b) => ascii(a.lot, b.lot))
  for (const row of rows) {
    const meter = meters.get(site(row))
    if (!meter || row.state !== 'valid' || row.expires <= at) continue
    const units: number[] = []
    const end = Math.min(meter.limit, row.first + row.count - 1)
    for (let n = row.first; n <= end; n++) {
      if (meter.taken.has(n)) continue
      meter.taken.add(n)
      units.push(n)
    }
    if (units.length) lots.push({ lot: row.lot, plant: row.plant, vintage: row.vintage, units })
  }
  return lots
}

type Pick = { order: Order, lot: Lot, previous: Pick | undefined }
type Plan = { free: number[], value: number, filled: number, mwh: number, tail?: Pick }

function better(a: Plan, b: Plan): boolean {
  return (a.value - b.value || a.filled - b.filled || a.mwh - b.mwh) > 0
}

function assign(orders: Order[], lots: Lot[], chosen: Map<Order, Lot>): void {
  // Within a vintage, lots of the same plant and capacity offer identical future scores.
  const groups = new Map<string, number[]>()
  for (const [i, lot] of lots.entries()) {
    const group = groups.get(lot.plant) ?? []
    group.push(i)
    groups.set(lot.plant, group)
  }
  const initial: Plan = { free: lots.map(lot => lot.units.length), value: 0, filled: 0, mwh: 0 }
  let frontier = [initial]
  for (const order of orders) {
    const next = new Map<string, Plan>()
    function retain(plan: Plan) {
      const key = JSON.stringify(Array.from(groups.values(), indices =>
        indices.map(i => plan.free[i]!).sort((a, b) => a - b)))
      const other = next.get(key)
      if (other && !better(plan, other)) return
      // Preserve lexical traversal order even when a later prefix has a better score.
      next.delete(key)
      next.set(key, plan)
    }
    for (const plan of frontier) {
      for (const [i, lot] of lots.entries()) {
        if (order.plant !== '*' && order.plant !== lot.plant) continue
        const available = plan.free[i]!
        if (available < order.qty) continue
        const free = plan.free.slice()
        free[i] = available - order.qty
        retain({
          free,
          value: plan.value + order.qty * order.weight,
          filled: plan.filled + 1,
          mwh: plan.mwh + order.qty,
          tail: { order, lot, previous: plan.tail },
        })
      }
      retain(plan) // Deferral follows every actual lot ID.
    }
    frontier = [...next.values()]
  }
  const best = frontier.reduce((a, b) => better(b, a) ? b : a)
  for (let pick = best.tail; pick; pick = pick.previous) chosen.set(pick.order, pick.lot)
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const { at } = input
  const orders = snapshot(data.retirementOrders, at, row => JSON.stringify([row.buyer, row.ticket]))
    .filter(row => row.state === 'open' && row.due <= at)
    .sort((a, b) => a.due - b.due || b.weight - a.weight || ascii(a.buyer, b.buyer) || ascii(a.ticket, b.ticket))
  const lots = inventory(data, at)
  const chosen = new Map<Order, Lot>()
  // Independent queues have additive scores and preserve their relative tie-break order.
  const shared = new Set(orders.filter(o => o.plant === '*').map(o => o.vintage))
  const pool = (row: Order | Lot) => shared.has(row.vintage) ? String(row.vintage) : site(row)
  const queues = new Map<string, Order[]>()
  for (const order of orders) {
    const k = pool(order)
    const queue = queues.get(k) ?? []
    queue.push(order)
    queues.set(k, queue)
  }
  for (const [k, queue] of queues) assign(queue, lots.filter(lot => pool(lot) === k), chosen)
  return {
    decisions: orders.map(row => {
      const lot = chosen.get(row)
      return { order: row.event, lot: lot?.lot ?? '-', serials: lot ? lot.units.splice(0, row.qty) : [] }
    }),
  }
}
