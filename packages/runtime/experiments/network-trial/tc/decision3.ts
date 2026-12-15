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
type Claim = { lot: Lot, serial: number, blockedBy?: string }

function ascii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function snapshot<T extends { stamp: number }>(rows: T[], at: number, key: (row: T) => string): T[] {
  const latest = new Map<string, T>()
  for (const row of rows) {
    if (row.stamp > at) continue
    const identity = key(row)
    const previous = latest.get(identity)
    if (!previous || previous.stamp < row.stamp) latest.set(identity, row)
  }
  return [...latest.values()]
}

function plantVintage(row: { plant: string, vintage: number }): string {
  return JSON.stringify([row.plant, row.vintage])
}

function claimsFor(lots: Lot[], limits: Map<string, number>): Claim[] {
  // Lots arrive in ID order. A single withdrawal can expose only the second claimant.
  const owners = new Map<string, string>()
  const backups = new Set<string>()
  const claims: Claim[] = []
  for (const lot of lots) {
    const last = Math.min(limits.get(plantVintage(lot)) ?? 0, lot.first + lot.count - 1)
    for (let serial = lot.first; serial <= last; serial++) {
      const unit = JSON.stringify([lot.plant, lot.vintage, serial])
      const owner = owners.get(unit)
      if (owner === undefined) {
        owners.set(unit, lot.lot)
        claims.push({ lot, serial })
      } else if (!backups.has(unit)) {
        backups.add(unit)
        claims.push({ lot, serial, blockedBy: owner })
      }
    }
  }
  return claims.sort((a, b) => a.lot.expires - b.lot.expires ||
    ascii(a.lot.lot, b.lot.lot) || a.serial - b.serial)
}

function fill(queue: Order[], claims: Claim[], withdrawn?: string): Map<string, Claim[]> {
  const available = new Set(claims.filter(c => c.lot.lot !== withdrawn &&
    (c.blockedBy === undefined || c.blockedBy === withdrawn)))
  const filled = new Map<string, Claim[]>()
  for (const order of queue) {
    const selected: Claim[] = []
    for (const claim of available) {
      if (claim.lot.vintage !== order.vintage) continue
      if (order.plant !== '*' && claim.lot.plant !== order.plant) continue
      selected.push(claim)
      if (selected.length === order.qty) break
    }
    if (selected.length !== order.qty) continue
    for (const claim of selected) available.delete(claim)
    filled.set(order.event, selected)
  }
  return filled
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const { at } = input
  const limits = new Map<string, number>()
  for (const row of snapshot(data.meterReads, at, plantVintage)) {
    if (row.state === 'verified') limits.set(plantVintage(row), Math.floor(row.kwh / 1000))
  }
  const lots = snapshot(data.certLots, at, row => row.lot)
    .filter(row => row.state === 'valid' && at < row.expires)
    .sort((a, b) => ascii(a.lot, b.lot))
  const queue = snapshot(data.retirementOrders, at, row => JSON.stringify([row.buyer, row.ticket]))
    .filter(row => row.state === 'open' && row.due <= at)
    .sort((a, b) => a.due - b.due || b.weight - a.weight ||
      ascii(a.buyer, b.buyer) || ascii(a.ticket, b.ticket))

  const claims = claimsFor(lots, limits)
  const baseline = fill(queue, claims)
  const decisions = lots.map(({ lot }) => {
    const scenario = fill(queue, claims, lot)
    const lost: string[] = []
    const gained: string[] = []
    let delta = 0
    let switched = 0
    for (const { event, qty } of queue) {
      const before = baseline.get(event)
      const after = scenario.get(event)
      if (before && !after) {
        lost.push(event)
        delta -= qty
      } else if (!before && after) {
        gained.push(event)
        delta += qty
      } else if (before && after) {
        // Both runs select shared claim objects in the same total order.
        if (before.some((claim, index) => claim !== after[index])) switched++
      }
    }
    return { lot, lost, gained, delta, switched }
  })
  return { decisions }
}
