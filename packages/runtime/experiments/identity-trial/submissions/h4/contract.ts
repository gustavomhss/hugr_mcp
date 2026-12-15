import { define, source, z } from './sdk.js'

const id = z.string().regex(/^[A-Z0-9][A-Z0-9:|-]{0,31}$/)
const station = z.string().regex(/^[A-Z]{3}$/)
const minute = z.int().min(0).max(1439)
const money = z.int().min(0).max(999999)
const input = z.strictObject({
  asOf: minute,
  transfer: z.int().min(1).max(120),
})

const common = {
  event: id, audit: id, rev: z.int().min(1).max(9999),
  posted: minute, from: station, to: station,
}
const party = z.strictObject({
  ...common,
  agency: id, ref: id, state: z.enum(['WAIT', 'VOID']),
  rank: z.int().min(1).max(9), size: z.int().min(1).max(99),
  ready: minute, by: minute, budget: money,
}).refine(row => row.from !== row.to && row.ready < row.by)

const train = z.strictObject({
  ...common,
  rail: id, run: id, state: z.enum(['RUN', 'OFF']),
  depart: minute, arrive: minute, seats: z.int().min(0).max(999), cents: money,
}).refine(row => row.from !== row.to && row.depart < row.arrive)

const sources = {
  parties: source(
    { population: 'disrupted', history: 'all', budget: 'whole_party' },
    party,
    { event: ['event'], history: ['agency', 'ref', 'rev'], audit: ['audit'] },
  ),
  trains: source(
    { service: 'nonstop', history: 'all', seats: 'remaining' },
    train,
    { event: ['event'], history: ['rail', 'run', 'rev'], audit: ['audit'] },
  ),
}

const decision = z.strictObject({
  request: id,
  status: z.enum(['VOID', 'BOOK', 'FULL', 'NONE']),
  legs: z.array(id).max(3),
  cost: money,
}).refine(row => row.legs.length > 0
  ? row.status === 'BOOK' || row.status === 'FULL'
  : (row.status === 'VOID' || row.status === 'NONE') && row.cost === 0)
const output = z.strictObject({ decisions: z.array(decision) })

type Party = z.output<typeof party>
type Train = z.output<typeof train>
type Input = z.output<typeof input>
type Decision = z.output<typeof decision>
type Journey = { legs: Train[], arrival: number, cost: number }

function visible<T extends { rev: number, posted: number }>(
  rows: T[], asOf: number, scope: (row: T) => [string, string],
): T[] {
  const groups = new Map<string, Map<string, T>>()
  for (const row of rows) {
    if (row.posted > asOf) continue
    const [owner, code] = scope(row)
    let entries = groups.get(owner)
    if (!entries) {
      entries = new Map<string, T>()
      groups.set(owner, entries)
    }
    const current = entries.get(code)
    if (!current || row.rev > current.rev) entries.set(code, row)
  }
  return Array.from(groups.values()).flatMap(entries => Array.from(entries.values()))
}

function ascii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function compare(a: Journey, b: Journey): number {
  const order = a.arrival - b.arrival || a.cost - b.cost || a.legs.length - b.legs.length
  if (order) return order
  for (let i = 0; i < a.legs.length; i++) {
    const diff = ascii(a.legs[i]!.event, b.legs[i]!.event)
    if (diff) return diff
  }
  return 0
}

function allocate(
  p: Party, departures: Map<string, Train[]>, options: Input,
): Decision {
  const request = p.event
  if (p.state === 'VOID') return { request, status: 'VOID', legs: [], cost: 0 }

  const best: { available?: Journey, any?: Journey } = {}
  const visited = new Set([p.from])
  function explore(at: string, earliest: number, legs: Train[], cost: number): void {
    for (const leg of departures.get(at) ?? []) {
      if (leg.depart < earliest || leg.arrive > p.by || visited.has(leg.to)) continue
      const total = cost + p.size * leg.cents
      if (total > p.budget) continue
      const path = [...legs, leg]
      if (leg.to === p.to) {
        const journey = { legs: path, arrival: leg.arrive, cost: total }
        if (!best.any || compare(journey, best.any) < 0) best.any = journey
        if (path.every(t => t.seats >= p.size) &&
            (!best.available || compare(journey, best.available) < 0)) {
          best.available = journey
        }
      } else if (path.length < 3) {
        visited.add(leg.to)
        explore(leg.to, leg.arrive + options.transfer, path, total)
        visited.delete(leg.to)
      }
    }
  }
  explore(p.from, Math.max(p.ready, options.asOf), [], 0)

  const chosen = best.available ?? best.any
  if (!chosen) return { request, status: 'NONE', legs: [], cost: 0 }
  if (best.available) {
    for (const leg of chosen.legs) leg.seats -= p.size
  }
  return {
    request, status: best.available ? 'BOOK' : 'FULL',
    legs: chosen.legs.map(t => t.event), cost: chosen.cost,
  }
}

function decide(rows: { parties: Party[], trains: Train[] }, options: Input): z.output<typeof output> {
  const parties = visible(rows.parties, options.asOf, p => [p.agency, p.ref])
  parties.sort((a, b) => a.rank - b.rank || ascii(a.event, b.event))

  const departures = new Map<string, Train[]>()
  for (const t of visible(rows.trains, options.asOf, t => [t.rail, t.run])) {
    if (t.state === 'OFF') continue
    const outgoing = departures.get(t.from) ?? []
    // Reserve seats on private copies so the normalized evidence stays intact.
    outgoing.push({ ...t })
    departures.set(t.from, outgoing)
  }
  return { decisions: parties.map(p => allocate(p, departures, options)) }
}

export const contract = define('rail/rescue@1', input, sources, output, decide)
