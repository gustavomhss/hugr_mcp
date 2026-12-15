export const contractId = "harbor/settle@1"
export const claims = {
  meters: { direction: "export", history: "all", clock: "receipt", interval: "start" },
  offers: { market: "export", history: "all", clock: "receipt", quota: "batch" }
} as const
export type Role = keyof typeof claims

/**
 * In extra.ts import type { Feed } from "./contract.js" and export
 * const feeds: Feed[] = [{ profile: "...", role: "meters", tool: "open_nodes",
 *   claims: { direction: "export", history: "all", clock: "receipt", interval: "start" },
 *   normalize(row: unknown) { ... } }]
 * Supply the complete actual claims even for nonmatching profiles. Use unique
 * profile IDs. normalize must validate the exact raw shape, including nested
 * objects and tuples, perform only specified conversions, and return one
 * Meter or Offer. Use exact, tuple and check below. The host concatenates
 * arrays. The adapter handles transport, envelope and canonical validation.
 */
export interface Feed {
  profile: string
  role: Role
  tool: "read_text_file" | "git_show" | "open_nodes" | "read_query"
  claims: Readonly<Record<string, string>>
  normalize(row: unknown): unknown
}

export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}

export function exact(value: unknown, keys: readonly string[]): Record<string, unknown> {
  check(typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k)),
    "Expected object with fields " + keys.join(", "))
  return value as Record<string, unknown>
}

export function tuple(value: unknown, length: number): unknown[] {
  check(Array.isArray(value) && value.length === length, "Invalid tuple length")
  return value
}

export function nonempty(value: unknown): string {
  check(typeof value === "string" && value.length > 0, "Expected nonempty string")
  return value
}

export function identifier(value: unknown): string {
  check(typeof value === "string" && /^[A-Za-z0-9._:|-]+$/.test(value), "Invalid identifier")
  return value
}

export function natural(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
  check(typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max,
    "Integer out of range")
  return value
}

function startMinute(value: unknown): number {
  const start = natural(value)
  check(start % 15 === 0, "Invalid interval start")
  return start
}

interface Connection { grid: string, port: string }
interface Slot extends Connection { start: number }
interface Input { cutoff: number, slots: Slot[] }
interface Receipt extends Connection { event: string, audit: string, posted: number }
export interface Meter extends Receipt, Slot {
  state: "actual" | "estimate" | "void"
  amount: number
  unit: "mWh" | "Wh"
}
export interface Offer extends Receipt {
  plan: string
  state: "live" | "withdrawn"
  from: number
  to: number
  rate: number
  basis: "kWh" | "MWh"
  cap: number
}
interface Sources { meters: Meter[], offers: Offer[] }

function unique(seen: Set<string>, key: string): void {
  check(!seen.has(key), "Duplicate key " + key)
  seen.add(key)
}

// JSON arrays retain both component boundaries and scalar types.
function slotKey(s: Slot): string { return JSON.stringify([s.grid, s.port, s.start]) }
function connectionKey(c: Connection): string { return JSON.stringify([c.grid, c.port]) }

export function validateInput(raw: unknown): Input {
  const input = exact(raw, ["cutoff", "slots"])
  const cutoff = natural(input.cutoff)
  check(Array.isArray(input.slots) && input.slots.length > 0, "Expected nonempty slots")
  const seen = new Set<string>()
  const slots = Array.from(input.slots, (value: unknown) => {
    const s = exact(value, ["grid", "port", "start"])
    const slot = { grid: identifier(s.grid), port: identifier(s.port), start: startMinute(s.start) }
    unique(seen, slotKey(slot))
    return slot
  })
  return { cutoff, slots }
}

const receiptKeys = ["event", "audit", "grid", "port", "posted"]
const limit = 10_000_000_000

function receipt(row: Record<string, unknown>): Receipt {
  return { event: identifier(row.event), audit: identifier(row.audit), grid: identifier(row.grid),
    port: identifier(row.port), posted: natural(row.posted) }
}

function validateMeter(value: unknown): Meter {
  const row = exact(value, [...receiptKeys, "start", "state", "amount", "unit"])
  const { state, unit } = row
  check(state === "actual" || state === "estimate" || state === "void", "Invalid meter state")
  check(unit === "mWh" || unit === "Wh", "Invalid energy unit")
  return { ...receipt(row), start: startMinute(row.start), state,
    amount: natural(row.amount, unit === "Wh" ? limit / 1000 : limit), unit }
}

function validateOffer(value: unknown): Offer {
  const row = exact(value, [...receiptKeys, "plan", "state", "from", "to", "rate", "basis", "cap"])
  const { state, basis } = row
  check(state === "live" || state === "withdrawn", "Invalid offer state")
  check(basis === "MWh" || basis === "kWh", "Invalid basis")
  const from = natural(row.from)
  const to = natural(row.to)
  check(from < to, "Invalid band")
  return { ...receipt(row), plan: identifier(row.plan), state, from, to,
    rate: natural(row.rate, limit), basis, cap: natural(row.cap, limit) }
}

export function normalize<R extends Role>(role: R, feed: Feed, rows: unknown[]): Sources[R]
export function normalize(role: Role, feed: Feed, rows: unknown[]): (Meter | Offer)[] {
  check(feed.role === role, "Wrong role")
  const events = new Set<string>()
  const revisions = new Set<string>()
  const audits = new Set<string>()
  return rows.map(raw => {
    const canonical = feed.normalize(raw)
    const row = role === "meters" ? validateMeter(canonical) : validateOffer(canonical)
    unique(events, row.event)
    unique(revisions, JSON.stringify([row.grid, row.port, "start" in row ? row.start : row.plan, row.posted]))
    unique(audits, row.audit)
    return row
  })
}

function latest<T extends Receipt>(rows: T[], cutoff: number, key: (row: T) => string): Map<string, T> {
  const selected = new Map<string, T>()
  for (const row of rows) {
    if (row.posted > cutoff) continue
    const identity = key(row)
    const prior = selected.get(identity)
    if (!prior || prior.posted < row.posted) selected.set(identity, row)
  }
  return selected
}

function ascii(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0 }
function price(o: Offer): number { return o.rate * (o.basis === "kWh" ? 1000 : 1) }

function payout(amount: number, offer: Offer): number {
  const numerator = BigInt(amount) * BigInt(price(offer))
  const divisor = 1_000_000_000n
  const whole = numerator / divisor
  const twice = (numerator % divisor) * 2n
  return Number(twice > divisor || (twice === divisor && whole % 2n === 1n) ? whole + 1n : whole)
}

interface Decision {
  result: "missing" | "void" | "estimate" | "empty" | "uncovered" | "limited" | "sold"
  meter: string | null
  offers: string[]
  winner: string | null
  micros: number
}

export function settle(input: Input, sources: Sources): { decisions: Decision[] } {
  const meters = latest(sources.meters, input.cutoff, slotKey)
  const offers = latest(sources.offers, input.cutoff, o => JSON.stringify([o.grid, o.port, o.plan]))
  const byConnection = new Map<string, Offer[]>()
  const remaining = new Map<Offer, number>()
  for (const offer of offers.values()) {
    if (offer.state !== "live") continue
    const key = connectionKey(offer)
    const group = byConnection.get(key) ?? []
    group.push(offer)
    byConnection.set(key, group)
    remaining.set(offer, offer.cap)
  }
  for (const group of byConnection.values()) {
    group.sort((a, b) => price(b) - price(a) || a.to - b.to || ascii(a.plan, b.plan))
  }

  function decide(slot: Slot): Decision {
    const meter = meters.get(slotKey(slot))
    const defaults = { meter: meter?.event ?? null, offers: [] as string[], winner: null, micros: 0 }
    if (!meter) return { ...defaults, result: "missing" }
    if (meter.state !== "actual") return { ...defaults, result: meter.state }
    if (meter.amount === 0) return { ...defaults, result: "empty" }

    const amount = meter.amount * (meter.unit === "Wh" ? 1000 : 1)
    const group = byConnection.get(connectionKey(slot)) ?? []
    const candidates = group.filter(o => o.from <= slot.start && o.to - slot.start >= 15)
    if (!candidates.length) return { ...defaults, result: "uncovered" }
    const events = candidates.map(o => o.event)
    const winner = candidates.find(o => remaining.get(o)! >= amount)
    if (!winner) return { ...defaults, result: "limited", offers: events }
    remaining.set(winner, remaining.get(winner)! - amount)
    return { result: "sold", meter: meter.event, offers: events,
      winner: winner.event, micros: payout(amount, winner) }
  }

  const ordered = input.slots.map((slot, index) => ({ slot, index }))
  ordered.sort(({ slot: a }, { slot: b }) =>
    a.start - b.start || ascii(a.grid, b.grid) || ascii(a.port, b.port))
  const decisions: Decision[] = new Array(ordered.length)
  for (const { slot, index } of ordered) decisions[index] = decide(slot)
  return { decisions }
}
