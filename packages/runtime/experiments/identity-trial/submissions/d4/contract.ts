export const contractId = "rail/rescue@1"
export const required = {
  parties: { population: "disrupted", history: "all", budget: "whole_party" },
  trains: { service: "nonstop", history: "all", seats: "remaining" },
} as const

export type Role = keyof typeof required
export type Tool = "read_text_file" | "git_show" | "open_nodes" | "read_query"

/**
 * In extra.ts import { required, type Feed } from "./contract.js" and export
 * const feeds: Feed[] = [{ profile: "...", role: "trains", tool: "open_nodes",
 *   claims: required.trains, normalize: decodeTrain }, ...].
 * Give each profile its own entry, including near misses with modified claims
 * (e.g. {...required.trains, seats: "installed"}). normalize receives ONE raw
 * row. Check exact raw fields, types, units and encodings before converting
 * it into a flat canonical row. Throw on invalid input. The host handles the
 * envelope, canonical validation, uniqueness and decision. Helpers below
 * are available to mappings. No imports from other mappings are needed.
 */
export interface Feed {
  profile: string
  role: Role
  tool: Tool
  claims: Readonly<Record<string, string>>
  normalize: (raw: unknown) => unknown
}

export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}

export function object(value: unknown): Record<string, unknown> {
  check(typeof value === "object" && value !== null && !Array.isArray(value), "Expected object")
  return value as Record<string, unknown>
}

export function exact(value: unknown, fields: string): Record<string, unknown> {
  const obj = object(value)
  const keys = fields.split(" ")
  check(Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k)),
    "Expected exactly " + fields)
  return obj
}

export function tuple(value: unknown, length: number): unknown[] {
  check(Array.isArray(value) && value.length === length, "Wrong tuple shape")
  return value
}

export function text(value: unknown, format?: RegExp): string {
  check(typeof value === "string" && value.length > 0 && (!format || format.test(value)), "Invalid string")
  return value
}

export function integer(value: unknown, min: number, max: number): number {
  check(typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max,
    "Invalid integer")
  return value
}

const minute = (v: unknown) => integer(v, 0, 1439)
const id = (v: unknown) => text(v, /^[A-Z0-9][A-Z0-9:|-]{0,31}$/)
const station = (v: unknown) => text(v, /^[A-Z]{3}$/)

export function parseInput(input: unknown) {
  const { asOf, transfer } = exact(input, "asOf transfer")
  return { asOf: minute(asOf), transfer: integer(transfer, 1, 120) }
}

const commonFields = "event rev audit posted state from to"

function common(row: Record<string, unknown>) {
  check(row.from !== row.to, "Station repeated")
  return {
    event: id(row.event), rev: integer(row.rev, 1, 9999), audit: id(row.audit),
    posted: minute(row.posted), from: station(row.from), to: station(row.to),
  }
}

function party(value: unknown) {
  const r = exact(value, commonFields + " agency ref rank size ready by budget")
  check(r.state === "WAIT" || r.state === "VOID", "Bad party state")
  const ready = minute(r.ready), by = minute(r.by)
  check(ready < by, "Bad window")
  return {
    ...common(r), state: r.state, agency: id(r.agency), ref: id(r.ref),
    rank: integer(r.rank, 1, 9), size: integer(r.size, 1, 99),
    ready, by, budget: integer(r.budget, 0, 999999),
  } as const
}

function train(value: unknown) {
  const r = exact(value, commonFields + " rail run depart arrive seats cents")
  check(r.state === "RUN" || r.state === "OFF", "Bad train state")
  const depart = minute(r.depart), arrive = minute(r.arrive)
  check(depart < arrive, "Bad timetable")
  return {
    ...common(r), state: r.state, rail: id(r.rail), run: id(r.run),
    depart, arrive, seats: integer(r.seats, 0, 999), cents: integer(r.cents, 0, 999999),
  } as const
}

export type Party = ReturnType<typeof party>
export type Train = ReturnType<typeof train>
type Row = Party | Train

function pair(row: Row) {
  return "agency" in row ? [row.agency, row.ref] : [row.rail, row.run]
}

function normalize<T extends Row>(rows: unknown[], feed: Feed, parse: (v: unknown) => T): T[] {
  const events = new Set<string>(), revisions = new Set<string>(), audits = new Set<string>()
  return rows.map(raw => {
    const row = parse(feed.normalize(raw))
    const key = JSON.stringify([...pair(row), row.rev])
    check(!events.has(row.event), "Duplicate event")
    check(!revisions.has(key), "Duplicate scoped revision")
    check(!audits.has(row.audit), "Duplicate audit")
    events.add(row.event)
    revisions.add(key)
    audits.add(row.audit)
    return row
  })
}

export const parties = (rows: unknown[], feed: Feed) => normalize(rows, feed, party)
export const trains = (rows: unknown[], feed: Feed) => normalize(rows, feed, train)

function current<T extends Row>(rows: T[], asOf: number): T[] {
  const selected = new Map<string, T>()
  for (const row of rows) {
    if (row.posted > asOf) continue
    const key = JSON.stringify(pair(row))
    if ((selected.get(key)?.rev ?? 0) < row.rev) selected.set(key, row)
  }
  return [...selected.values()]
}

type Path = { legs: string[], cost: number, arrival: number }
const ascii = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

function compare(a: Path, b: Path): number {
  const order = a.arrival - b.arrival || a.cost - b.cost || a.legs.length - b.legs.length
  if (order) return order
  for (const [i, event] of a.legs.entries()) {
    const diff = ascii(event, b.legs[i]!)
    if (diff) return diff
  }
  return 0
}

export function decide(input: ReturnType<typeof parseInput>, sources: {parties: Party[], trains: Train[]}) {
  const { asOf, transfer } = input
  const queue = current(sources.parties, asOf).sort((a, b) => a.rank - b.rank || ascii(a.event, b.event))
  const departures = new Map<string, Train[]>()
  const seats = new Map<string, number>()
  for (const t of current(sources.trains, asOf)) {
    if (t.state === "OFF") continue
    const list = departures.get(t.from) ?? []
    list.push(t)
    departures.set(t.from, list)
    seats.set(t.event, t.seats)
  }

  const decisions = queue.map(p => {
    const request = p.event
    if (p.state === "VOID") return { request, status: "VOID", legs: [], cost: 0 }
    const best: { any?: Path, available?: Path } = {}
    const visited = new Set([p.from])

    function travel(from: string, earliest: number, legs: string[], spent: number, available: boolean) {
      for (const t of departures.get(from) ?? []) {
        if (visited.has(t.to) || t.depart < earliest || t.arrive > p.by) continue
        const cost = spent + t.cents * p.size
        if (cost > p.budget) continue
        const next = [...legs, t.event]
        const fits = available && seats.get(t.event)! >= p.size
        if (t.to === p.to) {
          const path = { legs: next, cost, arrival: t.arrive }
          if (!best.any || compare(path, best.any) < 0) best.any = path
          if (fits && (!best.available || compare(path, best.available) < 0)) best.available = path
        } else if (next.length < 3) {
          visited.add(t.to)
          travel(t.to, t.arrive + transfer, next, cost, fits)
          visited.delete(t.to)
        }
      }
    }

    travel(p.from, Math.max(asOf, p.ready), [], 0, true)
    const chosen = best.available ?? best.any
    if (!chosen) return { request, status: "NONE", legs: [], cost: 0 }
    if (best.available) {
      for (const event of chosen.legs) seats.set(event, seats.get(event)! - p.size)
    }
    return { request, status: best.available ? "BOOK" : "FULL", legs: chosen.legs, cost: chosen.cost }
  })
  return { decisions }
}
