import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,24}$/)
const count = z.int().min(0).max(50)

export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    order: id,
    taken: count,
    survived: count,
    cancelled: z.boolean(),
    lost: z.array(z.tuple([id, z.int().min(1).max(1000)])).max(50),
  })),
})

type Order = Rows['retirementOrders'][number]
type Lot = Rows['certLots'][number]
type Unit = { key: string, lot: Lot, serial: number }

function orderKey(order: Order): string {
  return JSON.stringify([order.buyer, order.ticket])
}

function meterKey(row: { plant: string, vintage: number }): string {
  return JSON.stringify([row.plant, row.vintage])
}

function ascii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function snapshot<R extends { stamp: number }>(
  rows: R[], at: number, keyOf: (row: R) => string,
): Map<string, R> {
  const current = new Map<string, R>()
  for (const row of rows) {
    if (row.stamp > at) continue
    const key = keyOf(row)
    const previous = current.get(key)
    if (!previous || row.stamp > previous.stamp) current.set(key, row)
  }
  return current
}

function owners(data: Rows, at: number): Map<string, Unit> {
  const meters = snapshot(data.meterReads, at, row => meterKey(row))
  const lots = snapshot(data.certLots, at, row => row.lot)
  const units = new Map<string, Unit>()
  for (const lot of lots.values()) {
    if (lot.state !== 'valid' || at >= lot.expires) continue
    const meter = meters.get(meterKey(lot))
    if (meter?.state !== 'verified') continue
    const last = Math.min(lot.first + lot.count - 1, Math.floor(meter.kwh / 1000))
    for (let serial = lot.first; serial <= last; serial++) {
      const key = JSON.stringify([lot.plant, lot.vintage, serial])
      const owner = units.get(key)
      if (!owner || lot.lot < owner.lot.lot) units.set(key, { key, lot, serial })
    }
  }
  return units
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const deadlines = new Set<number>()
  for (const row of data.retirementOrders) {
    if (row.stamp <= input.at && row.due <= input.at) deadlines.add(row.due)
  }

  const spent = new Set<string>()
  const closed = new Map<string, { order: Order, taken: Unit[] }>()
  for (const due of [...deadlines].sort((a, b) => a - b)) {
    const orders = snapshot(data.retirementOrders, due, orderKey)
    const queue = [...orders.values()]
      .filter(o => o.state === 'open' && o.due === due && !closed.has(orderKey(o)))
      .sort((a, b) => b.weight - a.weight || ascii(a.buyer, b.buyer) || ascii(a.ticket, b.ticket))
    if (!queue.length) continue
    const units = [...owners(data, due).values()]
      .sort((a, b) => a.lot.expires - b.lot.expires || ascii(a.lot.lot, b.lot.lot) || a.serial - b.serial)
    for (const order of queue) {
      const taken: Unit[] = []
      for (const unit of units) {
        if (spent.has(unit.key) || unit.lot.vintage !== order.vintage) continue
        if (order.plant !== '*' && order.plant !== unit.lot.plant) continue
        spent.add(unit.key)
        taken.push(unit)
        if (taken.length === order.qty) break
      }
      closed.set(orderKey(order), { order, taken })
    }
  }

  const finalOrders = snapshot(data.retirementOrders, input.at, orderKey)
  const finalOwners = owners(data, input.at)
  const decisions: z.infer<typeof output>['decisions'] = []
  for (const [key, { order, taken }] of closed) {
    const lost: [string, number][] = []
    for (const unit of taken) {
      if (finalOwners.get(unit.key)?.lot.lot !== unit.lot.lot) lost.push([unit.lot.lot, unit.serial])
    }
    decisions.push({
      order: order.event,
      taken: taken.length,
      survived: taken.length - lost.length,
      cancelled: finalOrders.get(key)?.state === 'cancelled',
      lost,
    })
  }
  return { decisions }
}
