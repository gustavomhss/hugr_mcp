export const contractId = 'quay/boarding@1'
export const roles = ['trailers', 'sailings'] as const
export type Role = typeof roles[number]
export const required = {
  trailers: { entity: 'lot', history: 'all_revisions', mass: 'gross', length: 'including_hitch' },
  sailings: { entity: 'run', history: 'all_revisions', mass: 'free_payload', length: 'free_lane' },
} as const

/**
 * In extra.ts import { required, type Feed } from './contract.js' and export
 * const feeds: Feed[] = [ ... ]. Supply one entry per profile, including
 * alternatives. For each, set profile (the unique ID), role, tool (a key
 * in tools.json), claims (e.g. { ...required.trailers, mass: 'net' } for
 * a net journal), and map(row). map is synchronous, pure, and validates
 * the entire provider layout, including nested keys and all encodings.
 * Return one canonical object per raw row. The host checks canonical
 * keys, types, ranges and uniqueness. It concatenates the feeds arrays.
 * Helpers below throw on invalid records, tuples, strings and integers.
 */
export interface Feed {
  profile: string
  role: Role
  tool: 'read_text_file' | 'git_show' | 'open_nodes' | 'read_query'
  claims: Readonly<Record<string, string>>
  map(row: unknown): unknown
}

export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}

export function record(value: unknown, keys?: readonly string[]): Record<string, unknown> {
  check(value !== null && typeof value === 'object' && !Array.isArray(value), 'Expected an object')
  if (keys) {
    check(Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k)), 'Unexpected keys')
  }
  return value as Record<string, unknown>
}

export function tuple(value: unknown, length: number): unknown[] {
  check(Array.isArray(value) && value.length === length, 'Invalid tuple')
  return value
}

export function str(value: unknown, format?: RegExp): string {
  check(typeof value === 'string' && value.length > 0 && (!format || format.test(value)), 'Invalid string')
  return value
}

export function integer(value: unknown, min: number, max: number): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max, 'Invalid integer')
  return value
}

const idPattern = /^[A-Z][A-Z0-9]{0,15}$/
const keyPattern = /^[0-9]{4}$/
const limit = 99999999

interface Order { ref: string; rank: number; lot: string; run: string }
interface Input { asOf: number; orders: Order[] }

export function parseInput(value: unknown): Input {
  const input = record(value, ['asOf', 'orders'])
  const asOf = integer(input.asOf, 0, limit)
  check(Array.isArray(input.orders) && input.orders.length > 0, 'Missing orders')
  const refs = new Set<string>()
  const orders = Array.from(input.orders, (item: unknown) => {
    const raw = record(item, ['ref', 'rank', 'lot', 'run'])
    const ref = str(raw.ref, idPattern)
    check(!refs.has(ref), 'Duplicate ref')
    refs.add(ref)
    return {
      ref, rank: integer(raw.rank, 1, 999),
      lot: str(raw.lot, keyPattern), run: str(raw.run, keyPattern),
    }
  })
  return { asOf, orders }
}

const baseKeys = ['id', 'rev', 'seen', 'port', 'height', 'g', 'mm', 'state']
function common(row: Record<string, unknown>, min: number) {
  const height = row.height
  check(height === 'standard' || height === 'tall', 'Invalid height')
  return {
    id: str(row.id, idPattern),
    rev: integer(row.rev, 1, 999),
    seen: integer(row.seen, 0, limit),
    port: str(row.port, /^[0-9]{3}$/),
    height, g: integer(row.g, min, limit), mm: integer(row.mm, min, 99999),
  } as const
}

function trailer(value: unknown) {
  const row = record(value, [...baseKeys, 'lot', 'ready'])
  const state = row.state
  check(state === 'clear' || state === 'held' || state === 'void', 'Invalid lot state')
  return { ...common(row, 1), lot: str(row.lot, keyPattern), state, ready: integer(row.ready, 0, limit) } as const
}

function sailing(value: unknown) {
  const row = record(value, [...baseKeys, 'run', 'depart'])
  const state = row.state
  check(state === 'open' || state === 'closed' || state === 'void', 'Invalid run state')
  return { ...common(row, 0), run: str(row.run, keyPattern), state, depart: integer(row.depart, 0, limit) } as const
}

type Trailer = ReturnType<typeof trailer>
type Sailing = ReturnType<typeof sailing>
export interface Sources { trailers: Trailer[]; sailings: Sailing[] }

export function normalize(role: 'trailers', rows: unknown[], feed: Feed): Trailer[]
export function normalize(role: 'sailings', rows: unknown[], feed: Feed): Sailing[]
export function normalize(role: Role, rows: unknown[], feed: Feed): (Trailer | Sailing)[] {
  const ids = new Set<string>()
  const revisions = new Set<string>()
  return rows.map(raw => {
    const mapped = feed.map(raw)
    const row = role === 'trailers' ? trailer(mapped) : sailing(mapped)
    const revision = ('lot' in row ? row.lot : row.run) + '/' + row.rev
    check(!ids.has(row.id) && !revisions.has(revision), 'Duplicate evidence')
    ids.add(row.id)
    revisions.add(revision)
    return row
  })
}

function latest<T extends Trailer | Sailing>(rows: T[], key: (row: T) => string, asOf: number) {
  const selected = new Map<string, T>()
  for (const row of rows) {
    if (row.seen > asOf) continue
    const k = key(row)
    if ((selected.get(k)?.rev ?? 0) < row.rev) selected.set(k, row)
  }
  return selected
}

interface Decision {
  ref: string
  code: string
  lotId: string | null
  runId: string | null
  left: [number, number] | null
}

export function decide({ asOf, orders }: Input, sources: Sources) {
  const lots = latest(sources.trailers, row => row.lot, asOf)
  const runs = latest(sources.sailings, row => row.run, asOf)
  const remaining = new Map<string, { g: number; mm: number }>()
  for (const [key, {g, mm}] of runs) remaining.set(key, { g, mm })
  const taken = new Set<string>()
  const decisions: Decision[] = []
  const priority = orders.map((order, index) => ({ order, index }))
  priority.sort(({ order: a }, { order: b }) => a.rank - b.rank || (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0))
  for (const { order, index } of priority) {
    const { ref, lot, run } = order
    const t = lots.get(lot)
    const s = runs.get(run)
    const free = remaining.get(run)
    let code: string
    let left: Decision['left'] = null
    if (!t) code = 'lot_unknown'
    else if (t.state === 'void') code = 'lot_void'
    else if (t.state === 'held') code = 'held'
    else if (!s || !free) code = 'run_unknown'
    else if (s.state === 'void') code = 'run_void'
    else if (s.state === 'closed') code = 'closed'
    else if (s.depart <= asOf) code = 'departed'
    else if (t.port !== s.port) code = 'port'
    else if (t.ready > s.depart) code = 'late'
    else if (t.height === 'tall' && s.height === 'standard') code = 'height'
    else if (taken.has(lot)) code = 'taken'
    else if (t.g > free.g) code = 'payload'
    else if (t.mm > free.mm) code = 'lane'
    else {
      code = 'board'
      taken.add(lot)
      free.g -= t.g
      free.mm -= t.mm
      left = [free.g, free.mm]
    }
    decisions[index] = { ref, code, lotId: t?.id ?? null, runId: s?.id ?? null, left }
  }
  return { decisions }
}
