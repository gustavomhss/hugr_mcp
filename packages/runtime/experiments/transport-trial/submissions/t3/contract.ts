export const contractId = 'forge/press@1'
export const claims = {
  orders: { scope: 'site_job', history: 'including_void', due: 'inclusive_finish' },
  routes: { scope: 'site_part_model', history: 'including_off', duration: 'nominal_seconds' },
  slots: { scope: 'site_press_slot', history: 'including_hold', speed: 'percent_of_nominal' },
} as const

type History = { event: string, site: string, tick: number, ref: string }
export type Order = History & {
  job: string, part: string, ready: number, due: number,
  tier: 'rush' | 'normal', state: 'live' | 'void'
}
export type Route = History & {
  part: string, model: string, seconds: number, mode: 'main' | 'alt' | 'off'
}
export type Slot = History & {
  press: string, slot: string, model: string, open: number, close: number,
  speed: number, state: 'free' | 'hold'
}
export type Sources = { orders: Order[], routes: Route[], slots: Slot[] }
export type Claims = Readonly<Record<string, string>>
export type Feed = {
  profile: string
  tool: 'read_text_file' | 'git_show' | 'open_nodes' | 'read_query'
  claims: Claims
  decode: (raw: unknown) => Order | Route | Slot
}

/**
 * In extra.ts import {claims, type Feed, type Order, ...} from './contract.js'.
 * Implement e.g. function decodeOrder(raw: unknown): Order using the helpers
 * below. Check the exact raw layout, codes and units before converting.
 * The contract validates canonical fields, bounds and all keys after decoding.
 * Export one entry per profile, including incompatible profiles, e.g.
 * export const feeds: Feed[] = [
 *   {profile: 'new', tool: 'read_query', claims: claims.orders, decode: decodeOrder},
 *   {profile: 'other', tool: 'read_query',
 *    claims: {...claims.orders, due: 'latest_start'}, decode: decodeOrder}
 * ]
 * Supply actual claims for each profile. No transport or selection logic here.
 */
export function object<K extends string>(value: unknown, ...keys: K[]): Record<K, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)
      || Object.keys(value).length !== keys.length
      || !keys.every(k => Object.prototype.hasOwnProperty.call(value, k))) {
    throw new Error('Expected object with fields ' + keys.join(', '))
  }
  return value as Record<K, unknown>
}

export function tuple(value: unknown, length: number): unknown[] {
  if (!Array.isArray(value) || value.length !== length) throw new Error('Invalid tuple')
  return value
}

export function id(value: unknown): string {
  if (typeof value !== 'string' || !value.length || /[^A-Za-z0-9:_-]/.test(value)) {
    throw new Error('Invalid identifier')
  }
  return value
}

export function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error('Integer out of range')
  }
  return value
}

export function bool(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new Error('Expected boolean')
  return value
}

export function oneOf<T extends string>(value: unknown, ...valid: T[]): T {
  for (const option of valid) if (value === option) return option
  throw new Error('Invalid code')
}

type Input = { asOf: number, allowAlt: boolean }
export function parseInput(value: unknown): Input {
  const v = object(value, 'asOf', 'allowAlt')
  return { asOf: integer(v.asOf, 0, 1000000), allowAlt: bool(v.allowAlt) }
}

function history(v: Record<keyof History, unknown>): History {
  return { event: id(v.event), site: id(v.site), tick: integer(v.tick, 0, 1000000), ref: id(v.ref) }
}

type Role<T extends History> = {
  claims: Claims
  parse: (value: unknown) => T
  identity: (row: T) => string[]
}

export const orders: Role<Order> = {
  claims: claims.orders,
  identity: r => [r.site, r.job],
  parse(value): Order {
    const v = object(value, 'event', 'site', 'job', 'tick', 'ref', 'part', 'ready', 'due', 'tier', 'state')
    const ready = integer(v.ready, 0, 1439)
    return {
      ...history(v), job: id(v.job), part: id(v.part), ready, due: integer(v.due, ready + 1, 1440),
      tier: oneOf(v.tier, 'rush', 'normal'), state: oneOf(v.state, 'live', 'void')
    }
  }
}

export const routes: Role<Route> = {
  claims: claims.routes,
  identity: r => [r.site, r.part, r.model],
  parse(value): Route {
    const v = object(value, 'event', 'site', 'part', 'model', 'tick', 'ref', 'seconds', 'mode')
    return {
      ...history(v), part: id(v.part), model: id(v.model),
      seconds: integer(v.seconds, 1, 86400), mode: oneOf(v.mode, 'main', 'alt', 'off')
    }
  }
}

export const slots: Role<Slot> = {
  claims: claims.slots,
  identity: r => [r.site, r.press, r.slot],
  parse(value): Slot {
    const v = object(value, 'event', 'site', 'press', 'slot', 'tick', 'ref', 'model', 'open', 'close', 'speed', 'state')
    const open = integer(v.open, 0, 1439)
    return {
      ...history(v), press: id(v.press), slot: id(v.slot), model: id(v.model),
      open, close: integer(v.close, open + 1, 1440), speed: integer(v.speed, 1, 400),
      state: oneOf(v.state, 'free', 'hold')
    }
  }
}

function unique(seen: Set<string>, key: string): void {
  if (seen.has(key)) throw new Error('Duplicate history key')
  seen.add(key)
}

export function normalize<T extends History>(role: Role<T>, feed: Feed, rows: unknown[]): T[] {
  const events = new Set<string>(), versions = new Set<string>(), receipts = new Set<string>()
  return rows.map(raw => {
    const row = role.parse(feed.decode(raw))
    unique(events, row.event)
    unique(versions, JSON.stringify([...role.identity(row), row.tick]))
    unique(receipts, row.ref)
    return row
  })
}

function latest<T extends History>(role: Role<T>, rows: T[], asOf: number): T[] {
  const retained = new Map<string, T>()
  for (const row of rows) {
    if (row.tick > asOf) continue
    const key = JSON.stringify(role.identity(row))
    const previous = retained.get(key)
    if (!previous || previous.tick < row.tick) retained.set(key, row)
  }
  return [...retained.values()]
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

type Candidate = { route: Route, slot: Slot, start: number, finish: number }
type Job = {
  order: Order
  choices: Candidate[]
  omitted: 'VOID' | 'NO_ROUTE' | 'NO_FIT' | 'BUMPED'
}

function makeJob(order: Order, permitted: Route[], free: Slot[]): Job {
  if (order.state === 'void') return { order, choices: [], omitted: 'VOID' }
  const matching = permitted.filter(r => r.site === order.site && r.part === order.part)
  const choices: Candidate[] = []
  for (const route of matching) {
    for (const slot of free) {
      if (slot.site !== route.site || slot.model !== route.model) continue
      const start = Math.max(order.ready, slot.open)
      const finish = start + Math.ceil(route.seconds * 100 / (60 * slot.speed))
      if (finish <= order.due && finish <= slot.close) choices.push({ route, slot, start, finish })
    }
  }
  choices.sort((a, b) => compare(a.route.event, b.route.event) || compare(a.slot.event, b.slot.event))
  return { order, choices, omitted: !matching.length ? 'NO_ROUTE' : choices.length ? 'BUMPED' : 'NO_FIT' }
}

function conflict(a: Candidate, b: Candidate): boolean {
  return a.slot === b.slot || (a.slot.site === b.slot.site && a.slot.press === b.slot.press
    && a.start < b.finish && b.start < a.finish)
}

type Plan = {
  rush: number, count: number, alt: number, sum: number,
  choice: Candidate | null, tail: Plan | null
}

function better(a: Plan, b: Plan): boolean {
  if (a.rush !== b.rush) return a.rush > b.rush
  if (a.count !== b.count) return a.count > b.count
  if (a.alt !== b.alt) return a.alt < b.alt
  return a.sum < b.sum
}

// Two prefixes with exactly the same feasible future candidates have the
// same optimal suffix. Number the choices once to memoize that suffix.
function optimize(jobs: Job[]): Map<Order, Candidate> {
  const pending = jobs.filter(job => job.choices.length)
  const ids = new Map<Candidate, number>()
  for (const job of pending) for (const option of job.choices) ids.set(option, ids.size)
  const memo = new Map<string, Plan>()
  const empty: Plan = { rush: 0, count: 0, alt: 0, sum: 0, choice: null, tail: null }

  function solve(remaining: Candidate[][]): Plan {
    const [current, ...later] = remaining
    if (!current) return empty
    const key = JSON.stringify(remaining.map(group => group.map(option => ids.get(option))))
    const saved = memo.get(key)
    if (saved) return saved
    const job = pending[pending.length - remaining.length]!
    let best: Plan | undefined
    // Sorted bookings precede omission. Keeping the first equal score
    // implements the per-order lexicographic tie break recursively.
    for (const choice of [...current, null]) {
      const tail = solve(choice ? later.map(group => group.filter(c => !conflict(choice, c))) : later)
      const plan: Plan = {
        rush: tail.rush + (choice && job.order.tier === 'rush' ? 1 : 0),
        count: tail.count + (choice ? 1 : 0),
        alt: tail.alt + (choice?.route.mode === 'alt' ? 1 : 0),
        sum: tail.sum + (choice?.finish ?? 0),
        choice, tail
      }
      if (!best || better(plan, best)) best = plan
    }
    memo.set(key, best!)
    return best!
  }

  const booked = new Map<Order, Candidate>()
  let plan = solve(pending.map(job => job.choices))
  for (const job of pending) {
    if (plan.choice) booked.set(job.order, plan.choice)
    plan = plan.tail!
  }
  return booked
}

export function decide(sources: Sources, { asOf, allowAlt }: Input) {
  const permitted = latest(routes, sources.routes, asOf)
    .filter(r => r.mode === 'main' || (allowAlt && r.mode === 'alt'))
  const free = latest(slots, sources.slots, asOf).filter(s => s.state === 'free')
  const jobs = latest(orders, sources.orders, asOf)
    .sort((a, b) => compare(a.site, b.site) || compare(a.job, b.job))
    .map(order => makeJob(order, permitted, free))
  const booked = optimize(jobs)
  const decisions = jobs.map(({ order, omitted }) => {
    const choice = booked.get(order)
    return {
      order: order.event, status: choice ? 'BOOK' : omitted,
      route: choice?.route.event ?? null, slot: choice?.slot.event ?? null,
      start: choice?.start ?? null, finish: choice?.finish ?? null
    }
  })
  return { decisions }
}
