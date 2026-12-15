import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,24}$/)
export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    order: id,
    lot: id,
    serials: z.array(z.int().min(1).max(1000)).max(50),
  })),
})

type Order = Rows['retirementOrders'][number]
type Stock = { lot: string, plant: string, vintage: number, serials: number[] }

function ascii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function group<T, K>(rows: T[], key: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const row of rows) {
    const k = key(row)
    const bucket = groups.get(k)
    if (bucket) bucket.push(row)
    else groups.set(k, [row])
  }
  return groups
}

function latest<T extends { stamp: number }>(
  rows: T[], at: number, first: (r: T) => string, second: (r: T) => string | number = () => 0,
): T[] {
  const result: T[] = []
  for (const bucket of group(rows, first).values()) {
    const current = new Map<string | number, T>()
    for (const row of bucket) {
      if (row.stamp > at) continue
      const key = second(row)
      const old = current.get(key)
      if (!old || old.stamp < row.stamp) current.set(key, row)
    }
    for (const row of current.values()) result.push(row)
  }
  return result
}

function inventory(data: Rows, at: number): Stock[] {
  const meters = latest(data.meterReads, at, r => r.plant, r => r.vintage)
  const supported = new Map<string, Map<number, Uint8Array>>()
  for (const m of meters) {
    if (m.state !== 'verified') continue
    const vintages = supported.get(m.plant) ?? new Map<number, Uint8Array>()
    vintages.set(m.vintage, new Uint8Array(Math.floor(m.kwh / 1000) + 1))
    supported.set(m.plant, vintages)
  }

  const stock: Stock[] = []
  const lots = latest(data.certLots, at, r => r.lot).sort((a, b) => ascii(a.lot, b.lot))
  for (const lot of lots) {
    if (lot.state !== 'valid' || lot.expires <= at) continue
    const claimed = supported.get(lot.plant)?.get(lot.vintage)
    if (!claimed) continue
    const serials: number[] = []
    for (let s = lot.first; s < lot.first + lot.count && s < claimed.length; s++) {
      if (claimed[s]) continue
      claimed[s] = 1
      serials.push(s)
    }
    if (serials.length) stock.push({ lot: lot.lot, plant: lot.plant, vintage: lot.vintage, serials })
  }
  return stock
}

type Plan = {
  remaining: number[]
  value: number
  filled: number
  mwh: number
  previous?: Plan
  choice?: Stock
}

function better(a: Plan, b: Plan): boolean {
  return (a.value - b.value || a.filled - b.filled || a.mwh - b.mwh) > 0
}

// Each call handles one vintage. Lots with the same plant and remaining
// capacity are interchangeable for the attainable scores of later orders.
function assign(queue: Order[], stock: Stock[], winners: Map<Order, Stock>): void {
  if (!stock.length) return
  // If first-fit serves everyone, it already maximizes all three scores
  // and picks the earliest possible ID at every position.
  const available = stock.map(lot => lot.serials.length)
  const greedy: Stock[] = []
  for (const order of queue) {
    const i = stock.findIndex((lot, index) =>
      (order.plant === '*' || order.plant === lot.plant) && available[index]! >= order.qty)
    if (i < 0) break
    available[i] = available[i]! - order.qty
    greedy.push(stock[i]!)
  }
  if (greedy.length === queue.length) {
    queue.forEach((order, i) => winners.set(order, greedy[i]!))
    return
  }
  const wildcardOnly = queue.every(order => order.plant === '*')
  const classes = [...group(stock.map((_, i) => i), i => wildcardOnly ? '*' : stock[i]!.plant).values()]
  const signature = (plan: Plan) => JSON.stringify(classes.map(indices =>
    indices.map(i => plan.remaining[i]!).sort((a, b) => a - b),
  ))
  const initial: Plan = { remaining: stock.map(s => s.serials.length), value: 0, filled: 0, mwh: 0 }
  let frontier = new Map([[signature(initial), initial]])
  for (const order of queue) {
    const next = new Map<string, Plan>()
    const keep = (plan: Plan) => {
      const key = signature(plan)
      const old = next.get(key)
      if (old && !better(plan, old)) return
      // Traverse prefixes in lexical order, retaining the first equal score.
      // A strictly better replacement belongs at its new traversal position.
      next.delete(key)
      next.set(key, plan)
    }
    for (const prefix of frontier.values()) {
      for (const [i, lot] of stock.entries()) {
        if (order.plant !== '*' && lot.plant !== order.plant) continue
        if (prefix.remaining[i]! < order.qty) continue
        const remaining = prefix.remaining.slice()
        remaining[i] = remaining[i]! - order.qty
        keep({
          remaining, previous: prefix, choice: lot,
          value: prefix.value + order.qty * order.weight,
          filled: prefix.filled + 1,
          mwh: prefix.mwh + order.qty,
        })
      }
      keep({ remaining: prefix.remaining, previous: prefix,
        value: prefix.value, filled: prefix.filled, mwh: prefix.mwh })
    }
    frontier = next
  }
  let best: Plan | undefined
  for (const plan of frontier.values()) {
    if (!best || better(plan, best)) best = plan
  }
  for (let i = queue.length - 1; i >= 0 && best; i--) {
    if (best.choice) winners.set(queue[i]!, best.choice)
    best = best.previous
  }
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const queue = latest(data.retirementOrders, input.at, r => r.buyer, r => r.ticket)
    .filter(r => r.state === 'open' && r.due <= input.at)
    .sort((a, b) => a.due - b.due || b.weight - a.weight ||
      ascii(a.buyer, b.buyer) || ascii(a.ticket, b.ticket))
  const stock = group(inventory(data, input.at), lot => lot.vintage)
  const winners = new Map<Order, Stock>()
  for (const [vintage, orders] of group(queue, order => order.vintage)) {
    const lots = stock.get(vintage) ?? []
    if (orders.some(order => order.plant === '*')) {
      assign(orders, lots, winners)
    } else {
      const byPlant = group(lots, lot => lot.plant)
      for (const [plant, local] of group(orders, order => order.plant)) {
        assign(local, byPlant.get(plant) ?? [], winners)
      }
    }
  }
  return { decisions: queue.map(order => {
    const lot = winners.get(order)
    return { order: order.event, lot: lot?.lot ?? '-', serials: lot?.serials.splice(0, order.qty) ?? [] }
  }) }
}
