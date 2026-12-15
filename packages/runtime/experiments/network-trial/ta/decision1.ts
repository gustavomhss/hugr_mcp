import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/)
export const output = z.strictObject({
  decisions: z.array(z.union([
    z.strictObject({
      load: id, train: id, arrival: z.number().int().min(0).max(1_000_000),
      alerts: z.array(id),
    }),
    z.strictObject({
      load: id, train: z.literal(''), arrival: z.literal(-1), alerts: z.array(id).length(0),
    }),
  ])),
})

type Load = Rows['loads'][number]
type Train = Rows['trains'][number] & { arrival: number, alerts: string[] }

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function snapshot<T extends { port: string, rev: number, posted: number }>(
  rows: T[], at: number, label: (row: T) => string,
): T[] {
  const winners = new Map<string, T>()
  for (const row of rows) {
    if (row.posted > at) continue
    const key = JSON.stringify([row.port, label(row)])
    const current = winners.get(key)
    if (!current || row.rev > current.rev) winners.set(key, row)
  }
  return [...winners.values()]
}

type Edge = { to: number, reverse: number, capacity: number, cost: bigint }

function connect(graph: Edge[][], from: number, to: number, capacity: number, cost: bigint): Edge {
  const edge = { to, reverse: graph[to]!.length, capacity, cost }
  graph[to]!.push({ to: from, reverse: graph[from]!.length, capacity: 0, cost: -cost })
  graph[from]!.push(edge)
  return edge
}

// The previous loads already have a minimum-cost flow, so no residual
// cycle has negative cost. A cheapest path from the next load can move
// earlier assignments via reverse edges and preserves optimality.
function augment(graph: Edge[][], start: number, sink: number): void {
  const distance: (bigint | undefined)[] = []
  const previous: Edge[] = []
  const queue = [start]
  const queued = new Set(queue)
  distance[start] = 0n
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i]!
    queued.delete(from)
    for (const edge of graph[from]!) {
      if (edge.capacity === 0) continue
      const next = distance[from]! + edge.cost
      const old = distance[edge.to]
      if (old !== undefined && old <= next) continue
      distance[edge.to] = next
      previous[edge.to] = edge
      if (edge.to !== sink && !queued.has(edge.to)) {
        queue.push(edge.to)
        queued.add(edge.to)
      }
    }
  }
  for (let node = sink; node !== start;) {
    const edge = previous[node]!
    const reverse = graph[node]![edge.reverse]!
    edge.capacity--
    reverse.capacity++
    node = reverse.to
  }
}

function allocate(loads: Load[], trains: Train[], chosen: Map<Load, Train>): void {
  if (!trains.length) return
  trains.sort((a, b) => compare(a.run, b.run))
  const n = loads.length
  const sink = n + trains.length
  const graph: Edge[][] = Array.from({ length: sink + 1 }, () => [])
  trains.forEach((train, j) => connect(graph, n + j, sink, train.slots, 0n))

  // Minimize (unassigned value, unassigned count, arrival sum, run vector).
  // Each place outweighs every possible combination of lower places.
  const base = BigInt(trains.length + 1)
  const arrivalUnit = base ** BigInt(n)
  const countUnit = (BigInt(n) * 1_000_000n + 1n) * arrivalUnit
  const valueUnit = BigInt(n + 1) * countUnit
  let place = arrivalUnit
  for (const [i, load] of loads.entries()) {
    place /= base
    connect(graph, i, sink, 1, BigInt(load.value) * valueUnit + countUnit + BigInt(trains.length) * place)
    for (const [j, train] of trains.entries()) {
      if (train.gate >= load.ready && train.arrival <= load.due) {
        connect(graph, i, n + j, 1, BigInt(train.arrival) * arrivalUnit + BigInt(j) * place)
      }
    }
    augment(graph, i, sink)
  }
  for (const [i, load] of loads.entries()) {
    const used = graph[i]!.find(edge => edge.to !== sink && edge.capacity === 0)
    if (used) chosen.set(load, trains[used.to - n]!)
  }
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const { at } = input
  const loads = snapshot(data.loads, at, row => row.box)
    .filter(row => row.state === 'booked')
    .sort((a, b) => compare(a.port, b.port) || compare(a.box, b.box))
  const alerts = snapshot(data.alerts, at, row => row.bulletin)
    .filter(row => row.state === 'issued')
    .sort((a, b) => compare(a.event, b.event))

  // Capacity is never shared between different (port, dest) groups.
  const groups = new Map<string, { loads: Load[], trains: Train[] }>()
  for (const load of loads) {
    const key = JSON.stringify([load.port, load.dest])
    let group = groups.get(key)
    if (!group) {
      group = { loads: [], trains: [] }
      groups.set(key, group)
    }
    group.loads.push(load)
  }
  for (const train of snapshot(data.trains, at, row => row.run)) {
    if (train.state !== 'listed' || train.gate < at) continue
    const group = groups.get(JSON.stringify([train.port, train.dest]))
    if (!group) continue
    const option: Train = { ...train, arrival: train.eta, alerts: [] }
    for (const alert of alerts) {
      if (alert.port !== train.port || (alert.target !== '*' && alert.target !== train.run)) continue
      if (alert.start <= train.gate && train.gate < alert.end) {
        option.slots = Math.max(0, option.slots - alert.loss)
        option.arrival += alert.delay
        option.alerts.push(alert.event)
      }
    }
    if (option.slots > 0 && option.arrival <= 1_000_000) group.trains.push(option)
  }
  const chosen = new Map<Load, Train>()
  for (const group of groups.values()) allocate(group.loads, group.trains, chosen)
  return {
    decisions: loads.map(load => {
      const train = chosen.get(load)
      return {
        load: load.event, train: train?.event ?? '', arrival: train?.arrival ?? -1,
        alerts: train?.alerts ?? [],
      }
    }),
  }
}
