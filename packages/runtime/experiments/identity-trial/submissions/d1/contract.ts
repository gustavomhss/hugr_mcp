export const contract = 'ink/settle@1'
export const requirements = {
  pools: { history: 'all_revisions', unit: 'usd_cent', scope: 'press_run' },
  splits: { history: 'all_revisions', unit: 'basis_point', scope: 'series_plate_payee' }
} as const
export type Role = keyof typeof requirements

/**
 * In extra.ts import { requirements, type Feed, ... } from './contract.js'.
 * Export a named array, e.g. export const feeds: Feed[] = [
 *   { role: 'pools', profile: 'vendor/archive@1', tool: 'open_nodes',
 *     claims: requirements.pools, map: convertPool },
 *   { role: 'pools', profile: 'vendor/latest@1', tool: 'open_nodes',
 *     claims: { ...requirements.pools, history: 'latest_only' }, map: convertPool }
 * ]
 * Include each profile (including near misses) with its actual claims.
 * map(raw: unknown) validates one provider row and returns the plain canonical
 * object. Use object(raw, ['a','b']) for exact fields, tuple(value, length)
 * for arrays and integer(value, min, max) before arithmetic. Throw on any
 * malformed value. The contract revalidates every canonical field and key.
 * The adapter handles tool arguments, decoding and the complete envelope.
 */
export interface Feed {
  role: Role
  profile: string
  tool: 'read_text_file' | 'git_show' | 'open_nodes' | 'read_query'
  claims: { history: string; unit: string; scope: string }
  map: (raw: unknown) => unknown
}

export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
export function object<const K extends string>(raw: unknown, fields: readonly K[]): Record<K, unknown> {
  check(typeof raw === 'object' && raw !== null && !Array.isArray(raw) &&
    Object.keys(raw).length === fields.length && fields.every(k => Object.hasOwn(raw, k)),
    'Expected exact fields ' + fields.join(', '))
  return raw as Record<K, unknown>
}
export function tuple(value: unknown, length: number): unknown[] {
  check(Array.isArray(value) && value.length === length, 'Expected tuple length ' + length)
  return value
}
export function integer(value: unknown, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && min <= value && value <= max,
    'Expected safe integer in range')
  return value
}
function day(value: unknown): number {
  return integer(value, 0, 1_000_000)
}
function id(value: unknown): string {
  check(typeof value === 'string' && /^[A-Za-z0-9:_-]+$/.test(value), 'Invalid identifier')
  return value
}
function key(...parts: (string | number)[]): string {
  return JSON.stringify(parts)
}
function distinct(keys: string[]): void {
  check(new Set(keys).size === keys.length, 'Duplicate key')
}

export function parseInput(raw: unknown) {
  const input = object(raw, ['asOf', 'runs'])
  const asOf = day(input.asOf)
  check(Array.isArray(input.runs) && input.runs.length > 0, 'Expected requested runs')
  const runs = Array.from(input.runs, pair => {
    const [press, run] = tuple(pair, 2)
    return key(id(press), id(run))
  })
  distinct(runs)
  return { asOf, runs }
}

const shared = ['event', 'trace', 'series', 'plate', 'rev', 'posted', 'state'] as const
function common(row: Record<typeof shared[number], unknown>) {
  return {
    event: id(row.event), trace: id(row.trace), series: id(row.series), plate: id(row.plate),
    rev: integer(row.rev, 1), posted: day(row.posted)
  }
}
function poolRow(value: unknown) {
  const row = object(value, [...shared, 'press', 'run', 'used', 'cents'])
  const base = common(row)
  const used = day(row.used)
  check(used <= base.posted, 'Pool used after posting')
  const state = row.state
  check(state === 'LIVE' || state === 'VOID', 'Invalid pool state')
  return { ...base, press: id(row.press), run: id(row.run), used, cents: integer(row.cents, 0), state } as const
}
function splitRow(value: unknown) {
  const row = object(value, [...shared, 'payee', 'start', 'end', 'bps'])
  const start = day(row.start)
  const end = day(row.end)
  check(start < end, 'Invalid interval')
  const state = row.state
  check(state === 'ON' || state === 'OFF', 'Invalid split state')
  return { ...common(row), payee: id(row.payee), start, end, bps: integer(row.bps, 1, 10000), state } as const
}

type Pool = ReturnType<typeof poolRow>
type Split = ReturnType<typeof splitRow>
export interface Sources { pools: Pool[]; splits: Split[] }
export function pools(rows: unknown[], feed: Feed): Pool[] {
  const result = rows.map(row => poolRow(feed.map(row)))
  distinct(result.map(r => key(r.event)))
  distinct(result.map(r => key(r.press, r.run, r.rev)))
  distinct(result.map(r => key(r.trace)))
  return result
}
export function splits(rows: unknown[], feed: Feed): Split[] {
  const result = rows.map(row => splitRow(feed.map(row)))
  distinct(result.map(r => key(r.event)))
  distinct(result.map(r => key(r.series, r.plate, r.payee, r.rev)))
  distinct(result.map(r => key(r.trace)))
  return result
}

function winners<T extends Pool | Split>(rows: T[], asOf: number, identity: (row: T) => string) {
  const result = new Map<string, T>()
  for (const row of rows) {
    if (row.posted > asOf) continue
    const k = identity(row)
    if ((result.get(k)?.rev ?? 0) < row.rev) result.set(k, row)
  }
  return result
}

type Payment = [string, number]
function byPayee(a: {payee: string}, b: {payee: string}): number {
  return a.payee < b.payee ? -1 : a.payee > b.payee ? 1 : 0
}
function allocate(cents: number, participants: Split[]): Payment[] {
  const total = BigInt(cents)
  const shares = participants.map(({payee, bps}) => {
    const product = total * BigInt(bps)
    return { payee, amount: product / 10000n, remainder: Number(product % 10000n) }
  })
  const leftover = total - shares.reduce((sum, s) => sum + s.amount, 0n)
  const ranked = [...shares].sort((a, b) => b.remainder - a.remainder || byPayee(a, b))
  for (const share of ranked.slice(0, Number(leftover))) share.amount++
  return shares.map(s => [s.payee, Number(s.amount)])
}

interface Decision {
  status: 'MISSING' | 'VOID' | 'EMPTY' | 'SHORT' | 'OVER' | 'PAY'
  pool: string | null
  splits: string[]
  payments: Payment[]
}
export function decide({asOf, runs}: ReturnType<typeof parseInput>, sources: Sources) {
  const current = winners(sources.pools, asOf, p => key(p.press, p.run))
  const credits = winners(sources.splits, asOf, s => key(s.series, s.plate, s.payee))
  const groups = new Map<string, Split[]>()
  for (const row of credits.values()) {
    const k = key(row.series, row.plate)
    const group = groups.get(k) ?? []
    group.push(row)
    groups.set(k, group)
  }
  for (const group of groups.values()) group.sort(byPayee)
  const decisions = runs.map((run): Decision => {
    const p = current.get(run)
    if (!p) return { status: 'MISSING', pool: null, splits: [], payments: [] }
    const pool = p.event
    if (p.state === 'VOID') return { status: 'VOID', pool, splits: [], payments: [] }
    const group = groups.get(key(p.series, p.plate)) ?? []
    const events = group.map(s => s.event)
    const active = group.filter(s => s.state === 'ON' && s.start <= p.used && p.used < s.end)
    const total = active.reduce((sum, s) => sum + s.bps, 0)
    const status = !active.length ? 'EMPTY' : total < 10000 ? 'SHORT' : total > 10000 ? 'OVER' : 'PAY'
    return { status, pool, splits: events, payments: status === 'PAY' ? allocate(p.cents, active) : [] }
  })
  return { decisions }
}
