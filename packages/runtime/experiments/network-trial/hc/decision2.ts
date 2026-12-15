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
type Unit = { lot: Lot, serial: number, key: symbol }

function ascii(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

// Intern each pair within one ledger, keeping both components independent.
function pairKeys<A, B>() {
  const groups = new Map<A, Map<B, symbol>>()
  return (a: A, b: B) => {
    let group = groups.get(a)
    if (!group) {
      group = new Map<B, symbol>()
      groups.set(a, group)
    }
    let key = group.get(b)
    if (!key) {
      key = Symbol()
      group.set(b, key)
    }
    return key
  }
}

// Closes and the audit run in chronological order.
function journal<R extends { stamp: number }, K>(rows: R[], identity: (row: R) => K) {
  const history = [...rows].sort((a, b) => a.stamp - b.stamp)
  const current = new Map<K, R>()
  let cursor = 0
  return (time: number) => {
    while (cursor < history.length && history[cursor]!.stamp <= time) {
      const row = history[cursor++]!
      current.set(identity(row), row)
    }
    return current
  }
}

export function decide(data: Rows, input: { at: number }): z.output<typeof output> {
  const scope = pairKeys<string, number>()
  const physical = pairKeys<symbol, number>()
  const ticket = pairKeys<string, string>()
  const metersAt = journal(data.meterReads, r => scope(r.plant, r.vintage))
  const lotsAt = journal(data.certLots, r => r.lot)
  const ordersAt = journal(data.retirementOrders, r => ticket(r.buyer, r.ticket))

  function ownersAt(time: number) {
    const meters = metersAt(time)
    const owners = new Map<symbol, Unit>()
    for (const lot of lotsAt(time).values()) {
      if (lot.state !== 'valid' || lot.expires <= time) continue
      const site = scope(lot.plant, lot.vintage)
      const meter = meters.get(site)
      if (meter?.state !== 'verified') continue
      const last = Math.min(lot.first + lot.count - 1, Math.floor(meter.kwh / 1000))
      for (let serial = lot.first; serial <= last; serial++) {
        const key = physical(site, serial)
        const previous = owners.get(key)
        if (!previous || lot.lot < previous.lot.lot) owners.set(key, { key, lot, serial })
      }
    }
    return owners
  }

  const dates = new Set<number>()
  for (const order of data.retirementOrders) {
    if (order.stamp <= input.at && order.due <= input.at) dates.add(order.due)
  }
  const closed = new Map<symbol, { order: Order, units: Unit[] }>()
  const spent = new Set<symbol>()
  for (const date of [...dates].sort((a, b) => a - b)) {
    const queue = [...ordersAt(date).values()]
      .filter(o => o.state === 'open' && o.due === date && !closed.has(ticket(o.buyer, o.ticket)))
      .sort((a, b) => b.weight - a.weight || ascii(a.buyer, b.buyer) || ascii(a.ticket, b.ticket))
    if (!queue.length) continue
    const available = [...ownersAt(date).values()]
      .filter(u => !spent.has(u.key))
      .sort((a, b) => a.lot.expires - b.lot.expires || ascii(a.lot.lot, b.lot.lot) || a.serial - b.serial)
    for (const order of queue) {
      const units: Unit[] = []
      for (const unit of available) {
        if (spent.has(unit.key) || unit.lot.vintage !== order.vintage) continue
        if (order.plant !== '*' && order.plant !== unit.lot.plant) continue
        units.push(unit)
        spent.add(unit.key)
        if (units.length === order.qty) break
      }
      closed.set(ticket(order.buyer, order.ticket), { order, units })
    }
  }

  const owners = ownersAt(input.at)
  const orders = ordersAt(input.at)
  const decisions: z.output<typeof output>['decisions'] = []
  for (const [key, { order, units }] of closed) {
    const lost: [string, number][] = []
    for (const unit of units) {
      if (owners.get(unit.key)?.lot.lot !== unit.lot.lot) lost.push([unit.lot.lot, unit.serial])
    }
    decisions.push({
      order: order.event,
      taken: units.length,
      survived: units.length - lost.length,
      cancelled: orders.get(key)?.state === 'cancelled',
      lost,
    })
  }
  return { decisions }
}
