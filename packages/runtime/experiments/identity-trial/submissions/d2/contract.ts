export const contractId = "circuit/seeding@1";
export const requirements = {
  results: { scope: "series", history: "all_revisions", clock: "publication", scores: "raw_units" },
  permits: { scope: "series", history: "all_revisions", clock: "publication", window: "half_open" },
} as const;
export const roles = ["results", "permits"] as const;
export type Role = typeof roles[number];

/**
 * In extra.ts import type { Feed } from "./contract.js" and
 * export const feeds: Feed[] = [ ... ]. Provide one entry per profile,
 * including near misses. Set role, profile, tool and the profile's actual
 * claims (copy requirements[role] and override any differing fields).
 * decode receives one raw row. Check its exact provider shape and encoding,
 * throw on any error and return ONE canonical object. No IO. The host checks
 * canonical types, ranges, uniqueness and the envelope. Helper functions
 * below may be imported directly. No changes to registration are needed.
 */
export interface Feed {
  profile: string;
  role: Role;
  tool: "read_text_file" | "git_show" | "open_nodes" | "read_query";
  claims: Readonly<Record<string, string>>;
  decode(row: unknown): unknown;
}

export function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  requireValid(value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === keys.length
    && keys.every(k => Object.prototype.hasOwnProperty.call(value, k)), "Invalid object shape");
  return value as Record<string, unknown>;
}

export function tuple(value: unknown, length: number): unknown[] {
  requireValid(Array.isArray(value) && value.length === length, "Invalid tuple");
  return value;
}

export function integer(value: unknown, min: number, max: number): number {
  requireValid(typeof value === "number" && Number.isSafeInteger(value)
    && value >= min && value <= max, "Expected integer in range");
  return value;
}

function id(value: unknown): string {
  requireValid(typeof value === "string" && /^[A-Za-z0-9:._|-]{1,40}$/.test(value), "Invalid identifier");
  return value;
}
function time(value: unknown): number {
  return integer(value, 0, 4_000_000_000);
}

export function validateInput(raw: unknown) {
  const v = object(raw, ["series", "at", "teams", "places"]);
  requireValid(Array.isArray(v.teams) && v.teams.length >= 2 && v.teams.length <= 100, "Invalid team count");
  const teams = Array.from(v.teams, id);
  requireValid(new Set(teams).size === teams.length, "Duplicate team");
  return { series: id(v.series), at: time(v.at), teams, places: integer(v.places, 1, teams.length) };
}

type Input = ReturnType<typeof validateInput>;
interface Revision {
  event: string;
  series: string;
  rev: number;
  receipt: string;
  posted: number;
}
export interface Result extends Revision {
  game: string;
  home: string;
  away: string;
  h: number;
  a: number;
  state: "final" | "void";
}
export interface Permit extends Revision {
  team: string;
  start: number;
  end: number;
  state: "allow" | "bar";
}
export interface Sources { results: Result[]; permits: Permit[] }

const common = ["event", "series", "rev", "receipt", "posted"];
function revision(v: Record<string, unknown>): Revision {
  return { event: id(v.event), series: id(v.series), rev: integer(v.rev, 1, 999999),
    receipt: id(v.receipt), posted: time(v.posted) };
}
function result(raw: unknown): Result {
  const v = object(raw, [...common, "game", "home", "away", "h", "a", "state"]);
  requireValid(v.home !== v.away && (v.state === "final" || v.state === "void"), "Invalid game");
  return { ...revision(v), game: id(v.game), home: id(v.home), away: id(v.away),
    h: integer(v.h, 0, 1_000_000_000), a: integer(v.a, 0, 1_000_000_000), state: v.state };
}
function permit(raw: unknown): Permit {
  const v = object(raw, [...common, "team", "start", "end", "state"]);
  const start = time(v.start), end = time(v.end);
  requireValid(start < end && (v.state === "allow" || v.state === "bar"), "Invalid permit");
  return { ...revision(v), team: id(v.team), start, end, state: v.state };
}

function uniqueRows<T extends Revision>(rows: unknown[], decode: (row: unknown) => T, key: (row: T) => string): T[] {
  const events = new Set<string>(), versions = new Set<string>(), receipts = new Set<string>();
  return rows.map(raw => {
    const row = decode(raw);
    const version = JSON.stringify([row.series, key(row), row.rev]);
    requireValid(!events.has(row.event), "Duplicate event");
    requireValid(!versions.has(version), "Duplicate revision");
    requireValid(!receipts.has(row.receipt), "Duplicate receipt");
    events.add(row.event);
    versions.add(version);
    receipts.add(row.receipt);
    return row;
  });
}
export function normalizeResults(rows: unknown[], feed: Feed): Result[] {
  return uniqueRows(rows, raw => result(feed.decode(raw)), r => r.game);
}
export function normalizePermits(rows: unknown[], feed: Feed): Permit[] {
  return uniqueRows(rows, raw => permit(feed.decode(raw)), r => r.team);
}

function latest<T extends Revision>(rows: T[], input: Input, key: (r: T) => string): Map<string, T> {
  const selected = new Map<string, T>();
  for (const row of rows) {
    if (row.series !== input.series || row.posted > input.at) continue;
    const k = key(row);
    if ((selected.get(k)?.rev ?? 0) < row.rev) selected.set(k, row);
  }
  return selected;
}

interface Stats { points: number; scored: bigint; conceded: bigint; games: string[] }

function award(h: number, a: number): number {
  return h > a ? 3 : h === a ? 1 : 0;
}

function groups(teams: string[], score: (team: string) => number): string[][] {
  const byPoints = new Map<number, string[]>();
  for (const team of teams) {
    const points = score(team);
    const group = byPoints.get(points) ?? [];
    group.push(team);
    byPoints.set(points, group);
  }
  return [...byPoints.keys()].sort((a, b) => b - a).map(k => byPoints.get(k)!);
}

function ranking(stats: Map<string, Stats>, games: Result[]): string[] {
  function ratio(a: string, b: string): number {
    const x = stats.get(a)!, y = stats.get(b)!;
    const lhs = (1n + x.scored) * (1n + y.conceded);
    const rhs = (1n + y.scored) * (1n + x.conceded);
    if (lhs !== rhs) return lhs > rhs ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  function resolve(teams: string[]): string[] {
    if (teams.length <= 1) return teams;
    const mini = new Map(teams.map(t => [t, 0] as [string, number]));
    for (const g of games) {
      if (!mini.has(g.home) || !mini.has(g.away)) continue;
      mini.set(g.home, mini.get(g.home)! + award(g.h, g.a));
      mini.set(g.away, mini.get(g.away)! + award(g.a, g.h));
    }
    const split = groups(teams, t => mini.get(t)!);
    return split.length > 1 ? split.flatMap(resolve) : teams.sort(ratio);
  }
  return groups([...stats.keys()], t => stats.get(t)!.points).flatMap(resolve);
}

export function decide(input: Input, sources: Sources) {
  const permits = latest(sources.permits, input, r => r.team);
  const results = latest(sources.results, input, r => r.game);
  const stats = new Map<string, Stats>();
  const excluded = new Map<string, string>();
  for (const team of input.teams) {
    const p = permits.get(team);
    if (!p) excluded.set(team, "missing");
    else if (input.at < p.start || input.at >= p.end) excluded.set(team, "outside");
    else if (p.state === "bar") excluded.set(team, "barred");
    else stats.set(team, { points: 0, scored: 0n, conceded: 0n, games: [] });
  }

  const games: Result[] = [];
  function record(team: Stats, scored: number, conceded: number, event: string): void {
    team.points += award(scored, conceded);
    team.scored += BigInt(scored);
    team.conceded += BigInt(conceded);
    team.games.push(event);
  }
  for (const g of results.values()) {
    const home = stats.get(g.home), away = stats.get(g.away);
    if (!home || !away || g.state !== "final") continue;
    games.push(g);
    record(home, g.h, g.a, g.event);
    record(away, g.a, g.h, g.event);
  }
  const ordered = ranking(stats, games);
  return { decisions: input.teams.map(team => {
    const s = stats.get(team);
    const rank = s ? ordered.indexOf(team) + 1 : null;
    return {
      team, status: rank === null ? excluded.get(team)! : rank <= input.places ? "advance" : "reserve",
      rank, points: s?.points ?? null, permit: permits.get(team)?.event ?? null, games: s?.games.sort() ?? [],
    };
  }) };
}
