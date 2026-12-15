export const contractId = "forge/press@1";
export const roles = ["orders", "routes", "slots"] as const;
export type Role = typeof roles[number];
export type Claims = Readonly<Record<string, string>>;
export const required: Record<Role, Claims> = {
  orders: { scope: "site_job", history: "including_void", due: "inclusive_finish" },
  routes: { scope: "site_part_model", history: "including_off", duration: "nominal_seconds" },
  slots: { scope: "site_press_slot", history: "including_hold", speed: "percent_of_nominal" },
};

interface Update {
  event: string;
  site: string;
  tick: number;
  ref: string;
}
export interface Order extends Update {
  job: string;
  part: string;
  ready: number;
  due: number;
  tier: "rush" | "normal";
  state: "live" | "void";
}
export interface Route extends Update {
  part: string;
  model: string;
  seconds: number;
  mode: "main" | "alt" | "off";
}
export interface Slot extends Update {
  press: string;
  slot: string;
  model: string;
  open: number;
  close: number;
  speed: number;
  state: "free" | "hold";
}
export interface Rows { orders: Order; routes: Route; slots: Slot }
export type Sources = { [R in Role]: Rows[R][] };
export type Tool = "git_show" | "read_text_file" | "open_nodes" | "read_query";

/**
 * In extra.ts import helpers and types from "./contract.js" only.
 * Define a pure function per format, e.g. function decode(raw: unknown): Order.
 * Check exact raw shapes, codes and units before converting. Throw on errors.
 * Export an array (host concatenates it with the original feeds), e.g.
 * export const feeds: Feed[] = [
 *   {profile: "new1", role: "orders", tool: "read_query", claims: actualClaims, decode}
 * ];
 * Register each profile including near misses with its own actual claims.
 * The adapter owns locators, codecs, envelopes and selection. normalize below
 * checks the resulting canonical rows and all independent unique keys.
 */
export type Feed = { [R in Role]: {
  role: R;
  profile: string;
  tool: Tool;
  claims: Claims;
  decode: (raw: unknown) => Rows[R];
} }[Role];

export function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error(reason);
}
export function object(value: unknown): Record<string, unknown> {
  check(value !== null && typeof value === "object" && !Array.isArray(value), "Expected object");
  return value as Record<string, unknown>;
}
export function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  const row = object(value);
  check(Object.keys(row).length === keys.length && keys.every(k => Object.hasOwn(row, k)), "Invalid keys");
  return row;
}
export function tuple(value: unknown, length: number): unknown[] {
  check(Array.isArray(value) && value.length === length, "Invalid tuple");
  return value;
}
export function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  check(typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max, "Invalid integer");
  return value;
}
export function flag(value: unknown): boolean {
  check(typeof value === "boolean", "Expected boolean");
  return value;
}
export function identifier(value: unknown): string {
  check(typeof value === "string" && /^[A-Za-z0-9:_-]+$/.test(value), "Invalid identifier");
  return value;
}
export function oneOf<T extends string>(value: unknown, choices: readonly T[]): T {
  const match = choices.find(c => c === value);
  check(match !== undefined, "Invalid code");
  return match;
}

interface Input { asOf: number; allowAlt: boolean }
export function parseInput(value: unknown): Input {
  const input = fields(value, ["asOf", "allowAlt"]);
  return { asOf: integer(input.asOf, 0, 1000000), allowAlt: flag(input.allowAlt) };
}

const identities: { [R in Role]: (row: Rows[R]) => string[] } = {
  orders: (o: Order) => [o.site, o.job],
  routes: (r: Route) => [r.site, r.part, r.model],
  slots: (s: Slot) => [s.site, s.press, s.slot],
};
function validate<R extends Role>(role: R, value: unknown): asserts value is Rows[R] {
  const row = object(value);
  const common = ["site", "event", "tick", "ref"];
  identifier(row.site);
  identifier(row.event);
  identifier(row.ref);
  integer(row.tick, 0, 1000000);
  switch (role) {
    case "orders":
      fields(row, [...common, "job", "part", "ready", "due", "tier", "state"]);
      identifier(row.job);
      identifier(row.part);
      check(integer(row.ready, 0, 1440) < integer(row.due, 0, 1440), "Invalid order window");
      oneOf(row.tier, ["rush", "normal"]);
      oneOf(row.state, ["live", "void"]);
      break;
    case "routes":
      fields(row, [...common, "part", "model", "seconds", "mode"]);
      identifier(row.part);
      identifier(row.model);
      integer(row.seconds, 1, 86400);
      oneOf(row.mode, ["main", "alt", "off"]);
      break;
    case "slots":
      fields(row, [...common, "press", "slot", "model", "open", "close", "speed", "state"]);
      identifier(row.press);
      identifier(row.slot);
      identifier(row.model);
      check(integer(row.open, 0, 1440) < integer(row.close, 0, 1440), "Invalid slot window");
      integer(row.speed, 1, 400);
      oneOf(row.state, ["free", "hold"]);
      break;
    default: throw new Error("Unknown role");
  }
}

function unique(seen: Set<string>, key: string): void {
  check(!seen.has(key), "Duplicate key");
  seen.add(key);
}
export function normalize<R extends Role>(role: R, feed: Feed, raw: unknown[]): Rows[R][] {
  check(role === feed.role, "Unexpected role");
  const events = new Set<string>(), versions = new Set<string>(), refs = new Set<string>();
  const identity = identities[role];
  return raw.map(value => {
    const row: unknown = feed.decode(value);
    validate(role, row);
    unique(events, row.event);
    unique(versions, JSON.stringify([...identity(row), row.tick]));
    unique(refs, row.ref);
    return row;
  });
}

function latest<T extends Update>(rows: T[], asOf: number, identity: (row: T) => string[]): T[] {
  const current = new Map<string, T>();
  for (const row of rows) {
    if (row.tick > asOf) continue;
    const key = JSON.stringify(identity(row));
    const previous = current.get(key);
    if (!previous || previous.tick < row.tick) current.set(key, row);
  }
  return [...current.values()];
}

interface Run { route: Route; slot: Slot; start: number; finish: number }
interface Options {
  order: Order;
  runs: Run[];
  omitted: "VOID" | "NO_ROUTE" | "NO_FIT" | "BUMPED";
}
function compare(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }
function options(order: Order, routes: Route[], slots: Slot[]): Options {
  const runs: Run[] = [];
  if (order.state === "void") return { order, runs, omitted: "VOID" };
  const permitted = routes.filter(r => r.site === order.site && r.part === order.part);
  if (!permitted.length) return { order, runs, omitted: "NO_ROUTE" };
  for (const route of permitted) {
    for (const slot of slots) {
      if (slot.site !== order.site || slot.model !== route.model) continue;
      const start = Math.max(order.ready, slot.open);
      const finish = start + Math.ceil(route.seconds * 100 / (60 * slot.speed));
      if (finish <= order.due && finish <= slot.close) runs.push({ route, slot, start, finish });
    }
  }
  runs.sort((a, b) => compare(a.route.event, b.route.event) || compare(a.slot.event, b.slot.event));
  return { order, runs, omitted: runs.length ? "BUMPED" : "NO_FIT" };
}

function conflicts(a: Run, b: Run): boolean {
  return a.slot.event === b.slot.event ||
    (a.slot.site === b.slot.site && a.slot.press === b.slot.press &&
     a.start < b.finish && b.start < a.finish);
}

// Search in the exact sequence tie-break order, booking branches first.
// Once a score is reached, a later equal score can never replace it.
interface Score { rush: number; count: number; alt: number; finish: number }
function better(a: Score, b: Score): boolean {
  return (a.rush - b.rush || a.count - b.count || b.alt - a.alt || b.finish - a.finish) > 0;
}
function optimize(choices: Options[]): Map<string, Run> {
  const active = choices.filter(c => c.runs.length > 0);
  const empty: Score = { rush: 0, count: 0, alt: 0, finish: 0 };
  // Optimistic suffix bound: all remaining orders book independently at
  // their minimum costs. Cost bounds matter only when all must be booked.
  const bounds: Score[] = [];
  bounds[active.length] = empty;
  for (let i = active.length - 1; i >= 0; --i) {
    const { order, runs } = active[i]!;
    const next = bounds[i + 1]!;
    bounds[i] = {
      rush: next.rush + Number(order.tier === "rush"),
      count: next.count + 1,
      alt: next.alt + Number(runs.every(r => r.route.mode === "alt")),
      finish: next.finish + runs.reduce((n, run) => Math.min(n, run.finish), Infinity),
    };
  }
  const booked = new Map<string, Run>();
  let best = new Map<string, Run>();
  let high: Score = empty;
  function visit(i: number, score: Score): void {
    const remaining = bounds[i]!;
    if (!better({
      rush: score.rush + remaining.rush, count: score.count + remaining.count,
      alt: score.alt + remaining.alt, finish: score.finish + remaining.finish,
    }, high)) return;
    if (i === active.length) {
      high = score;
      best = new Map(booked);
      return;
    }
    const { order, runs } = active[i]!;
    candidate: for (const run of runs) {
      for (const prior of booked.values()) if (conflicts(prior, run)) continue candidate;
      booked.set(order.event, run);
      visit(i + 1, {
        rush: score.rush + Number(order.tier === "rush"), count: score.count + 1,
        alt: score.alt + Number(run.route.mode === "alt"), finish: score.finish + run.finish,
      });
      booked.delete(order.event);
    }
    visit(i + 1, score);
  }
  visit(0, empty);
  return best;
}

export function decide(sources: Sources, { asOf, allowAlt }: Input) {
  const orders = latest(sources.orders, asOf, identities.orders)
    .sort((a, b) => compare(a.site, b.site) || compare(a.job, b.job));
  const routes = latest(sources.routes, asOf, identities.routes)
    .filter(r => r.mode === "main" || (allowAlt && r.mode === "alt"));
  const slots = latest(sources.slots, asOf, identities.slots).filter(s => s.state === "free");
  const choices = orders.map(order => options(order, routes, slots));
  const plan = optimize(choices);
  const decisions = choices.map(({ order, omitted }) => {
    const run = plan.get(order.event);
    return {
      order: order.event, status: run ? "BOOK" : omitted,
      route: run?.route.event ?? null, slot: run?.slot.event ?? null,
      start: run?.start ?? null, finish: run?.finish ?? null,
    };
  });
  return { decisions };
}
