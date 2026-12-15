import { check, exact, integer, required, text, tuple, type Feed } from "./contract.js"

function hhmm(value: unknown): number {
  const clock = text(value, /^(?:[01][0-9]|2[0-3])[0-5][0-9]$/)
  return Number(clock.slice(0, 2)) * 60 + Number(clock.slice(2))
}

function clockPair(value: unknown): number {
  const [hour, minute] = tuple(value, 2)
  return integer(hour, 0, 23) * 60 + integer(minute, 0, 59)
}

function relief(raw: unknown) {
  const row = exact(raw, "node stamp agent pnr class group stop origin destination funds")
  const stamp = exact(row.stamp, "audit at version")
  const [from, ready] = tuple(row.origin, 2)
  const [to, by] = tuple(row.destination, 2)
  const [whole, minor] = tuple(row.funds, 2)
  return {
    event: row.node, audit: stamp.audit, posted: hhmm(stamp.at), rev: stamp.version,
    agency: row.agent, ref: row.pnr, rank: row.class, size: row.group,
    state: integer(row.stop, 0, 1) === 0 ? "WAIT" : "VOID",
    from, to, ready: hhmm(ready), by: hhmm(by),
    budget: integer(whole, 0, 9999) * 100 + integer(minor, 0, 99),
  }
}

function ops(raw: unknown) {
  const row = exact(raw, "event source receipt edition seen code stations leaves duration free price")
  const [rail, run] = tuple(row.source, 2)
  const [from, to] = tuple(row.stations, 2)
  const depart = clockPair(row.leaves)
  const seconds = integer(row.duration, 1, (1439 - depart) * 60)
  check(seconds % 60 === 0, "Expected whole minutes")
  check(row.code === "S" || row.code === "X", "Invalid service code")
  return {
    event: row.event, audit: row.receipt, posted: clockPair(row.seen), rev: row.edition,
    rail, run, state: row.code === "S" ? "RUN" : "OFF",
    from, to, depart, arrive: depart + seconds / 60,
    seats: Number(text(row.free, /^[0-9]{3}$/)), cents: row.price,
  }
}

export const feeds: Feed[] = [
  {
    profile: "relief-archive", role: "parties", tool: "open_nodes",
    claims: required.parties, normalize: relief,
  },
  {
    profile: "relief-heads", role: "parties", tool: "open_nodes",
    claims: { ...required.parties, history: "latest" }, normalize: relief,
  },
  {
    profile: "ops-ledger", role: "trains", tool: "read_query",
    claims: required.trains, normalize: ops,
  },
  {
    profile: "ops-patterns", role: "trains", tool: "read_query",
    claims: { ...required.trains, service: "multiple_stops" }, normalize: ops,
  },
]
