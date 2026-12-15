import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/)
const endpoint = z.number().int().min(-1).max(1_000_000)
const receipt = z.union([id, z.literal('')])
const decision = z.strictObject({
  load: id,
  blocks: z.number().int().min(0).max(500_001),
  ticks: z.number().int().min(0).max(1_000_001),
  first: endpoint,
  last: endpoint,
  open: receipt,
  close: receipt,
})
export const output = z.strictObject({ decisions: z.array(decision) })

type Load = Rows['loads'][number]
type Train = Rows['trains'][number]
type Alert = Rows['alerts'][number]
type Option = { train: Train, arrival: number }
type Decision = z.infer<typeof decision>
type History = {
  result: Decision
  start: number
  end: number
  opening: string
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function empty(load: string): Decision {
  return { load, blocks: 0, ticks: 0, first: -1, last: -1, open: '', close: '' }
}

function cover(history: History, from: number, to: number, evidence: string): void {
  const result = history.result
  result.ticks += to - from + 1
  if (history.end + 1 !== from) {
    result.blocks++
    history.start = from
    history.opening = evidence
  }
  history.end = to
  // Spans arrive in time order, so an equal length always wins the tie.
  if (to - history.start >= result.last - result.first) {
    result.first = history.start
    result.last = to
    result.open = history.opening
    result.close = evidence
  }
}

function optionsAt(t: number, trains: Map<string, Train>, alerts: Map<string, Alert>) {
  const byDest = new Map<string, Option[]>()
  for (const train of trains.values()) {
    if (train.state !== 'listed' || train.gate < t) continue
    let slots = train.slots
    let arrival = train.eta
    for (const alert of alerts.values()) {
      if (alert.state !== 'issued' || (alert.target !== '*' && alert.target !== train.run)) continue
      if (alert.start <= train.gate && train.gate < alert.end) {
        slots -= alert.loss
        arrival += alert.delay
      }
    }
    if (slots <= 0) continue
    const options = byDest.get(train.dest) ?? []
    options.push({ train, arrival })
    byDest.set(train.dest, options)
  }
  for (const options of byDest.values()) {
    options.sort((a, b) => a.arrival - b.arrival || a.train.gate - b.train.gate ||
      compare(a.train.run, b.train.run))
  }
  return byDest
}

function auditPort(rows: Rows, at: number): Decision[] {
  const loads = new Map<string, Load>()
  const trains = new Map<string, Train>()
  const alerts = new Map<string, Alert>()
  const histories = new Map<string, History>()
  const changes = new Map<number, (() => void)[]>()

  function schedule<R extends { rev: number, posted: number }>(
    row: R, winners: Map<string, R>, key: string,
  ): void {
    const actions = changes.get(row.posted) ?? []
    actions.push(() => {
      const previous = winners.get(key)
      if (!previous || row.rev > previous.rev) winners.set(key, row)
    })
    changes.set(row.posted, actions)
  }

  // Only postings and the tick after an inclusive gate can change coverage.
  for (const row of rows.loads) schedule(row, loads, row.box)
  for (const row of rows.trains) {
    schedule(row, trains, row.run)
    if (row.gate < at && !changes.has(row.gate + 1)) changes.set(row.gate + 1, [])
  }
  for (const row of rows.alerts) schedule(row, alerts, row.bulletin)
  const times = [...changes.keys()].sort((a, b) => a - b)
  for (const [index, from] of times.entries()) {
    for (const apply of changes.get(from)!) apply()
    const to = (times[index + 1] ?? at + 1) - 1
    const options = optionsAt(from, trains, alerts)
    for (const load of loads.values()) {
      if (load.state !== 'booked') continue
      const best = options.get(load.dest)?.find(o => o.arrival <= load.due && o.train.gate >= load.ready)
      if (!best) continue
      let history = histories.get(load.box)
      if (!history) {
        history = { result: empty(load.event), start: from, end: -2, opening: '' }
        histories.set(load.box, history)
      }
      cover(history, from, to, best.train.receipt)
    }
  }

  return [...loads.values()]
    .filter(load => load.state === 'booked')
    .sort((a, b) => compare(a.box, b.box))
    .map(load => ({ ...(histories.get(load.box)?.result ?? empty(load.event)), load: load.event }))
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
  return {
    decisions: [...ports.keys()].sort(compare).flatMap(port => auditPort(ports.get(port)!, input.at)),
  }
}
