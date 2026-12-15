import type { Rows } from './contract.js'
import { z } from 'zod'

const endpoint = z.int().min(-1).max(1_000_000)
const receipt = z.string().regex(/^[A-Za-z0-9:.-]{0,32}$/)
export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    load: z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/),
    blocks: z.int().min(0).max(500_001),
    ticks: z.int().min(0).max(1_000_001),
    first: endpoint,
    last: endpoint,
    open: receipt,
    close: receipt,
  })),
})

type Decision = z.infer<typeof output>['decisions'][number]
type Load = Rows['loads'][number]
type Train = Rows['trains'][number]
type Alert = Rows['alerts'][number]
type Option = { train: Train, arrival: number }
type History = { result: Decision, start: number, end: number, opening: string }

function cover(h: History, first: number, last: number, receipt: string) {
  const d = h.result
  d.ticks += last - first + 1
  if (first !== h.end + 1) {
    d.blocks++
    h.start = first
    h.opening = receipt
  }
  h.end = last
  // Spans arrive in time order, so equal lengths always favor the new end.
  if (last - h.start >= d.last - d.first) {
    d.first = h.start
    d.last = last
    d.open = h.opening
    d.close = receipt
  }
}

function options(trains: Map<string, Train>, alerts: Map<string, Alert>, t: number) {
  const byDest = new Map<string, Option[]>()
  for (const train of trains.values()) {
    if (train.state !== 'listed' || train.gate < t) continue
    let slots = train.slots
    let arrival = train.eta
    for (const a of alerts.values()) {
      if (a.state !== 'issued' || (a.target !== '*' && a.target !== train.run)) continue
      if (a.start <= train.gate && train.gate < a.end) {
        slots -= a.loss
        arrival += a.delay
      }
    }
    if (slots <= 0) continue
    const list = byDest.get(train.dest) ?? []
    list.push({ train, arrival })
    byDest.set(train.dest, list)
  }
  for (const list of byDest.values()) {
    list.sort((a, b) => a.arrival - b.arrival || a.train.gate - b.train.gate ||
      (a.train.run < b.train.run ? -1 : a.train.run > b.train.run ? 1 : 0))
  }
  return byDest
}

function update<R extends { rev: number }>(winners: Map<string, R>, id: string, row: R) {
  if (row.rev > (winners.get(id)?.rev ?? 0)) winners.set(id, row)
}

function auditPort(rows: Rows, at: number): Decision[] {
  const histories = new Map<string, History>()
  const current = new Map<string, Load>()
  for (const load of rows.loads) update(current, load.box, load)
  for (const box of [...current.keys()].sort()) {
    const load = current.get(box)!
    if (load.state === 'booked') {
      histories.set(box, {
        result: { load: load.event, blocks: 0, ticks: 0, first: -1, last: -1, open: '', close: '' },
        start: -1, end: -2, opening: '',
      })
    }
  }
  if (!histories.size) return []

  const posts = [...rows.loads.filter(l => histories.has(l.box)), ...rows.trains, ...rows.alerts]
    .sort((a, b) => a.posted - b.posted)
  const loads = new Map<string, Load>()
  const trains = new Map<string, Train>()
  const alerts = new Map<string, Alert>()
  let i = 0
  while (i < posts.length) {
    const t = posts[i]!.posted
    do {
      const row = posts[i++]!
      if ('box' in row) update(loads, row.box, row)
      else if ('run' in row) update(trains, row.run, row)
      else update(alerts, row.bulletin, row)
    } while (posts[i]?.posted === t)
    const end = (posts[i]?.posted ?? at + 1) - 1
    const available = options(trains, alerts, t)
    for (const load of loads.values()) {
      if (load.state !== 'booked') continue
      let cursor = t
      // Between postings only the gate cutoff changes. Each best option
      // stays best until its gate passes or a new posting arrives.
      for (const { train, arrival } of available.get(load.dest) ?? []) {
        if (arrival > load.due || cursor > end) break
        if (train.gate < cursor || train.gate < load.ready) continue
        const last = Math.min(end, train.gate)
        cover(histories.get(load.box)!, cursor, last, train.receipt)
        cursor = last + 1
      }
    }
  }
  return Array.from(histories.values(), h => h.result)
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const ports = new Map<string, Rows>()
  for (const load of data.loads) {
    if (load.posted > input.at) continue
    const rows: Rows = ports.get(load.port) ?? { loads: [], trains: [], alerts: [] }
    rows.loads.push(load)
    ports.set(load.port, rows)
  }
  for (const train of data.trains) {
    if (train.posted <= input.at) ports.get(train.port)?.trains.push(train)
  }
  for (const alert of data.alerts) {
    if (alert.posted <= input.at) ports.get(alert.port)?.alerts.push(alert)
  }
  return { decisions: [...ports.keys()].sort().flatMap(port => auditPort(ports.get(port)!, input.at)) }
}
