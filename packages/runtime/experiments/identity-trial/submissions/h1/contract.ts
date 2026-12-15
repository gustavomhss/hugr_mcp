import { define, source, z } from './sdk.js'

const id = z.string().regex(/^[A-Za-z0-9:_-]+$/)
const day = z.int().min(0).max(1_000_000)
const money = z.int().nonnegative()
const runKey = z.tuple([id, id])
type Run = z.infer<typeof runKey>

function distinctRuns(runs: Run[]): boolean {
  const seen = new Map<string, Set<string>>()
  for (const [press, run] of runs) {
    const printed = seen.get(press) ?? new Set<string>()
    if (printed.has(run)) return false
    printed.add(run)
    seen.set(press, printed)
  }
  return true
}

const request = z.strictObject({
  asOf: day,
  runs: z.array(runKey).min(1).refine(distinctRuns, 'Duplicate press and run'),
})

const posting = {
  event: id,
  trace: id,
  rev: z.int().positive(),
  posted: day,
  series: id,
  plate: id,
}

const pool = z.strictObject({
  ...posting,
  press: id,
  run: id,
  used: day,
  cents: money,
  state: z.enum(['LIVE', 'VOID']),
}).refine(row => row.used <= row.posted, 'Usage follows posting')

const split = z.strictObject({
  ...posting,
  payee: id,
  start: day,
  end: day,
  bps: z.int().min(1).max(10_000),
  state: z.enum(['ON', 'OFF']),
}).refine(row => row.start < row.end, 'Invalid split interval')

const decision = z.strictObject({
  status: z.enum(['MISSING', 'VOID', 'EMPTY', 'SHORT', 'OVER', 'PAY']),
  pool: id.nullable(),
  splits: z.array(id),
  payments: z.array(z.tuple([id, money])),
})

type Pool = z.infer<typeof pool>
type Split = z.infer<typeof split>
type Decision = z.infer<typeof decision>
type Ledger = { pools: Pool[], splits: Split[] }

function group<T>(index: Map<string, Map<string, T>>, key: string): Map<string, T> {
  let entries = index.get(key)
  if (!entries) {
    entries = new Map<string, T>()
    index.set(key, entries)
  }
  return entries
}

function keepLatest<T extends {rev: number}>(entries: Map<string, T>, key: string, row: T): void {
  const prior = entries.get(key)
  if (!prior || prior.rev < row.rev) entries.set(key, row)
}

function byPayee(a: {payee: string}, b: {payee: string}): number {
  return a.payee === b.payee ? 0 : a.payee < b.payee ? -1 : 1
}

// Input is already in payee order. Rank a copy so payouts retain that order.
function allocate(cents: number, participants: Split[]): Decision['payments'] {
  const shares = participants.map(({ payee, bps }) => {
    const product = BigInt(cents) * BigInt(bps)
    return { payee, amount: product / 10_000n, remainder: Number(product % 10_000n) }
  })
  let left = BigInt(cents)
  for (const share of shares) left -= share.amount
  const ranked = [...shares].sort((a, b) => b.remainder - a.remainder || byPayee(a, b))
  for (const share of ranked) {
    if (left === 0n) break
    share.amount++
    left--
  }
  return shares.map(({ payee, amount }): [string, number] => [payee, Number(amount)])
}

function settle(rows: Ledger, input: z.infer<typeof request>): { decisions: Decision[] } {
  const pools = new Map<string, Map<string, Pool>>()
  const splits = new Map<string, Map<string, Map<string, Split>>>()
  for (const row of rows.pools) {
    if (row.posted <= input.asOf) keepLatest(group(pools, row.press), row.run, row)
  }
  for (const row of rows.splits) {
    if (row.posted > input.asOf) continue
    keepLatest(group(group(splits, row.series), row.plate), row.payee, row)
  }

  const decisions = input.runs.map(([press, run]: Run): Decision => {
    const winner = pools.get(press)?.get(run)
    if (!winner) return { status: 'MISSING', pool: null, splits: [], payments: [] }
    if (winner.state === 'VOID') {
      return { status: 'VOID', pool: winner.event, splits: [], payments: [] }
    }

    const credits = splits.get(winner.series)?.get(winner.plate)
    const ordered = credits ? Array.from(credits.values()).sort(byPayee) : []
    const result = { pool: winner.event, splits: ordered.map(row => row.event) }
    const active = ordered.filter(row =>
      row.state === 'ON' && row.start <= winner.used && winner.used < row.end)
    if (!active.length) return { ...result, status: 'EMPTY', payments: [] }
    const total = active.reduce((sum, row) => sum + row.bps, 0)
    if (total !== 10_000) {
      return { ...result, status: total < 10_000 ? 'SHORT' : 'OVER', payments: [] }
    }
    return { ...result, status: 'PAY', payments: allocate(winner.cents, active) }
  })
  return { decisions }
}

export const contract = define('ink/settle@1', request, {
  pools: source(
    { history: 'all_revisions', unit: 'usd_cent', scope: 'press_run' },
    pool,
    { event: ['event'], history: ['press', 'run', 'rev'], trace: ['trace'] },
  ),
  splits: source(
    { history: 'all_revisions', unit: 'basis_point', scope: 'series_plate_payee' },
    split,
    { event: ['event'], history: ['series', 'plate', 'payee', 'rev'], trace: ['trace'] },
  ),
}, z.strictObject({ decisions: z.array(decision) }), settle)
