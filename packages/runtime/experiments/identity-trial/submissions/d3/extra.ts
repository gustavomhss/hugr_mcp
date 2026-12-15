import { check, exact, identifier, natural, tuple, type Feed, type Meter, type Offer } from "./contract.js"

function meter(raw: unknown): Meter {
  const row = exact(raw, ["key", "receipt", "link", "quarter", "quality", "reading"])
  const receipt = exact(row.receipt, ["at", "id"])
  const [port, grid] = tuple(row.link, 2)
  const [unit, amount] = tuple(row.reading, 2)
  const quality = natural(row.quality, 2)
  check(unit === 0 || unit === 1, "Invalid reading unit")
  return {
    event: identifier(row.key),
    audit: identifier(receipt.id),
    grid: identifier(grid),
    port: identifier(port),
    start: natural(natural(row.quarter) * 15),
    posted: natural(receipt.at),
    state: quality === 2 ? "actual" : quality === 1 ? "estimate" : "void",
    amount: natural(amount),
    unit: unit === 0 ? "mWh" : "Wh"
  }
}

function offer(raw: unknown): Offer {
  const row = exact(raw, ["ref", "rev", "net", "tap", "name", "received", "status",
    "begin", "duration", "price", "budget"])
  const [basis, rate] = tuple(row.price, 2)
  check(basis === "kilo" || basis === "mega", "Invalid tender basis")
  check(typeof rate === "string" && /^(0|[1-9][0-9]*)$/.test(rate), "Invalid tender rate")
  check(row.status === "OPEN" || row.status === "CLOSED", "Invalid tender status")
  const from = natural(row.begin)
  return {
    event: identifier(row.rev),
    audit: identifier(row.ref),
    grid: identifier(row.net),
    port: identifier(row.tap),
    plan: identifier(row.name),
    posted: natural(row.received),
    state: row.status === "OPEN" ? "live" : "withdrawn",
    from,
    to: natural(from + natural(row.duration)),
    rate: natural(Number(rate)),
    basis: basis === "kilo" ? "kWh" : "MWh",
    cap: natural(row.budget)
  }
}

const relay: Feed = {
  profile: "relay-node-v8", role: "meters", tool: "open_nodes",
  claims: { direction: "export", history: "all", clock: "receipt", interval: "start" },
  normalize: meter
}
const tender: Feed = {
  profile: "tender-view-1", role: "offers", tool: "read_query",
  claims: { market: "export", history: "all", clock: "receipt", quota: "batch" },
  normalize: offer
}

export const feeds: Feed[] = [
  relay,
  { ...relay, profile: "grid-node-v8", claims: { ...relay.claims, clock: "device" } },
  tender,
  { ...tender, profile: "tender-view-5", claims: { ...tender.claims, history: "current" } }
]
