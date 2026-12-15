import {
  id, integer, object, required, tuple,
  type Feed, type Pool, type Request, type Route,
} from "./contract.js"

function decodeRequest(raw: unknown): Request {
  const row = object(raw, ["key", "revision", "source", "class", "intent", "microcores", "maxMs"])
  const key = object(row.key, ["account", "service"])
  const [event, at, receipt] = tuple(row.revision, 3)
  if (row.class !== "urgent" && row.class !== "normal") throw new Error("Invalid request class")
  if (row.intent !== "move" && row.intent !== "stop") throw new Error("Invalid request intent")
  const microcores = integer(row.microcores, 1_000, 1_000_000_000)
  if (microcores % 1_000 !== 0) throw new Error("Fractional millicores")
  return {
    event: id(event), receipt: id(receipt), at: integer(at, 0, 4_000_000_000),
    tenant: id(key.account), job: id(key.service), home: id(row.source),
    tier: row.class === "urgent" ? "P1" : "P2",
    state: row.intent === "move" ? "RUN" : "HOLD",
    need: microcores / 1_000, limit: integer(row.maxMs, 0, 100_000),
  }
}

function basisPoints(value: unknown): number {
  if (typeof value !== "string" || !/^(?:0|[1-9][0-9]{0,2})\.[0-9]{2}%$/.test(value)) {
    throw new Error("Invalid surcharge percentage")
  }
  return integer(Number(value.slice(0, -1).replace(".", "")), 0, 10_000)
}

function decodeRoute(raw: unknown): Route {
  const row = object(raw, ["row", "posting", "valid", "path", "denied", "metrics"])
  const [tenant, region, pool] = tuple(row.path, 3)
  const [delay, extra] = tuple(row.metrics, 2)
  if (typeof row.denied !== "boolean") throw new Error("Invalid denial flag")
  return {
    event: id(row.row), receipt: id(row.posting), at: integer(row.valid, 0, 4_000_000_000),
    tenant: id(tenant), region: id(region), pool: id(pool),
    state: row.denied ? "BLOCK" : "ALLOW",
    delay: integer(delay, 0, 100_000), extra: basisPoints(extra),
  }
}

function decodePool(raw: unknown): Pool {
  const row = object(raw, ["record", "when", "location", "status", "milli"])
  const [receipt, event] = tuple(row.record, 2)
  const location = object(row.location, ["region", "rack"])
  if (row.status !== "ready" && row.status !== "evacuating") throw new Error("Invalid pool status")
  return {
    event: id(event), receipt: id(receipt), at: integer(row.when, 0, 4_000_000_000),
    region: id(location.region), pool: id(location.rack),
    state: row.status === "ready" ? "OPEN" : "DRAIN",
    spare: integer(row.milli, 0, 10_000_000),
  }
}

export const feeds: Feed[] = [
  { role: "requests", profile: "work-journal", tool: "open_nodes",
    claims: required.requests, decode: decodeRequest },
  { role: "requests", profile: "work-pods", tool: "open_nodes",
    claims: { ...required.requests, cpu: "per_replica" }, decode: decodeRequest },
  { role: "routes", profile: "edge-audit", tool: "read_query",
    claims: required.routes, decode: decodeRoute },
  { role: "routes", profile: "edge-site", tool: "read_query",
    claims: { ...required.routes, scope: "regional_default" }, decode: decodeRoute },
  { role: "pools", profile: "fleet-changes", tool: "read_text_file",
    claims: required.pools, decode: decodePool },
  { role: "pools", profile: "fleet-live", tool: "read_text_file",
    claims: { ...required.pools, history: "open_only" }, decode: decodePool },
]
