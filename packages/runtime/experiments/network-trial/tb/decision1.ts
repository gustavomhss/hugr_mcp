import type { Rows } from './contract.js'
import { z } from 'zod'

const event = z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/)
export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    play: event,
    licence: z.union([event, z.literal('~')]),
    cents: z.int().min(0).max(100_000),
  })),
})

function active<R extends { filed: number, rev: number, state: 'on' | 'off' }>(
  rows: R[], at: number, key: (row: R) => string,
): R[] {
  const winners = new Map<string, R>()
  for (const row of rows) {
    if (row.filed > at) continue
    const id = key(row)
    const previous = winners.get(id)
    if (!previous || previous.rev < row.rev) winners.set(id, row)
  }
  return [...winners.values()].filter(row => row.state === 'on')
}

function byEvent(a: { event: string }, b: { event: string }): number {
  return a.event < b.event ? -1 : a.event > b.event ? 1 : 0
}

type Edge = { from: number, to: number, capacity: number, cost: bigint, reverse: number }

function connect(graph: Edge[][], from: number, to: number, capacity: number, cost: bigint): Edge {
  const forward = { from, to, capacity, cost, reverse: graph[to]!.length }
  graph[to]!.push({ from: to, to: from, capacity: 0, cost: -cost, reverse: graph[from]!.length })
  graph[from]!.push(forward)
  return forward
}

// The preceding plays already have an optimal assignment, so there is no
// negative cycle. The shortest path can undo and reassign earlier choices
// using negative-cost reverse edges, yielding an optimum for the new prefix.
function augment(graph: Edge[][], start: number, sink: number): void {
  const distance = new Map<number, bigint>([[start, 0n]])
  const parent = new Map<number, Edge>()
  const pending = new Set([start])
  for (const node of pending) {
    pending.delete(node)
    const base = distance.get(node)!
    for (const edge of graph[node]!) {
      if (!edge.capacity) continue
      const cost = base + edge.cost
      const old = distance.get(edge.to)
      if (old !== undefined && cost >= old) continue
      distance.set(edge.to, cost)
      parent.set(edge.to, edge)
      if (edge.to !== sink) pending.add(edge.to)
    }
  }
  for (let node = sink; node !== start;) {
    const edge = parent.get(node)!
    edge.capacity--
    graph[node]![edge.reverse]!.capacity++
    node = edge.from
  }
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const { at } = input
  const scope = (row: { song: string, area: string }) => JSON.stringify([row.song, row.area])
  const issuers = new Map(active(data.mandates, at, scope).map(m => [scope(m), m.issuer] as const))
  const licences = active(data.licences, at, l => JSON.stringify([l.issuer, l.permit])).sort(byEvent)
  const plays = active(data.plays, at, p => JSON.stringify([p.station, p.spin]))
    .filter(p => p.aired <= at)
    .sort((a, b) => a.aired - b.aired || byEvent(a, b))

  // Minimize uncovered seconds, then cents, then the reference vector.
  // Each reference is one digit in event order, with the last digit value
  // reserved for "~". The entire vector costs less than a single cent.
  const radix = BigInt(licences.length + 1)
  const cent = radix ** BigInt(plays.length)
  const second = (100_000n * BigInt(plays.length) + 1n) * cent
  let place = cent

  const sink = plays.length + licences.length
  const graph: Edge[][] = Array.from({ length: sink + 1 }, () => [])
  licences.forEach((l, j) => connect(graph, plays.length + j, sink, l.slots, 0n))
  const choices = plays.map((play, i) => {
    place /= radix
    const issuer = issuers.get(scope(play))
    const options: { edge: Edge, licence: string, cents: number }[] = []
    licences.forEach((l, j) => {
      if (l.issuer !== issuer || l.area !== play.area ||
          (l.song !== '*' && l.song !== play.song) ||
          (l.station !== '*' && l.station !== play.station) ||
          play.aired < l.start || play.aired >= l.end) return
      const cents = l.rate * Math.ceil(play.seconds / 60)
      const cost = BigInt(cents) * cent + BigInt(j) * place
      const edge = connect(graph, i, plays.length + j, 1, cost)
      options.push({ edge, licence: l.event, cents })
    })
    const cost = BigInt(play.seconds) * second + BigInt(licences.length) * place
    options.push({ edge: connect(graph, i, sink, 1, cost), licence: '~', cents: 0 })
    augment(graph, i, sink)
    return options
  })

  return { decisions: choices.map((options, i) => {
    const { licence, cents } = options.find(option => option.edge.capacity === 0)!
    return { play: plays[i]!.event, licence, cents }
  }) }
}
