import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/)
export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    load: id,
    trains: z.array(id),
    margin: z.number().int().min(-1).max(1_000_000),
    alerts: z.array(id),
  })),
})

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function winners<R extends { port: string, posted: number, rev: number }>(
  rows: R[], at: number, label: (row: R) => string,
): R[] {
  const latest = new Map<string, R>()
  for (const row of rows) {
    if (row.posted > at) continue
    const key = JSON.stringify([row.port, label(row)])
    const prior = latest.get(key)
    if (!prior || prior.rev < row.rev) latest.set(key, row)
  }
  return [...latest.values()]
}

type Option = {
  gate: number
  nextGate: number
  arrival: number
  event: string
  run: string
  alerts: string[]
}

type Plan = {
  first: Option
  rest: Plan | undefined
  count: number
  final: number
  total: number
}

function better(a: Plan, b: Plan): boolean {
  if (a.count !== b.count) return a.count > b.count
  if (a.final !== b.final) return a.final < b.final
  if (a.total !== b.total) return a.total < b.total
  // Within this port each winning run occurs once, so take and skip differ here.
  return a.first.run < b.first.run
}

function plan(options: Option[]): Plan | undefined {
  // best[i] is the optimal plan among departures at indices i and later.
  const best: (Plan | undefined)[] = new Array(options.length + 1)
  for (let i = options.length - 1; i >= 0; i--) {
    const first = options[i]!
    let lo = i + 1
    let hi = options.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (options[mid]!.gate < first.nextGate) lo = mid + 1
      else hi = mid
    }
    const rest = best[lo]
    const take: Plan = {
      first, rest,
      count: 1 + (rest?.count ?? 0),
      final: rest?.final ?? first.arrival,
      total: first.arrival + (rest?.total ?? 0),
    }
    const skip = best[i + 1]
    best[i] = !skip || better(take, skip) ? take : skip
  }
  return best[0]
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const { at } = input
  const loads = winners(data.loads, at, r => r.box)
    .filter(r => r.state === 'booked')
    .sort((a, b) => compare(a.port, b.port) || compare(a.box, b.box))
  const alerts = winners(data.alerts, at, r => r.bulletin).filter(r => r.state === 'issued')
  const routes = new Map<string, Option[]>()
  for (const train of winners(data.trains, at, r => r.run)) {
    if (train.state !== 'listed' || train.gate < at) continue
    let slots = train.slots
    let arrival = train.eta
    let nextGate = train.gate + 2
    const evidence: string[] = []
    for (const alert of alerts) {
      if (alert.port !== train.port || alert.start > train.gate || train.gate >= alert.end) continue
      if (alert.target !== '*' && alert.target !== train.run) continue
      evidence.push(alert.event)
      slots -= alert.loss
      arrival += alert.delay
      // A targeted alert covers only this port-run winner. Every covering
      // wildcard persists continuously until its end, then can never recur.
      if (alert.target === '*') nextGate = Math.max(nextGate, alert.end)
    }
    if (slots <= 0) continue
    const key = JSON.stringify([train.port, train.dest])
    const route = routes.get(key) ?? []
    route.push({ gate: train.gate, nextGate, arrival, event: train.event, run: train.run, alerts: evidence })
    routes.set(key, route)
  }
  for (const route of routes.values()) route.sort((a, b) => a.gate - b.gate)

  const decisions = loads.map(load => {
    const route = routes.get(JSON.stringify([load.port, load.dest])) ?? []
    const choice = plan(route.filter(o => o.gate >= load.ready && o.arrival <= load.due))
    const trains: string[] = []
    const evidence: string[] = []
    for (let step = choice; step; step = step.rest) {
      trains.push(step.first.event)
      for (const event of step.first.alerts) evidence.push(event)
    }
    return { load: load.event, trains, margin: choice ? load.due - choice.final : -1, alerts: evidence.sort() }
  })
  return { decisions }
}
