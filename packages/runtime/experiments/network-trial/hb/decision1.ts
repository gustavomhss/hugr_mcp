import type { Rows } from './contract.js'
import { z } from 'zod'

const event = z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/)
export const output = z.strictObject({
  decisions: z.array(z.union([
    z.strictObject({ play: event, licence: event, cents: z.int().min(1).max(100_000) }),
    z.strictObject({ play: event, licence: z.literal('~'), cents: z.literal(0) }),
  ])),
})

function snapshot<T extends { rev: number, filed: number, state: string }>(
  rows: T[], at: number, key: (row: T) => [string, string],
): T[] {
  const latest = new Map<string, Map<string, T>>()
  for (const row of rows) {
    if (row.filed > at) continue
    const [a, b] = key(row)
    let group = latest.get(a)
    if (!group) latest.set(a, group = new Map<string, T>())
    const previous = group.get(b)
    if (!previous || row.rev > previous.rev) group.set(b, row)
  }
  return Array.from(latest.values()).flatMap(group =>
    Array.from(group.values()).filter(row => row.state === 'on'))
}

const byEvent = (a: { event: string }, b: { event: string }) =>
  a.event < b.event ? -1 : a.event > b.event ? 1 : 0

type Edge = { to: number, capacity: number, cost: bigint, reverse: number }

function connect(graph: Edge[][], from: number, to: number, capacity: number, cost: bigint): Edge {
  const edge = { to, capacity, cost, reverse: graph[to]!.length }
  graph[to]!.push({ to: from, capacity: 0, cost: -cost, reverse: graph[from]!.length })
  graph[from]!.push(edge)
  return edge
}

// Add one play to an optimal prefix. Reverse edges allow reassignment of
// earlier plays and can have negative cost, so relax until distances settle.
function allocate(graph: Edge[][], play: number, sink: number): void {
  const distance: (bigint | undefined)[] = []
  const parent: Edge[] = []
  const pending = new Set([play])
  distance[play] = 0n
  for (const from of pending) {
    pending.delete(from)
    for (const edge of graph[from]!) {
      if (!edge.capacity) continue
      const candidate = distance[from]! + edge.cost
      const previous = distance[edge.to]
      if (previous !== undefined && previous <= candidate) continue
      distance[edge.to] = candidate
      parent[edge.to] = edge
      if (edge.to !== sink) pending.add(edge.to)
    }
  }
  // Every play has an unconditional edge to the sink for no coverage.
  for (let node = sink; node !== play;) {
    const edge = parent[node]!
    const reverse = graph[node]![edge.reverse]!
    edge.capacity--
    reverse.capacity++
    node = reverse.to
  }
}

export function decide(data: Rows, input: { at: number }): z.output<typeof output> {
  const { at } = input
  const plays = snapshot(data.plays, at, p => [p.station, p.spin])
    .filter(p => p.aired <= at)
    .sort((a, b) => a.aired - b.aired || byEvent(a, b))
  const mandates = snapshot(data.mandates, at, m => [m.song, m.area])
  const licences = snapshot(data.licences, at, l => [l.issuer, l.permit]).sort(byEvent)

  const n = plays.length
  const sink = n + licences.length
  const graph: Edge[][] = Array.from({ length: sink + 1 }, () => [])
  licences.forEach((l, j) => connect(graph, n + j, sink, l.slots, 0n))

  // Minimize (uncovered seconds, total cents, assignment digits). A full
  // vector occupies less than one cent, and all fees less than one second.
  const base = BigInt(licences.length + 1)
  const cent = base ** BigInt(n)
  const second = (100_000n * BigInt(n) + 1n) * cent
  let place = cent
  const choices = plays.map((p, i) => {
    place /= base
    const issuer = mandates.find(m => m.song === p.song && m.area === p.area)?.issuer
    const options: { edge: Edge, licence: string, cents: number }[] = []
    licences.forEach((l, j) => {
      if (l.issuer !== issuer || l.area !== p.area ||
          (l.song !== '*' && l.song !== p.song) ||
          (l.station !== '*' && l.station !== p.station) ||
          p.aired < l.start || p.aired >= l.end) return
      const cents = l.rate * Math.ceil(p.seconds / 60)
      const cost = BigInt(cents) * cent + BigInt(j) * place
      options.push({ edge: connect(graph, i, n + j, 1, cost), licence: l.event, cents })
    })
    connect(graph, i, sink, 1, BigInt(p.seconds) * second + BigInt(licences.length) * place)
    allocate(graph, i, sink)
    return options
  })

  return {
    decisions: plays.map((p, i) => {
      const match = choices[i]!.find(option => option.edge.capacity === 0)
      return match
        ? { play: p.event, licence: match.licence, cents: match.cents }
        : { play: p.event, licence: '~', cents: 0 }
    }),
  }
}
