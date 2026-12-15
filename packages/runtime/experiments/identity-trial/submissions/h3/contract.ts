import { define, source, z } from './sdk.js'

const id = z.string().regex(/^[A-Za-z0-9._:|-]+$/)
const natural = z.int().nonnegative()
const limit = 10_000_000_000
const point = { grid: id, port: id }
const slot = z.strictObject({ ...point, start: natural.multipleOf(15) })
type Slot = z.output<typeof slot>

function ascii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function order(a: Slot, b: Slot): number {
  return a.start - b.start || ascii(a.grid, b.grid) || ascii(a.port, b.port)
}

function distinct(slots: Slot[]): boolean {
  const sorted = [...slots].sort(order)
  return sorted.every((s, i) => i === 0 || order(sorted[i - 1]!, s) !== 0)
}

const input = z.strictObject({
  cutoff: natural,
  slots: z.array(slot).min(1).refine(distinct, 'Duplicate slot'),
})

const revision = { event: id, audit: id, posted: natural }
const meter = z.strictObject({
  ...revision, ...slot.shape,
  state: z.enum(['actual', 'estimate', 'void']),
  amount: natural.max(limit),
  unit: z.enum(['mWh', 'Wh']),
}).refine(m => milliWh(m) <= limit, 'Amount exceeds limit in mWh')

const offer = z.strictObject({
  ...revision, ...point, plan: id,
  state: z.enum(['live', 'withdrawn']),
  from: natural, to: natural,
  rate: natural.max(limit),
  basis: z.enum(['kWh', 'MWh']),
  cap: natural.max(limit),
}).refine(o => o.from < o.to, 'Invalid offer band')

const decision = z.strictObject({
  result: z.enum(['missing', 'void', 'estimate', 'empty', 'uncovered', 'limited', 'sold']),
  meter: id.nullable(),
  offers: z.array(id),
  winner: id.nullable(),
  micros: natural,
})

type Meter = z.output<typeof meter>
type Offer = z.output<typeof offer>
type Decision = z.output<typeof decision>

function milliWh(m: { amount: number, unit: 'mWh' | 'Wh' }): number {
  return m.unit === 'Wh' ? m.amount * 1000 : m.amount
}

function perMWh(o: Offer): number {
  return o.basis === 'kWh' ? o.rate * 1000 : o.rate
}

function rank(a: Offer, b: Offer): number {
  return perMWh(b) - perMWh(a) || a.to - b.to || ascii(a.plan, b.plan)
}

function payout(amount: number, offer: Offer): number {
  const product = BigInt(amount) * BigInt(perMWh(offer))
  const divisor = 1_000_000_000n
  const whole = product / divisor
  const twiceRemainder = 2n * (product % divisor)
  const up = twiceRemainder > divisor || (twiceRemainder === divisor && whole % 2n === 1n)
  return Number(up ? whole + 1n : whole)
}

type Connection = { meters: Map<number, Meter>, offers: Map<string, Offer> }

function latest<K, R extends { posted: number }>(index: Map<K, R>, key: K, row: R): void {
  const old = index.get(key)
  if (!old || row.posted > old.posted) index.set(key, row)
}

function settleSlot(
  start: number, connection: Connection, remaining: Map<string, number>,
): Decision {
  const reading = connection.meters.get(start)
  const base = { meter: reading?.event ?? null, offers: [], winner: null, micros: 0 }
  if (!reading) return { ...base, result: 'missing' }
  if (reading.state !== 'actual') return { ...base, result: reading.state }
  const amount = milliWh(reading)
  if (amount === 0) return { ...base, result: 'empty' }

  const ranked = [...connection.offers.values()]
    .filter(o => o.state === 'live' && o.from <= start && start <= o.to - 15)
    .sort(rank)
  if (!ranked.length) return { ...base, result: 'uncovered' }
  const offers = ranked.map(o => o.event)
  for (const o of ranked) {
    const balance = remaining.get(o.event) ?? o.cap
    if (balance < amount) continue
    remaining.set(o.event, balance - amount)
    return { result: 'sold', meter: reading.event, offers, winner: o.event, micros: payout(amount, o) }
  }
  return { ...base, offers, result: 'limited' }
}

function settle(
  data: { meters: Meter[], offers: Offer[] },
  { cutoff, slots }: z.output<typeof input>,
): { decisions: Decision[] } {
  const grids = new Map<string, Map<string, Connection>>()
  function connection({ grid, port }: { grid: string, port: string }): Connection {
    let ports = grids.get(grid)
    if (!ports) {
      ports = new Map<string, Connection>()
      grids.set(grid, ports)
    }
    let entry = ports.get(port)
    if (!entry) {
      entry = { meters: new Map(), offers: new Map() }
      ports.set(port, entry)
    }
    return entry
  }

  // Select complete revisions before checking state or interval coverage.
  for (const m of data.meters) {
    if (m.posted <= cutoff) latest(connection(m).meters, m.start, m)
  }
  for (const o of data.offers) {
    if (o.posted <= cutoff) latest(connection(o).offers, o.plan, o)
  }

  const remaining = new Map<string, number>()
  const decisions: Decision[] = []
  const schedule = slots.map((s, index) => ({ s, index })).sort((a, b) => order(a.s, b.s))
  for (const { s, index } of schedule) {
    decisions[index] = settleSlot(s.start, connection(s), remaining)
  }
  return { decisions }
}

export const contract = define('harbor/settle@1', input, {
  meters: source(
    { direction: 'export', history: 'all', clock: 'receipt', interval: 'start' },
    meter,
    { event: ['event'], history: ['grid', 'port', 'start', 'posted'], audit: ['audit'] },
  ),
  offers: source(
    { market: 'export', history: 'all', clock: 'receipt', quota: 'batch' },
    offer,
    { event: ['event'], history: ['grid', 'port', 'plan', 'posted'], audit: ['audit'] },
  ),
}, z.strictObject({ decisions: z.array(decision) }), settle)
