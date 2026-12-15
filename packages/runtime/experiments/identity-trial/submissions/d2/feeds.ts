import { integer, object, requireValid, requirements, tuple, type Feed } from "./contract.js";

function decodeResult(raw: unknown) {
  const r = object(raw, ["ref", "match", "postedMs", "sides", "official"]);
  const [event, receipt] = tuple(r.ref, 2);
  const match = object(r.match, ["pool", "code", "version"]);
  const [left, right] = tuple(r.sides, 2);
  const [home, h] = tuple(left, 2), [away, a] = tuple(right, 2);
  const ms = integer(r.postedMs, 0, 4_000_000_000_000);
  requireValid(ms % 1000 === 0 && typeof r.official === "boolean", "Invalid result encoding");
  return { event, series: match.pool, game: match.code, rev: match.version, receipt,
    posted: ms / 1000, home, away, h, a, state: r.official ? "final" : "void" };
}

function decodePermit(raw: unknown) {
  const p = object(raw, ["ticket", "audit", "holder", "change", "issued", "span", "flag"]);
  const [team, series] = tuple(p.holder, 2);
  const span = object(p.span, ["from", "until"]);
  requireValid(typeof p.change === "string" && /^v[1-9][0-9]{0,5}$/.test(p.change), "Invalid version");
  requireValid(p.flag === "Y" || p.flag === "N", "Invalid license flag");
  return { event: p.ticket, series, team, rev: Number(p.change.slice(1)), receipt: p.audit,
    posted: p.issued, start: span.from, end: span.until, state: p.flag === "Y" ? "allow" : "bar" };
}

const ledger: Feed = { role: "results", tool: "read_text_file", profile: "arena-ledger",
  claims: requirements.results, decode: decodeResult };
const register: Feed = { role: "permits", tool: "git_show", profile: "club-register",
  claims: requirements.permits, decode: decodePermit };
export const feeds: Feed[] = [
  ledger,
  { ...ledger, profile: "arena-board", claims: { ...ledger.claims, history: "latest_only" } },
  register,
  { ...register, profile: "club-renewals", claims: { ...register.claims, window: "closed" } },
];
