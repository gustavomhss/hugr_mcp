import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/)
export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    load: id,
    trains: z.array(id),
    margin: z.int().min(-1).max(1_000_000),
    alerts: z.array(id),
  })),
})

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function snapshot<R extends { port: string, posted: number, rev: number }>(
  rows: R[], at: number, key: (row: R) => string,
): R[] {
  const ports = new Map<string, Map<string, R>>()
  for (const row of rows) {
    if (row.posted > at) continue
    let winners = ports.get(row.port)
    if (!winners) {
      winners = new Map<string, R>()
      ports.set(row.port, winners)
    }
    const name = key(row)
    const prior = winners.get(name)
    if (!prior || row.rev > prior.rev) winners.set(name, row)
  }
  return Array.from(ports.values()).flatMap(winners => Array.from(winners.values()))
}

type Option = {
  train: Rows['trains'][number]
  arrival: number
  nextGate: number
  alerts: string[]
}

type Plan = {
  first: Option
  rest: Plan | undefined
  count: number
  finalArrival: number
  sum: number
}

function better(a: Plan, b: Plan): boolean {
  if (a.count !== b.count) return a.count > b.count
  if (a.finalArrival !== b.finalArrival) return a.finalArrival < b.finalArrival
  if (a.sum !== b.sum) return a.sum < b.sum
  // One winner per run within a port, so distinct first options differ here.
  return a.first.train.run < b.first.train.run
}

function plan(options: Option[]): Plan | undefined {
  // best[i] is the optimal sequence using only options from i onward.
  const best: (Plan | undefined)[] = new Array(options.length + 1)
  for (let i = options.length - 1; i >= 0; i--) {
    const first = options[i]!
    let lo = i + 1
    let hi = options.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (options[mid]!.train.gate < first.nextGate) lo = mid + 1
      else hi = mid
    }
    const rest = best[lo]
    const take: Plan = {
      first, rest,
      count: 1 + (rest?.count ?? 0),
      finalArrival: rest?.finalArrival ?? first.arrival,
      sum: first.arrival + (rest?.sum ?? 0),
    }
    const skip = best[i + 1]
    best[i] = !skip || better(take, skip) ? take : skip
  }
  return best[0]
}

export function decide(data: Rows, input: { at: number }): z.output<typeof output> {
  const { at } = input
  const loads = snapshot(data.loads, at, row => row.box)
    .filter(row => row.state === 'booked')
    .sort((a, b) => compare(a.port, b.port) || compare(a.box, b.box))
  const alerts = snapshot(data.alerts, at, row => row.bulletin)
    .filter(row => row.state === 'issued')
  const available: Option[] = []
  for (const train of snapshot(data.trains, at, row => row.run)) {
    if (train.state !== 'listed' || train.gate < at || !train.slots) continue
    let slots = train.slots
    let arrival = train.eta
    let nextGate = train.gate + 2
    const events: string[] = []
    for (const alert of alerts) {
      if (alert.port !== train.port || (alert.target !== '*' && alert.target !== train.run)) continue
      if (train.gate < alert.start || train.gate >= alert.end) continue
      slots -= alert.loss
      arrival += alert.delay
      events.push(alert.event)
      // Only wildcard alerts can span multiple active runs. Once their
      // windows end, no later departure can share any of these alerts.
      if (alert.target === '*') nextGate = Math.max(nextGate, alert.end)
    }
    if (slots > 0) available.push({ train, arrival, nextGate, alerts: events })
  }
  available.sort((a, b) => a.train.gate - b.train.gate)
  const decisions = loads.map(load => {
    const chosen = plan(available.filter(({ train, arrival }) =>
      train.port === load.port && train.dest === load.dest &&
      train.gate >= load.ready && arrival <= load.due))
    const trains: string[] = []
    const events: string[] = []
    for (let step = chosen; step; step = step.rest) {
      trains.push(step.first.train.event)
      for (const event of step.first.alerts) events.push(event)
    }
    return {
      load: load.event,
      trains,
      margin: chosen ? load.due - chosen.finalArrival : -1,
      alerts: events.sort(compare),
    }
  })
  return { decisions }
}
