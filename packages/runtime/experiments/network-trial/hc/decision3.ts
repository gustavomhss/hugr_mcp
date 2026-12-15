import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,24}$/)
export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    lot: id,
    lost: z.array(id),
    gained: z.array(id),
    delta: z.int(),
    switched: z.int().min(0),
  })),
})

type Lot = Rows['certLots'][number]
type Order = Rows['retirementOrders'][number]
type Unit = { owner: Lot, serial: number }

function ascii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function group<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  const existing = map.get(key)
  if (existing !== undefined) return existing
  const value = create()
  map.set(key, value)
  return value
}

function snapshot<T extends { stamp: number }, K, L>(
  rows: T[], at: number, first: (row: T) => K, second: (row: T) => L,
): Map<K, Map<L, T>> {
  const result = new Map<K, Map<L, T>>()
  for (const row of rows) {
    if (row.stamp > at) continue
    const revisions = group(result, first(row), () => new Map<L, T>())
    const key = second(row)
    const previous = revisions.get(key)
    if (!previous || previous.stamp < row.stamp) revisions.set(key, row)
  }
  return result
}

// Claims for a physical serial are appended in ascending lot ID order.
// Each claim object represents one fixed (plant, vintage, serial, lot) across runs.
function supportedClaims(lots: Lot[], data: Rows, at: number): Unit[][] {
  const meters = snapshot(data.meterReads, at, r => r.plant, r => r.vintage)
  const byMeter = new Map<Rows['meterReads'][number], Map<number, Unit[]>>()
  const claims: Unit[][] = []
  for (const owner of lots) {
    const meter = meters.get(owner.plant)?.get(owner.vintage)
    if (meter?.state !== 'verified') continue
    const serials = group(byMeter, meter, () => new Map<number, Unit[]>())
    const last = Math.min(Math.floor(meter.kwh / 1000), owner.first + owner.count - 1)
    for (let serial = owner.first; serial <= last; serial++) {
      const claimants = group(serials, serial, () => {
        const units: Unit[] = []
        claims.push(units)
        return units
      })
      claimants.push({ owner, serial })
    }
  }
  return claims
}

function fill(claims: Unit[][], queue: Order[], removed?: Lot) {
  const units: Unit[] = []
  for (const claimants of claims) {
    const winner = claimants.find(unit => unit.owner !== removed)
    if (winner) units.push(winner)
  }
  units.sort((a, b) => a.owner.expires - b.owner.expires ||
    ascii(a.owner.lot, b.owner.lot) || a.serial - b.serial)

  // Both indexes retain unit order and share the same remaining inventory.
  const pools = new Map<number, Map<string, Set<Unit>>>()
  for (const unit of units) {
    const plants = group(pools, unit.owner.vintage, () => new Map<string, Set<Unit>>())
    group(plants, '*', () => new Set<Unit>()).add(unit)
    group(plants, unit.owner.plant, () => new Set<Unit>()).add(unit)
  }

  const filled = new Map<string, Set<Unit>>()
  let total = 0
  for (const order of queue) {
    const plants = pools.get(order.vintage)
    if (!plants) continue
    const available = plants.get(order.plant)
    if (!available || available.size < order.qty) continue
    const taken = new Set<Unit>()
    for (const unit of available) {
      taken.add(unit)
      plants.get('*')!.delete(unit)
      plants.get(unit.owner.plant)!.delete(unit)
      if (taken.size === order.qty) break
    }
    filled.set(order.event, taken)
    total += order.qty
  }
  return { filled, total }
}

export function decide(data: Rows, input: { at: number }): z.input<typeof output> {
  const { at } = input
  const versions = new Map<string, Lot>()
  for (const lot of data.certLots) {
    if (lot.stamp > at) continue
    const prior = versions.get(lot.lot)
    if (!prior || prior.stamp < lot.stamp) versions.set(lot.lot, lot)
  }
  const lots = [...versions.values()]
    .filter(lot => lot.state === 'valid' && at < lot.expires)
    .sort((a, b) => ascii(a.lot, b.lot))
  const orders = snapshot(data.retirementOrders, at, r => r.buyer, r => r.ticket)
  const queue = [...orders.values()].flatMap(tickets => [...tickets.values()])
    .filter(order => order.state === 'open' && order.due <= at)
    .sort((a, b) => a.due - b.due || b.weight - a.weight ||
      ascii(a.buyer, b.buyer) || ascii(a.ticket, b.ticket))

  const claims = supportedClaims(lots, data, at)
  const baseline = fill(claims, queue)
  const decisions = lots.map(removed => {
    const scenario = fill(claims, queue, removed)
    const lost: string[] = []
    const gained: string[] = []
    let switched = 0
    for (const { event } of queue) {
      const before = baseline.filled.get(event)
      const after = scenario.filled.get(event)
      if (before && after) {
        // Both allocations contain exactly the same requested quantity.
        if ([...before].some(unit => !after.has(unit))) switched++
      } else if (before) lost.push(event)
      else if (after) gained.push(event)
    }
    return { lot: removed.lot, lost, gained, delta: scenario.total - baseline.total, switched }
  })
  return { decisions }
}
