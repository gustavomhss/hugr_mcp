import { z } from 'zod'
import type { Rows } from './contract.js'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,24}$/)
export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    buyer: id,
    requested: z.int().min(1),
    served: z.int().min(0),
    last: z.int().min(0),
    orders: z.array(z.tuple([id, z.int().min(0).max(50)])).min(1),
  })),
})

type Order = Rows['retirementOrders'][number]
type Lot = Rows['certLots'][number]
type Unit = { owner: Lot, serial: number }
type Buyer = {
  buyer: string
  requested: number
  served: number
  last: number
  orders: { row: Order, allocated: number }[]
}

function ascii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function snapshot<R extends { stamp: number }, K, L>(
  rows: R[], at: number, first: (row: R) => K, second: (row: R) => L,
): Map<K, Map<L, R>> {
  const result = new Map<K, Map<L, R>>()
  for (const row of rows) {
    if (row.stamp > at) continue
    const key = first(row)
    const group = result.get(key) ?? new Map<L, R>()
    const subkey = second(row)
    const previous = group.get(subkey)
    if (!previous || previous.stamp < row.stamp) group.set(subkey, row)
    result.set(key, group)
  }
  return result
}

function unitOrder(a: Unit, b: Unit): number {
  return a.owner.expires - b.owner.expires ||
    ascii(a.owner.lot, b.owner.lot) || a.serial - b.serial
}

function inventory(data: Rows, at: number): Map<number, Map<string, Unit[]>> {
  const meters = snapshot(data.meterReads, at, r => r.vintage, r => r.plant)
  const lots = new Map<string, Lot>()
  for (const row of data.certLots) {
    const prior = lots.get(row.lot)
    if (row.stamp <= at && (!prior || prior.stamp < row.stamp)) lots.set(row.lot, row)
  }
  const claims = new Map<number, Map<string, Map<number, Unit>>>()
  for (const owner of lots.values()) {
    if (owner.state !== 'valid' || owner.expires <= at) continue
    const meter = meters.get(owner.vintage)?.get(owner.plant)
    if (meter?.state !== 'verified') continue
    const plants = claims.get(owner.vintage) ?? new Map<string, Map<number, Unit>>()
    const units = plants.get(owner.plant) ?? new Map<number, Unit>()
    const end = Math.min(Math.floor(meter.kwh / 1000), owner.first + owner.count - 1)
    for (let serial = owner.first; serial <= end; serial++) {
      const prior = units.get(serial)
      if (!prior || ascii(owner.lot, prior.owner.lot) < 0) units.set(serial, { owner, serial })
    }
    plants.set(owner.plant, units)
    claims.set(owner.vintage, plants)
  }
  const stock = new Map<number, Map<string, Unit[]>>()
  for (const [vintage, plants] of claims) {
    const pools = new Map<string, Unit[]>()
    for (const [plant, units] of plants) {
      if (units.size) pools.set(plant, [...units.values()].sort((a, b) => unitOrder(b, a)))
    }
    stock.set(vintage, pools)
  }
  return stock
}

function queue(data: Rows, at: number): Buyer[] {
  const orders = snapshot(data.retirementOrders, at, r => r.buyer, r => r.ticket)
  const buyers: Buyer[] = []
  for (const [buyer, revisions] of orders) {
    const open = [...revisions.values()].filter(r => r.state === 'open')
    if (!open.length) continue
    open.sort((a, b) => a.due - b.due || b.weight - a.weight || ascii(a.ticket, b.ticket))
    buyers.push({
      buyer, requested: open.reduce((sum, row) => sum + row.qty, 0),
      served: 0, last: 0, orders: open.map(row => ({ row, allocated: 0 })),
    })
  }
  return buyers.sort((a, b) => ascii(a.buyer, b.buyer))
}

function choosePlant(buyers: Buyer[], selected: Buyer, order: Order, pools: Map<string, Unit[]>): string {
  if (order.plant !== '*') return order.plant
  // All units in a plant pool have the same competing buyers.
  let best: Unit | undefined
  let fewest = Infinity
  for (const [plant, units] of pools) {
    const unit = units.at(-1)!
    let count = 0
    for (const buyer of buyers) {
      if (buyer !== selected && buyer.orders.some(({ row, allocated }) =>
        allocated < row.qty && row.vintage === order.vintage &&
        (row.plant === '*' || row.plant === plant))) count++
    }
    if (!best || count < fewest || (count === fewest && unitOrder(unit, best) < 0)) {
      best = unit
      fewest = count
    }
  }
  return best!.owner.plant
}

export function decide(data: Rows, input: { at: number }): z.input<typeof output> {
  const buyers = queue(data, input.at)
  const stock = inventory(data, input.at)
  let round = 0
  while (true) {
    let next: { buyer: Buyer, order: Buyer['orders'][number] } | undefined
    for (const buyer of buyers) {
      // Iteration is ASCII-ordered, so keep the incumbent on equal ratios.
      if (next && BigInt(buyer.served) * BigInt(next.buyer.requested) >=
        BigInt(next.buyer.served) * BigInt(buyer.requested)) continue
      const order = buyer.orders.find(({ row, allocated }) => {
        const pools = stock.get(row.vintage)
        return allocated < row.qty && pools !== undefined &&
          (row.plant === '*' ? pools.size > 0 : pools.has(row.plant))
      })
      if (order) next = { buyer, order }
    }
    if (!next) break
    const { buyer, order } = next
    const pools = stock.get(order.row.vintage)!
    const plant = choosePlant(buyers, buyer, order.row, pools)
    const units = pools.get(plant)!
    units.pop()
    if (!units.length) pools.delete(plant)
    order.allocated++
    buyer.served++
    buyer.last = ++round
  }
  return {
    decisions: buyers.map(({ buyer, requested, served, last, orders }) => ({
      buyer, requested, served, last,
      orders: orders.map(({ row, allocated }): [string, number] => [row.event, allocated]),
    })),
  }
}
