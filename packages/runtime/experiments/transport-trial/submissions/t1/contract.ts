export const contractId = "rackshift/failover@1"
export const roles = ["requests", "routes", "pools"] as const
export type Role = typeof roles[number]
export const required = {
  requests: { scope: "tenant_job", history: "including_holds", cpu: "whole_job" },
  routes: { scope: "tenant_destination", history: "including_blocks", delay: "round_trip" },
  pools: { scope: "regional_pool", history: "including_drains", cpu: "net_spare" },
} as const

export type Target = { tenant: string, job: string }
export type Input = { at: number, targets: Target[] }
type Change = { event: string, receipt: string, at: number }
type Destination = { region: string, pool: string }
export type Request = Change & Target & {
  home: string, tier: "P1" | "P2", state: "RUN" | "HOLD", need: number, limit: number
}
export type Route = Change & Destination & {
  tenant: string, state: "ALLOW" | "BLOCK", delay: number, extra: number
}
export type Pool = Change & Destination & { state: "OPEN" | "DRAIN", spare: number }
type Rows = { requests: Request, routes: Route, pools: Pool }
export type Sources = { [R in Role]: Rows[R][] }
export type Tool = "read_text_file" | "git_show" | "open_nodes" | "read_query"
export type Feed = {
  [R in Role]: {
    role: R
    profile: string
    claims: Readonly<Record<string, string>>
    tool: Tool
    decode: (raw: unknown) => Rows[R]
  }
}[Role]

/*
 * In extra.ts import { required, type Feed, type Request, ... } from "./contract.js".
 * Export a separate array, e.g.
 *   export const feeds: Feed[] = [
 *     { role: "requests", profile: "new-id", tool: "read_query",
 *       claims: required.requests, decode: decodeRequest },
 *   ]
 * Declare function decodeRequest(raw: unknown): Request, or use Route / Pool.
 * Register every profile, including near misses with their actual claims
 * (e.g. { ...required.requests, history: "running_only" }). No other imports
 * from this application are needed. The host concatenates these arrays.
 * Decode one row strictly, using object(raw, ["x", ...]), tuple(value, length),
 * id(value), integer(value, min, max) as useful. Reject invalid raw units,
 * literals and shapes before conversion. The contract revalidates normalized
 * records and checks uniqueness across the export. Do not filter or perform IO.
 */

export function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== keys.length ||
      !keys.every(key => Object.prototype.hasOwnProperty.call(value, key))) {
    throw new Error("Expected exact object with fields " + keys.join(", "))
  }
  return value as Record<string, unknown>
}

export function tuple(value: unknown, length: number): unknown[] {
  if (!Array.isArray(value) || value.length !== length || Object.keys(value).length !== length) {
    throw new Error("Invalid tuple")
  }
  return value
}

export function id(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_:-]{1,40}$/.test(value)) {
    throw new Error("Invalid ID")
  }
  return value
}

export function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error("Invalid integer or out of range")
  }
  return value
}

function time(value: unknown): number {
  return integer(value, 0, 4_000_000_000)
}

function key(...parts: (number | string)[]): string {
  return JSON.stringify(parts)
}

function unique(seen: Set<string>, value: string): void {
  if (seen.has(value)) throw new Error("Duplicate key")
  seen.add(value)
}

export function parseInput(raw: unknown): Input {
  const input = object(raw, ["at", "targets"])
  const at = time(input.at)
  if (!Array.isArray(input.targets)) throw new Error("Invalid targets")
  const targets: Target[] = []
  const seen = new Set<string>()
  for (const value of tuple(input.targets, integer(input.targets.length, 1, 8))) {
    const row = object(value, ["tenant", "job"])
    const tenant = id(row.tenant)
    const job = id(row.job)
    unique(seen, key(tenant, job))
    targets.push({ tenant, job })
  }
  return { at, targets }
}

const changeFields = ["event", "receipt", "at"]
function change(row: Record<string, unknown>): Change {
  return { event: id(row.event), receipt: id(row.receipt), at: time(row.at) }
}

function request(raw: unknown): Request {
  const r = object(raw, [...changeFields, "tenant", "job", "home", "tier", "state", "need", "limit"])
  if (r.tier !== "P1" && r.tier !== "P2") throw new Error("Invalid tier")
  if (r.state !== "RUN" && r.state !== "HOLD") throw new Error("Invalid request state")
  return {
    ...change(r), tenant: id(r.tenant), job: id(r.job), home: id(r.home),
    tier: r.tier, state: r.state, need: integer(r.need, 1, 1_000_000),
    limit: integer(r.limit, 0, 100_000),
  }
}

function route(raw: unknown): Route {
  const r = object(raw, [...changeFields, "tenant", "region", "pool", "state", "delay", "extra"])
  if (r.state !== "ALLOW" && r.state !== "BLOCK") throw new Error("Invalid route state")
  return {
    ...change(r), tenant: id(r.tenant), region: id(r.region), pool: id(r.pool),
    state: r.state, delay: integer(r.delay, 0, 100_000), extra: integer(r.extra, 0, 10_000),
  }
}

function pool(raw: unknown): Pool {
  const r = object(raw, [...changeFields, "region", "pool", "state", "spare"])
  if (r.state !== "OPEN" && r.state !== "DRAIN") throw new Error("Invalid pool state")
  return {
    ...change(r), region: id(r.region), pool: id(r.pool), state: r.state,
    spare: integer(r.spare, 0, 10_000_000),
  }
}

const requestKey = (r: Target) => key(r.tenant, r.job)
const routeKey = (r: Route) => key(r.tenant, r.region, r.pool)
const poolKey = (r: Destination) => key(r.region, r.pool)

function normalizer<T extends Change>(parse: (row: unknown) => T, identity: (row: T) => string) {
  return (rows: unknown[], decode: Feed["decode"]): T[] => {
    const events = new Set<string>()
    const changes = new Set<string>()
    const receipts = new Set<string>()
    const output: T[] = []
    for (const raw of rows) {
      const row = parse(decode(raw))
      unique(events, row.event)
      unique(changes, key(identity(row), row.at))
      unique(receipts, row.receipt)
      output.push(row)
    }
    return output
  }
}

export const normalize = {
  requests: normalizer<Request>(request, requestKey),
  routes: normalizer<Route>(route, routeKey),
  pools: normalizer<Pool>(pool, poolKey),
}

function current<T extends Change>(rows: T[], identity: (row: T) => string, at: number): Map<string, T> {
  const latest = new Map<string, T>()
  for (const row of rows) {
    if (row.at > at) continue
    const k = identity(row)
    const previous = latest.get(k)
    if (!previous || previous.at < row.at) latest.set(k, row)
  }
  return latest
}

type Option = { index: number, route: Route, pool: Pool, charged: number, tier: Request["tier"] }
type Plan = {
  mask: number, p1: number, p2: number, charged: number, delay: number,
  choices: (Option | null)[]
}

function better(a: Plan, b: Plan): boolean {
  if (a.p1 !== b.p1) return a.p1 > b.p1
  if (a.p2 !== b.p2) return a.p2 > b.p2
  if (a.charged !== b.charged) return a.charged < b.charged
  if (a.delay !== b.delay) return a.delay < b.delay
  for (let i = 0; i < a.choices.length; i++) {
    const x = a.choices[i]
    const y = b.choices[i]
    if (!x && !y) continue
    if (!x || !y) return !!x
    if (x.pool.region !== y.pool.region) return x.pool.region < y.pool.region
    if (x.pool.pool !== y.pool.pool) return x.pool.pool < y.pool.pool
  }
  return false
}

// Finish one destination at a time. For the same set of placed targets,
// all future choices are identical, so only its best partial plan matters.
function optimize(size: number, groups: Map<Pool, Option[]>): Plan {
  const empty: Plan = {
    mask: 0, p1: 0, p2: 0, charged: 0, delay: 0, choices: Array(size).fill(null),
  }
  let plans = new Map([[0, empty]])
  for (const [pool, options] of groups) {
    const next = new Map(plans)
    function extend(plan: Plan, start: number, spare: number): void {
      for (let i = start; i < options.length; i++) {
        const option = options[i]!
        const bit = 1 << option.index
        if ((plan.mask & bit) || option.charged > spare) continue
        const candidate: Plan = {
          mask: plan.mask | bit,
          p1: plan.p1 + Number(option.tier === "P1"),
          p2: plan.p2 + Number(option.tier === "P2"),
          charged: plan.charged + option.charged,
          delay: plan.delay + option.route.delay,
          choices: plan.choices.slice(),
        }
        candidate.choices[option.index] = option
        const previous = next.get(candidate.mask)
        if (!previous || better(candidate, previous)) next.set(candidate.mask, candidate)
        extend(candidate, i + 1, spare - option.charged)
      }
    }
    for (const plan of plans.values()) extend(plan, 0, pool.spare)
    plans = next
  }
  let best = empty
  for (const plan of plans.values()) if (better(plan, best)) best = plan
  return best
}

type Status = "MISSING" | "HELD" | "UNREACHABLE" | "OVERSIZE" | "DEFERRED" | "PLACED"
export type Decision = Target & {
  status: Status, request: string | null, region: string | null, pool: string | null,
  route: string | null, capacity: string | null, charged: number
}

export function decide(input: Input, sources: Sources): { decisions: Decision[] } {
  const requests = current<Request>(sources.requests, requestKey, input.at)
  const routes = current<Route>(sources.routes, routeKey, input.at)
  const pools = current<Pool>(sources.pools, poolKey, input.at)
  const groups = new Map<Pool, Option[]>()
  const decisions = input.targets.map((target, index): Decision => {
    const job = requests.get(requestKey(target))
    let status: Status = !job ? "MISSING" : job.state === "HOLD" ? "HELD" : "UNREACHABLE"
    if (job?.state === "RUN") {
      for (const path of routes.values()) {
        if (path.tenant !== job.tenant || path.state !== "ALLOW" ||
            path.region === job.home || path.delay > job.limit) continue
        const destination = pools.get(poolKey(path))
        if (destination?.state !== "OPEN") continue
        if (status === "UNREACHABLE") status = "OVERSIZE"
        const charged = Math.ceil(job.need * (10_000 + path.extra) / 10_000)
        if (charged > destination.spare) continue
        status = "DEFERRED"
        const options = groups.get(destination) ?? []
        options.push({ index, route: path, pool: destination, charged, tier: job.tier })
        groups.set(destination, options)
      }
    }
    return {
      ...target, status, request: job?.event ?? null,
      region: null, pool: null, route: null, capacity: null, charged: 0,
    }
  })
  const best = optimize(decisions.length, groups)
  for (const placement of best.choices) {
    if (!placement) continue
    const { index, route, pool, charged } = placement
    decisions[index] = {
      ...decisions[index]!, status: "PLACED", region: pool.region, pool: pool.pool,
      route: route.event, capacity: pool.event, charged,
    }
  }
  return { decisions }
}
