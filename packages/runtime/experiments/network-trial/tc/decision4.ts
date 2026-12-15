import type { Rows } from './contract.js'
import { z } from 'zod'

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

type Lot = Rows['certLots'][number]
type Order = Rows['retirementOrders'][number]
type Unit = { owner: Lot, serial: number }
type Pool = {
  plant: string
  vintage: number
  units: Unit[]
  demand: Map<string, number>
}
type Ticket = { row: Order, allocated: number, pools: Pool[] }
type Buyer = {
  buyer: string
  requested: number
  served: number
  last: number
  tickets: Ticket[]
  cursor: number
}

function ascii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function snapshot<R extends { stamp: number }>(
  rows: R[], at: number, identity: (row: R) => string,
): Map<string, R> {
  const result = new Map<string, R>()
  for (const row of rows) {
    if (row.stamp > at) continue
    const key = identity(row)
    const previous = result.get(key)
    if (!previous || previous.stamp < row.stamp) result.set(key, row)
  }
  return result
}

function scope(row: { plant: string, vintage: number }): string {
  return JSON.stringify([row.plant, row.vintage])
}

function unitOrder(a: Unit, b: Unit): number {
  return a.owner.expires - b.owner.expires ||
    ascii(a.owner.lot, b.owner.lot) || a.serial - b.serial
}

function supply(data: Rows, at: number): Pool[] {
  const meters = snapshot(data.meterReads, at, scope)
  const lots = snapshot(data.certLots, at, row => row.lot)
  const claims = new Map<string, Map<number, Unit>>()
  for (const owner of lots.values()) {
    if (owner.state !== 'valid' || owner.expires <= at) continue
    const key = scope(owner)
    const meter = meters.get(key)
    if (meter?.state !== 'verified') continue
    const end = Math.min(Math.floor(meter.kwh / 1000), owner.first + owner.count - 1)
    if (owner.first > end) continue
    const serials = claims.get(key) ?? new Map<number, Unit>()
    claims.set(key, serials)
    for (let serial = owner.first; serial <= end; serial++) {
      const old = serials.get(serial)
      if (!old || ascii(owner.lot, old.owner.lot) < 0) serials.set(serial, { owner, serial })
    }
  }
  return Array.from(claims.values(), serials => {
    // All units in a pool match exactly the same orders. Keep the earliest at the end.
    const units = Array.from(serials.values()).sort((a, b) => unitOrder(b, a))
    const { plant, vintage } = units[0]!.owner
    return { plant, vintage, units, demand: new Map<string, number>() }
  })
}

function queue(data: Rows, at: number, pools: Pool[]): Buyer[] {
  const latest = snapshot(data.retirementOrders, at, row => JSON.stringify([row.buyer, row.ticket]))
  const orders = Array.from(latest.values()).filter(row => row.state === 'open')
  orders.sort((a, b) => a.due - b.due || b.weight - a.weight ||
    ascii(a.buyer, b.buyer) || ascii(a.ticket, b.ticket))
  const buyers = new Map<string, Buyer>()
  for (const row of orders) {
    let buyer = buyers.get(row.buyer)
    if (!buyer) {
      buyer = { buyer: row.buyer, requested: 0, served: 0, last: 0, tickets: [], cursor: 0 }
      buyers.set(row.buyer, buyer)
    }
    const matching = pools.filter(pool => pool.vintage === row.vintage &&
      (row.plant === '*' || pool.plant === row.plant))
    for (const pool of matching) {
      pool.demand.set(row.buyer, (pool.demand.get(row.buyer) ?? 0) + 1)
    }
    buyer.requested += row.qty
    buyer.tickets.push({ row, allocated: 0, pools: matching })
  }
  return Array.from(buyers.values()).sort((a, b) => ascii(a.buyer, b.buyer))
}

function firstFeasible(buyer: Buyer): Ticket | undefined {
  // Supply only decreases, so a skipped ticket can never become feasible later.
  while (buyer.cursor < buyer.tickets.length) {
    const ticket = buyer.tickets[buyer.cursor]!
    if (ticket.allocated < ticket.row.qty && ticket.pools.some(p => p.units.length)) return ticket
    buyer.cursor++
  }
  return undefined
}

function allocate(buyer: Buyer, ticket: Ticket, round: number): void {
  let best: Pool | undefined
  for (const pool of ticket.pools) {
    if (!pool.units.length) continue
    // Each candidate includes this buyer once, so comparing sizes preserves the ranking.
    if (!best || pool.demand.size < best.demand.size ||
      (pool.demand.size === best.demand.size && unitOrder(pool.units.at(-1)!, best.units.at(-1)!) < 0)) {
      best = pool
    }
  }
  best!.units.pop()
  buyer.served++
  buyer.last = round
  ticket.allocated++
  if (ticket.allocated === ticket.row.qty) {
    for (const pool of ticket.pools) {
      const remaining = pool.demand.get(buyer.buyer)! - 1
      if (remaining === 0) pool.demand.delete(buyer.buyer)
      else pool.demand.set(buyer.buyer, remaining)
    }
  }
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const buyers = queue(data, input.at, supply(data, input.at))
  for (let round = 1; ; round++) {
    let next: { buyer: Buyer, ticket: Ticket } | undefined
    for (const buyer of buyers) {
      const ticket = firstFeasible(buyer)
      if (!ticket) continue
      // Buyers are already in ID order, so retain the first buyer on an exact tie.
      if (!next || BigInt(buyer.served) * BigInt(next.buyer.requested) <
        BigInt(next.buyer.served) * BigInt(buyer.requested)) {
        next = { buyer, ticket }
      }
    }
    if (!next) break
    allocate(next.buyer, next.ticket, round)
  }
  return {
    decisions: buyers.map(({ buyer, requested, served, last, tickets }) => ({
      buyer, requested, served, last,
      orders: tickets.map(({ row, allocated }): [string, number] => [row.event, allocated]),
    })),
  }
}
