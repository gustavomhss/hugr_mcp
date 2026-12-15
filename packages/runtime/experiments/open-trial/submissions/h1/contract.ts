import { define, source, z } from './sdk.js'

const evidence = z.string().regex(/^[A-Z][A-Z0-9]{0,15}$/)
const numberCode = z.string().regex(/^[0-9]{4}$/)
const priority = z.int().min(1).max(999)
const minute = z.int().min(0).max(99_999_999)
const grams = z.int().min(0).max(99_999_999)
const millimetres = z.int().min(0).max(99_999)

const order = z.strictObject({ ref: evidence, rank: priority, lot: numberCode, run: numberCode })
type Order = z.output<typeof order>
const request = z.strictObject({
  asOf: minute,
  orders: z.array(order).min(1).refine((orders: Order[]) =>
    new Set(orders.map((o: Order) => o.ref)).size === orders.length, 'Duplicate order ref'),
})

const common = {
  id: evidence,
  rev: priority,
  seen: minute,
  port: z.string().regex(/^[0-9]{3}$/),
  height: z.enum(['standard', 'tall']),
}
const trailer = z.strictObject({
  ...common, lot: numberCode, state: z.enum(['clear', 'held', 'void']),
  ready: minute, g: grams.min(1), mm: millimetres.min(1),
})
const sailing = z.strictObject({
  ...common, run: numberCode, state: z.enum(['open', 'closed', 'void']),
  depart: minute, g: grams, mm: millimetres,
})
type Trailer = z.output<typeof trailer>
type Sailing = z.output<typeof sailing>

const sources = {
  trailers: source(
    { entity: 'lot', history: 'all_revisions', mass: 'gross', length: 'including_hitch' },
    trailer, (t: Trailer) => [t.id, `${t.lot}:${t.rev}`]),
  sailings: source(
    { entity: 'run', history: 'all_revisions', mass: 'free_payload', length: 'free_lane' },
    sailing, (s: Sailing) => [s.id, `${s.run}:${s.rev}`]),
}

const decision = z.strictObject({
  ref: evidence,
  code: z.enum([
    'lot_unknown', 'lot_void', 'held', 'run_unknown', 'run_void', 'closed',
    'departed', 'port', 'late', 'height', 'taken', 'payload', 'lane', 'board',
  ]),
  lotId: evidence.nullable(),
  runId: evidence.nullable(),
  left: z.tuple([grams, millimetres]).nullable(),
})
type Decision = z.output<typeof decision>
const answer = z.strictObject({ decisions: z.array(decision).min(1) })

function latest<T extends { rev: number, seen: number }>(
  rows: readonly T[], asOf: number, key: (row: T) => string,
): Map<string, T> {
  const selected = new Map<string, T>()
  for (const row of rows) {
    if (row.seen > asOf) continue
    const id = key(row)
    if (row.rev > (selected.get(id)?.rev ?? 0)) {
      // Run balances change during the simulation. Preserve the original evidence.
      selected.set(id, { ...row })
    }
  }
  return selected
}

function classify(
  lot: Trailer | undefined, run: Sailing | undefined, asOf: number, taken: ReadonlySet<string>,
): Decision['code'] {
  if (!lot) return 'lot_unknown'
  if (lot.state === 'void') return 'lot_void'
  if (lot.state === 'held') return 'held'
  if (!run) return 'run_unknown'
  if (run.state === 'void') return 'run_void'
  if (run.state === 'closed') return 'closed'
  if (run.depart <= asOf) return 'departed'
  if (lot.port !== run.port) return 'port'
  if (lot.ready > run.depart) return 'late'
  if (lot.height === 'tall' && run.height === 'standard') return 'height'
  if (taken.has(lot.lot)) return 'taken'
  if (lot.g > run.g) return 'payload'
  if (lot.mm > run.mm) return 'lane'
  return 'board'
}

function compareOrders([, a]: [number, Order], [, b]: [number, Order]): number {
  return a.rank - b.rank || (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0)
}

function decide(
  rows: { trailers: Trailer[], sailings: Sailing[] }, input: z.output<typeof request>,
): z.input<typeof answer> {
  const lots = latest(rows.trailers, input.asOf, (row: Trailer) => row.lot)
  const runs = latest(rows.sailings, input.asOf, (row: Sailing) => row.run)
  const taken = new Set<string>()
  const decisions = new Array<Decision>(input.orders.length)
  for (const [index, o] of [...input.orders.entries()].sort(compareOrders)) {
    const lot = lots.get(o.lot)
    const run = runs.get(o.run)
    const code = classify(lot, run, input.asOf, taken)
    let left: Decision['left'] = null
    if (code === 'board' && lot && run) {
      taken.add(o.lot)
      run.g -= lot.g
      run.mm -= lot.mm
      left = [run.g, run.mm]
    }
    decisions[index] = { ref: o.ref, code, lotId: lot?.id ?? null, runId: run?.id ?? null, left }
  }
  return { decisions }
}

export const contract = define('quay/boarding@1', request, sources, answer, decide)
