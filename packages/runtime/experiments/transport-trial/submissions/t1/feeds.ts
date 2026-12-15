import {
  id, integer, object, required, tuple,
  type Feed, type Pool, type Request, type Route,
} from "./contract.js"

function thousandths(raw: unknown, max: number): number {
  const value = integer(raw, 0, max * 1000)
  if (value % 1000 !== 0) throw new Error("Inexact conversion")
  return value / 1000
}

function decodeRequest(raw: unknown): Request {
  const r = object(raw, ["id", "ack", "ts", "owner", "from", "priority", "paused", "cpu", "rtt"])
  const [tenant, job] = tuple(r.owner, 2)
  const priority = integer(r.priority, 1, 2)
  if (typeof r.paused !== "boolean") throw new Error("Invalid paused flag")
  if (typeof r.cpu !== "string" || !/^[1-9][0-9]{0,6}m$/.test(r.cpu)) throw new Error("Invalid CPU")
  return {
    event: id(r.id), receipt: id(r.ack), at: thousandths(r.ts, 4_000_000_000),
    tenant: id(tenant), job: id(job), home: id(r.from), tier: priority === 1 ? "P1" : "P2",
    state: r.paused ? "HOLD" : "RUN", need: integer(Number(r.cpu.slice(0, -1)), 1, 1_000_000),
    limit: integer(r.rtt, 0, 100_000),
  }
}

function decodeRoute(raw: unknown): Route {
  const r = object(raw, ["commit", "account", "to", "access", "micros", "tax"])
  const [event, receipt, ts] = tuple(r.commit, 3)
  const to = object(r.to, ["site", "name"])
  if (r.access !== "yes" && r.access !== "no") throw new Error("Invalid access")
  return {
    event: id(event), receipt: id(receipt), at: thousandths(ts, 4_000_000_000),
    tenant: id(r.account), region: id(to.site), pool: id(to.name),
    state: r.access === "yes" ? "ALLOW" : "BLOCK", delay: thousandths(r.micros, 100_000),
    extra: integer(r.tax, 0, 10_000),
  }
}

function decodePool(raw: unknown): Pool {
  const r = object(raw, ["node", "change", "mode", "free"])
  const [region, pool] = tuple(r.node, 2)
  const change = object(r.change, ["ref", "ticket", "ts"])
  const mode = integer(r.mode, 0, 1)
  const [cores, remainder] = tuple(r.free, 2)
  const spare = integer(cores, 0, 10_000) * 1000 + integer(remainder, 0, 999)
  return {
    event: id(change.ref), receipt: id(change.ticket), at: thousandths(change.ts, 4_000_000_000),
    region: id(region), pool: id(pool), state: mode === 1 ? "OPEN" : "DRAIN",
    spare: integer(spare, 0, 10_000_000),
  }
}

const requests = { role: "requests", tool: "read_text_file", decode: decodeRequest } as const
const routes = { role: "routes", tool: "git_show", decode: decodeRoute } as const
const pools = { role: "pools", tool: "open_nodes", decode: decodePool } as const

export const feeds: Feed[] = [
  { ...requests, profile: "rq-ledger", claims: required.requests },
  { ...requests, profile: "rq-active", claims: { ...required.requests, history: "running_only" } },
  { ...routes, profile: "rt-policy", claims: required.routes },
  { ...routes, profile: "rt-ping", claims: { ...required.routes, delay: "one_way" } },
  { ...pools, profile: "cp-headroom", claims: required.pools },
  { ...pools, profile: "cp-size", claims: { ...required.pools, cpu: "installed" } },
]
