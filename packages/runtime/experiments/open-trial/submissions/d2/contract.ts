export const contractId = "edge/offset@1";
export const roles = ["bursts", "passes"] as const;
export type Role = typeof roles[number];
export type Claims = Readonly<Record<string, string>>;
export const claims = {
  bursts: { subject: "job", history: "revisions", meter: "elapsed" },
  passes: { subject: "pass", history: "revisions", balance: "issued" },
} as const satisfies Record<Role, Claims>;

/**
 * In extra.ts import { claims, exact, type Feed } from "./contract.js".
 * Export another named array, e.g.
 *   export const feeds: Feed[] = [
 *     { profile: "new-id", tool: "open_nodes", claims: claims.bursts, decode: decodeJob },
 *   ];
 * The host concatenates arrays. Use a unique profile ID per entry and give
 * every profile its documented claims, including near misses. The adapter
 * selects by exact claims and handles transport, envelope and provenance.
 * decode takes one raw row, validates its closed provider format (including
 * nested objects), and returns a canonical Burst or Pass object. Throw for
 * bad data. Shared validation below checks canonical fields and uniqueness.
 */
export interface Feed {
  profile: string;
  tool: "read_text_file" | "git_show" | "open_nodes" | "read_query";
  claims: Claims;
  decode: (raw: unknown) => unknown;
}

type Fields = Record<string, unknown>;
export function record(value: unknown): Fields {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected an object");
  }
  return value as Fields;
}

export function exact(value: unknown, keys: readonly string[]): Fields {
  const fields = record(value);
  if (Object.keys(fields).length !== keys.length || keys.some(k => !Object.hasOwn(fields, k))) {
    throw new Error("Incorrect fields, expected " + keys.join(", "));
  }
  return fields;
}

export function text(value: unknown): string {
  if (typeof value !== "string" || !value.length) throw new Error("Expected nonempty string");
  return value;
}

export function integer(value: unknown, min = 0, max = 999999999): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error("Invalid integer");
  }
  return value;
}

export function decimal(value: unknown): number {
  const s = text(value);
  if (!/^(?:0|[1-9][0-9]*)$/.test(s)) throw new Error("Invalid decimal");
  return integer(Number(s));
}

function token(value: unknown): string {
  const s = text(value);
  if (!/^[A-Z][A-Z0-9]{0,15}$/.test(s)) throw new Error("Invalid token");
  return s;
}

interface Input {
  asOf: number;
  requests: string[];
}

export function parseInput(value: unknown): Input {
  const {asOf, requests} = exact(value, ["asOf", "requests"]);
  if (!Array.isArray(requests) || !requests.length) throw new Error("Expected requests");
  const jobs = Array.from(requests, token);
  if (new Set(jobs).size !== jobs.length) throw new Error("Duplicate request");
  return {asOf: integer(asOf), requests: jobs};
}

interface Revision {
  eid: string;
  version: number;
  posted: number;
  state: "live" | "void";
  tenant: string;
}
export interface Burst extends Revision {
  job: string;
  tier: "CPU" | "GPU";
  end: number;
  millis: number;
}
export interface Pass extends Revision {
  pass: string;
  tier: "CPU" | "GPU" | "ALL";
  start: number;
  stop: number;
  credits: number;
}
export interface Sources {
  bursts: Burst[];
  passes: Pass[];
}

const common = ["eid", "version", "posted", "state", "tenant", "tier"];
function revision(row: Fields): Revision {
  const {state, tenant} = row;
  if (state !== "live" && state !== "void") throw new Error("Invalid state");
  if (typeof tenant !== "string" || !/^[0-9]{4}$/.test(tenant)) throw new Error("Invalid tenant");
  return {
    eid: token(row.eid), version: integer(row.version, 1),
    posted: integer(row.posted), state, tenant,
  };
}

function burst(raw: unknown): Burst {
  const row = exact(raw, [...common, "job", "end", "millis"]);
  const {tier} = row;
  if (tier !== "GPU" && tier !== "CPU") throw new Error("Invalid job tier");
  return {
    ...revision(row), job: token(row.job), tier,
    end: integer(row.end), millis: integer(row.millis, 1),
  };
}

function pass(raw: unknown): Pass {
  const row = exact(raw, [...common, "pass", "start", "stop", "credits"]);
  const {tier} = row;
  if (tier !== "ALL" && tier !== "GPU" && tier !== "CPU") throw new Error("Invalid pass tier");
  const start = integer(row.start);
  const stop = integer(row.stop);
  if (start >= stop) throw new Error("Invalid pass window");
  return {
    ...revision(row), pass: token(row.pass), tier,
    start, stop, credits: integer(row.credits),
  };
}

export function normalize<R extends Role>(role: R, rows: unknown[], decode: Feed["decode"]): Sources[R];
export function normalize(role: Role, rows: unknown[], decode: Feed["decode"]): (Burst | Pass)[] {
  const ids = new Set<string>();
  const keys = new Set<string>();
  const validate = role === "bursts" ? burst : pass;
  return rows.map(raw => {
    const row = validate(decode(raw));
    const key = ("job" in row ? row.job : row.pass) + "#" + row.version;
    if (ids.has(row.eid) || keys.has(key)) throw new Error("Duplicate revision or evidence in " + role);
    ids.add(row.eid);
    keys.add(key);
    return row;
  });
}

function latest<T extends Revision>(rows: T[], asOf: number, id: (r: T) => string): Map<string, T> {
  const byId = new Map<string, T>();
  for (const row of rows) {
    if (row.posted > asOf) continue;
    const key = id(row);
    if ((byId.get(key)?.version ?? 0) < row.version) byId.set(key, row);
  }
  return byId;
}

function ascii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

interface Decision {
  job: string;
  status: "missing" | "withdrawn" | "pending" | "offset" | "short" | "uncovered";
  cost: number;
  using: string | null;
  evidence: string[];
}

export function decide({asOf, requests}: Input, sources: Sources): {decisions: Decision[]} {
  const jobs = latest(sources.bursts, asOf, b => b.job);
  const passes = latest(sources.passes, asOf, p => p.pass);
  // All jobs share the same candidate priority. Keep balances private to this simulation.
  const pool = Array.from(passes.values())
    .filter(p => p.state === "live")
    .sort((a, b) => a.stop - b.stop || Number(a.tier === "ALL") - Number(b.tier === "ALL")
      || ascii(a.pass, b.pass))
    .map(p => ({pass: p, remaining: p.credits}));

  const results = new Map<string, Decision>();
  const ready: Burst[] = [];
  for (const job of requests) {
    const row = jobs.get(job);
    if (row && row.state === "live" && row.end <= asOf) {
      ready.push(row);
      continue;
    }
    results.set(job, {
      job, status: !row ? "missing" : row.state === "void" ? "withdrawn" : "pending",
      cost: 0, using: null, evidence: row ? [row.eid] : [],
    });
  }
  ready.sort((a, b) => a.end - b.end || ascii(a.job, b.job));
  for (const row of ready) {
    const cost = Math.ceil(row.millis * (row.tier === "GPU" ? 3 : 1) / 1000);
    const candidates = pool.filter(({pass: p}) => p.tenant === row.tenant
      && (p.tier === "ALL" || p.tier === row.tier) && p.start <= row.end && row.end < p.stop);
    const chosen = candidates.find(c => c.remaining >= cost);
    if (chosen) chosen.remaining -= cost;
    results.set(row.job, {
      job: row.job, status: chosen ? "offset" : candidates.length ? "short" : "uncovered",
      cost, using: chosen?.pass.eid ?? null,
      evidence: [row.eid, ...candidates.map(c => c.pass.eid)],
    });
  }
  return {decisions: requests.map(job => results.get(job)!)};
}
