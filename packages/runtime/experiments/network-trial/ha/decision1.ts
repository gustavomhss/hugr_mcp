import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/)
export const output = z.strictObject({
  decisions: z.array(z.union([
    z.strictObject({
      load: id, train: id, arrival: z.int().min(0).max(1_000_000), alerts: z.array(id),
    }),
    z.strictObject({
      load: id, train: z.literal(''), arrival: z.literal(-1), alerts: z.array(id).length(0),
    }),
  ])),
})

type Load = Rows['loads'][number]
type Train = Rows['trains'][number] & { arrival: number, alerts: string[] }
type Decision = z.output<typeof output>['decisions'][number]

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function group<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const k = key(row)
    const list = groups.get(k)
    if (list) list.push(row)
    else groups.set(k, [row])
  }
  return groups
}

function snapshot<T extends { port: string, rev: number, posted: number, state: string }>(
  rows: T[], at: number, key: (row: T) => string, active: T['state'],
): Map<string, T[]> {
  const result = new Map<string, T[]>()
  for (const [port, journal] of group(rows, row => row.port)) {
    const latest = new Map<string, T>()
    for (const row of journal) {
      if (row.posted > at) continue
      const k = key(row)
      const prior = latest.get(k)
      if (!prior || prior.rev < row.rev) latest.set(k, row)
    }
    result.set(port, [...latest.values()].filter(row => row.state === active))
  }
  return result
}

type Edge = { from: number, to: number, capacity: number, cost: bigint, reverse: number }

function connect(graph: Edge[][], from: number, to: number, capacity: number, cost: bigint): void {
  const reverse = graph[to].length
  graph[to].push({ from: to, to: from, capacity: 0, cost: -cost, reverse: graph[from].length })
  graph[from].push({ from, to, capacity, cost, reverse })
}

// The previous loads already have minimum cost, so the residual graph has no
// negative cycle. A shortest path can move earlier bookings via reverse edges.
function addLoad(graph: Edge[][], start: number, sink: number): void {
  const distance: (bigint | undefined)[] = Array(graph.length)
  const path: Edge[] = Array(graph.length)
  const queue = [start]
  const queued = new Set(queue)
  distance[start] = 0n
  for (let i = 0; i < queue.length; i++) {
    const u = queue[i]
    queued.delete(u)
    for (const edge of graph[u]) {
      if (!edge.capacity) continue
      const next = distance[u]! + edge.cost
      const old = distance[edge.to]
      if (old !== undefined && old <= next) continue
      distance[edge.to] = next
      path[edge.to] = edge
      if (edge.to !== sink && !queued.has(edge.to)) {
        queue.push(edge.to)
        queued.add(edge.to)
      }
    }
  }
  // Every load also has a direct path to the sink for leaving it unassigned.
  for (let v = sink; v !== start;) {
    const edge = path[v]
    edge.capacity--
    graph[v][edge.reverse].capacity++
    v = edge.from
  }
}

function allocate(loads: Load[], trains: Train[], assignments: Map<Load, Train>): void {
  const n = loads.length
  const m = trains.length
  if (!m) return
  trains.sort((a, b) => compare(a.run, b.run))
  const sink = n + m
  const graph: Edge[][] = Array.from({ length: sink + 1 }, () => [])
  trains.forEach((train, j) => connect(graph, n + j, sink, train.slots, 0n))

  // Minimize (unassigned value, unassigned count, arrival sum, run vector).
  // Each radix exceeds the full range of its digit, including all n arrivals.
  const base = BigInt(m + 1)
  const arrivalUnit = base ** BigInt(n)
  const countUnit = (1_000_000n * BigInt(n) + 1n) * arrivalUnit
  const valueUnit = BigInt(n + 1) * countUnit
  let place = arrivalUnit
  loads.forEach((load, i) => {
    place /= base
    connect(graph, i, sink, 1, BigInt(load.value) * valueUnit + countUnit + BigInt(m) * place)
    trains.forEach((train, j) => {
      if (train.gate >= load.ready && train.arrival <= load.due) {
        connect(graph, i, n + j, 1, BigInt(train.arrival) * arrivalUnit + BigInt(j) * place)
      }
    })
    addLoad(graph, i, sink)
  })
  loads.forEach((load, i) => {
    const used = graph[i].find(edge => edge.capacity === 0 && edge.to !== sink)
    if (used) assignments.set(load, trains[used.to - n])
  })
}

export function decide(data: Rows, input: { at: number }): z.output<typeof output> {
  const loads = snapshot(data.loads, input.at, row => row.box, 'booked')
  const trains = snapshot(data.trains, input.at, row => row.run, 'listed')
  const alerts = snapshot(data.alerts, input.at, row => row.bulletin, 'issued')
  const decisions: Decision[] = []
  for (const port of [...loads.keys()].sort()) {
    const ordered = loads.get(port)!.sort((a, b) => compare(a.box, b.box))
    const available: Train[] = []
    for (const train of trains.get(port) ?? []) {
      if (train.gate < input.at) continue
      let slots = train.slots
      let arrival = train.eta
      const events: string[] = []
      for (const alert of alerts.get(port) ?? []) {
        if (alert.target !== '*' && alert.target !== train.run) continue
        if (train.gate < alert.start || train.gate >= alert.end) continue
        slots = Math.max(0, slots - alert.loss)
        arrival += alert.delay
        events.push(alert.event)
      }
      if (slots > 0) available.push({ ...train, slots, arrival, alerts: events.sort() })
    }
    // Disjoint port/destination groups share no slots. Each retains the
    // relative order of its loads for the final tie-break.
    const byDest = group(available, train => train.dest)
    const assigned = new Map<Load, Train>()
    for (const [dest, batch] of group(ordered, load => load.dest)) {
      allocate(batch, byDest.get(dest) ?? [], assigned)
    }
    for (const load of ordered) {
      const train = assigned.get(load)
      decisions.push(train
        ? { load: load.event, train: train.event, arrival: train.arrival, alerts: train.alerts }
        : { load: load.event, train: '', arrival: -1, alerts: [] })
    }
  }
  return { decisions }
}
