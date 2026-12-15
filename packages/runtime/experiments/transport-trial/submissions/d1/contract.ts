export const contractId = "rackshift/failover@1";
export const roles = ["requests", "routes", "pools"] as const;
export type Role = typeof roles[number];
export const claims = {
  requests: { scope: "tenant_job", history: "including_holds", cpu: "whole_job" },
  routes: { scope: "tenant_destination", history: "including_blocks", delay: "round_trip" },
  pools: { scope: "regional_pool", history: "including_drains", cpu: "net_spare" },
} as const;

export interface Target { tenant: string; job: string }
export interface Input { at: number; targets: Target[] }
interface Change { event: string; receipt: string; at: number }
interface Destination { region: string; pool: string }
export interface Request extends Change, Target {
  home: string;
  tier: "P1" | "P2";
  state: "RUN" | "HOLD";
  need: number;
  limit: number;
}
export interface Route extends Change, Destination {
  tenant: string;
  state: "ALLOW" | "BLOCK";
  delay: number;
  extra: number;
}
export interface Pool extends Change, Destination {
  state: "OPEN" | "DRAIN";
  spare: number;
}
export interface Rows { requests: Request; routes: Route; pools: Pool }
export type Sources = { [R in Role]: Rows[R][] };
export type Tool = "read_text_file" | "git_show" | "open_nodes" | "read_query";
export type Feed = {
  [R in Role]: {
    profile: string;
    role: R;
    tool: Tool;
    claims: Readonly<Record<string, string>>;
    decode: (raw: unknown) => Rows[R];
  }
}[Role];

/**
 * In extra.ts import { claims, type Feed, type Pool } from "./contract.js".
 * Write a pure function decodePool(raw: unknown): Pool validating the exact
 * provider layout and unit conversions. The contract checks canonical bounds
 * and keys. Export an array for the host to concatenate, e.g.
 * export const feeds: Feed[] = [
 *   { profile: "new", role: "pools", tool: "read_query",
 *     claims: claims.pools, decode: decodePool },
 *   { profile: "other", role: "pools", tool: "read_query",
 *     claims: { ...claims.pools, cpu: "installed" }, decode: decodePool },
 * ];
 * Include near misses with their actual claims. The adapter handles IO,
 * locator arguments, framing and envelopes for each supported tool.
 */
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function exact(value: unknown, keys: string[]): Record<string, unknown> {
  check(value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === keys.length
    && keys.every(key => Object.hasOwn(value, key)), "Invalid object, expected " + keys.join(", "));
  return value as Record<string, unknown>;
}

export function tuple(value: unknown, length: number): unknown[] {
  check(Array.isArray(value) && value.length === length, "Invalid tuple");
  return value;
}

export function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  check(typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max,
    "Invalid integer");
  return value;
}

export function id(value: unknown): string {
  check(typeof value === "string" && /^[A-Za-z0-9_:-]{1,40}$/.test(value), "Invalid ID");
  return value;
}

const key = (...parts: (string | number)[]): string => JSON.stringify(parts);
const jobKey = (row: Target): string => key(row.tenant, row.job);
const routeKey = (row: Route): string => key(row.tenant, row.region, row.pool);
const poolKey = (row: Destination): string => key(row.region, row.pool);

function entityKey(row: Rows[Role]): string {
  if ("job" in row) return jobKey(row);
  return "tenant" in row ? routeKey(row) : poolKey(row);
}

function unique(seen: Set<string>, value: string): void {
  check(!seen.has(value), "Duplicate key");
  seen.add(value);
}

export function parseInput(raw: unknown): Input {
  const { at, targets } = exact(raw, ["at", "targets"]);
  check(Array.isArray(targets) && targets.length >= 1 && targets.length <= 8, "Invalid targets");
  const seen = new Set<string>();
  return {
    at: integer(at, 0, 4_000_000_000),
    targets: Array.from(targets, (value: unknown): Target => {
      const t = exact(value, ["tenant", "job"]);
      const target = { tenant: id(t.tenant), job: id(t.job) };
      unique(seen, jobKey(target));
      return target;
    }),
  };
}

function validate<R extends Role>(role: R, row: Rows[Role]): asserts row is Rows[R] {
  const base = ["event", "receipt", "at"];
  id(row.event);
  id(row.receipt);
  integer(row.at, 0, 4_000_000_000);
  switch (role) {
    case "requests": {
      const r = exact(row, [...base, "tenant", "job", "home", "tier", "state", "need", "limit"]);
      id(r.tenant);
      id(r.job);
      id(r.home);
      check(r.tier === "P1" || r.tier === "P2", "Invalid tier");
      check(r.state === "RUN" || r.state === "HOLD", "Invalid request state");
      integer(r.need, 1, 1_000_000);
      integer(r.limit, 0, 100_000);
      break;
    }
    case "routes": {
      const r = exact(row, [...base, "tenant", "region", "pool", "state", "delay", "extra"]);
      id(r.tenant);
      id(r.region);
      id(r.pool);
      check(r.state === "ALLOW" || r.state === "BLOCK", "Invalid route state");
      integer(r.delay, 0, 100_000);
      integer(r.extra, 0, 10_000);
      break;
    }
    case "pools": {
      const r = exact(row, [...base, "region", "pool", "state", "spare"]);
      id(r.region);
      id(r.pool);
      check(r.state === "OPEN" || r.state === "DRAIN", "Invalid pool state");
      integer(r.spare, 0, 10_000_000);
    }
  }
}

export function normalize<R extends Role>(role: R, feed: Feed, raw: unknown[]): Rows[R][] {
  check(role === feed.role, "Wrong feed role");
  const events = new Set<string>();
  const versions = new Set<string>();
  const receipts = new Set<string>();
  return raw.map(value => {
    const row = feed.decode(value);
    validate(role, row);
    unique(events, row.event);
    unique(versions, key(entityKey(row), row.at));
    unique(receipts, row.receipt);
    return row;
  });
}

function current<T extends Change>(rows: T[], at: number, identify: (row: T) => string): Map<string, T> {
  const result = new Map<string, T>();
  for (const row of rows) {
    if (row.at > at) continue;
    const k = identify(row);
    const old = result.get(k);
    if (!old || old.at < row.at) result.set(k, row);
  }
  return result;
}

interface Placement { route: Route; pool: Pool; charged: number; tier: Request["tier"] }
interface Plan {
  slots: (Placement | undefined)[];
  p1: number;
  p2: number;
  cost: number;
  delay: number;
}

function better(a: Plan, b: Plan): boolean {
  if (a.p1 !== b.p1) return a.p1 > b.p1;
  if (a.p2 !== b.p2) return a.p2 > b.p2;
  if (a.cost !== b.cost) return a.cost < b.cost;
  if (a.delay !== b.delay) return a.delay < b.delay;
  for (let i = 0; i < a.slots.length; i++) {
    const x = a.slots[i]?.pool;
    const y = b.slots[i]?.pool;
    if (!x && !y) continue;
    if (!x || !y) return !!x;
    if (x.region !== y.region) return x.region < y.region;
    if (x.pool !== y.pool) return x.pool < y.pool;
  }
  return false;
}

type Status = "MISSING" | "HELD" | "UNREACHABLE" | "OVERSIZE" | "DEFERRED" | "PLACED";
export interface Decision extends Target {
  status: Status;
  request: string | null;
  region: string | null;
  pool: string | null;
  route: string | null;
  capacity: string | null;
  charged: number;
}

export function decide(input: Input, sources: Sources): { decisions: Decision[] } {
  const requests = current<Request>(sources.requests, input.at, jobKey);
  const routes = current(sources.routes, input.at, routeKey);
  const pools = current<Pool>(sources.pools, input.at, poolKey);
  const jobs = input.targets.map(t => requests.get(jobKey(t)));
  const statuses: Status[] = jobs.map(j => !j ? "MISSING" : j.state === "HOLD" ? "HELD" : "UNREACHABLE");
  const empty: Plan = { slots: Array(jobs.length).fill(undefined), p1: 0, p2: 0, cost: 0, delay: 0 };
  let plans = new Map<number, Plan>([[0, empty]]);

  // Process a whole pool at once. Plans placing the same subset of jobs
  // have identical options in every remaining pool, so keep only the best.
  for (const pool of pools.values()) {
    if (pool.state !== "OPEN") continue;
    const options: { i: number; placement: Placement }[] = [];
    jobs.forEach((job, i) => {
      if (!job || job.state !== "RUN" || job.home === pool.region) return;
      const route = routes.get(key(job.tenant, pool.region, pool.pool));
      if (!route || route.state !== "ALLOW" || route.delay > job.limit) return;
      const charged = Math.ceil(job.need * (10_000 + route.extra) / 10_000);
      if (charged > pool.spare) {
        if (statuses[i] === "UNREACHABLE") statuses[i] = "OVERSIZE";
        return;
      }
      statuses[i] = "DEFERRED";
      options.push({ i, placement: { route, pool, charged, tier: job.tier } });
    });
    if (!options.length) continue;
    const next = new Map(plans);
    function extend(mask: number, plan: Plan, start: number, left: number): void {
      for (let n = start; n < options.length; n++) {
        const { i, placement } = options[n]!;
        if ((mask & (1 << i)) || placement.charged > left) continue;
        const newMask = mask | (1 << i);
        const candidate: Plan = {
          slots: plan.slots.slice(),
          p1: plan.p1 + Number(placement.tier === "P1"),
          p2: plan.p2 + Number(placement.tier === "P2"),
          cost: plan.cost + placement.charged,
          delay: plan.delay + placement.route.delay,
        };
        candidate.slots[i] = placement;
        const old = next.get(newMask);
        if (!old || better(candidate, old)) next.set(newMask, candidate);
        extend(newMask, candidate, n + 1, left - placement.charged);
      }
    }
    for (const [mask, plan] of plans) extend(mask, plan, 0, pool.spare);
    plans = next;
  }

  let best = empty;
  for (const plan of plans.values()) if (better(plan, best)) best = plan;
  return { decisions: input.targets.map((target, i): Decision => {
    const p = best.slots[i];
    return {
      tenant: target.tenant, job: target.job, status: p ? "PLACED" : statuses[i]!,
      request: jobs[i]?.event ?? null, region: p?.pool.region ?? null, pool: p?.pool.pool ?? null,
      route: p?.route.event ?? null, capacity: p?.pool.event ?? null, charged: p?.charged ?? 0,
    };
  }) };
}
