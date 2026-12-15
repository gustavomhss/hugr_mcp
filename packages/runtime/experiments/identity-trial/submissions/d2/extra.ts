import { integer, object, requirements, requireValid, tuple, type Feed } from "./contract.js";

function units(value: unknown): number {
  requireValid(typeof value === "string" && /^(?:0|[1-9][0-9]{0,9})$/.test(value),
    "Expected unsigned decimal score");
  return integer(Number(value), 0, 1_000_000_000);
}

function decodeResult(raw: unknown): Record<string, unknown> {
  const row = object(raw, ["node", "ledger", "route", "published", "visitor", "host", "kind"]);
  const [game, rev, series] = tuple(row.route, 3);
  const visitor = object(row.visitor, ["club", "units"]);
  const host = object(row.host, ["club", "units"]);
  requireValid(row.kind === 10 || row.kind === 20, "Invalid result kind");
  return {
    event: row.node, series, game, rev, receipt: row.ledger, posted: row.published,
    home: host.club, away: visitor.club, h: units(host.units), a: units(visitor.units),
    state: row.kind === 10 ? "final" : "void",
  };
}

function seconds(value: unknown): number {
  const ms = integer(value, 0, 4_000_000_000_000);
  requireValid(ms % 1000 === 0, "Expected whole seconds in milliseconds");
  return ms / 1000;
}

function decodePermit(raw: unknown): Record<string, unknown> {
  const row = object(raw, ["pk", "trace", "times", "blocked"]);
  const pk = object(row.pk, ["pool", "club", "seq"]);
  const [receipt, event] = tuple(row.trace, 2);
  const [posted, start, end] = tuple(row.times, 3);
  requireValid(typeof row.blocked === "boolean", "Invalid blocked flag");
  return {
    event, series: pk.pool, team: pk.club, rev: pk.seq, receipt,
    posted: seconds(posted), start: seconds(start), end: seconds(end),
    state: row.blocked ? "bar" : "allow",
  };
}

const scores: Feed = {
  profile: "score-nodes", role: "results", tool: "open_nodes",
  claims: requirements.results, decode: decodeResult,
};
const licenses: Feed = {
  profile: "license-audit", role: "permits", tool: "read_query",
  claims: requirements.permits, decode: decodePermit,
};

export const feeds: Feed[] = [
  scores,
  { ...scores, profile: "score-display", claims: { ...scores.claims, scores: "rounded" } },
  licenses,
  { ...licenses, profile: "license-intake", claims: { ...licenses.claims, clock: "submission" } },
];
