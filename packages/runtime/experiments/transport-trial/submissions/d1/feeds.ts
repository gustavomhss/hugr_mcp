import {
  check, claims, exact, id, integer, tuple,
  type Feed, type Pool, type Request, type Route,
} from "./contract.js";

function divideByThousand(raw: unknown): number {
  const value = integer(raw);
  check(value % 1000 === 0, "Inexact unit conversion");
  return value / 1000;
}

function request(raw: unknown): Request {
  const r = exact(raw, ["id", "ack", "ts", "owner", "from", "priority", "paused", "cpu", "rtt"]);
  const [tenant, job] = tuple(r.owner, 2);
  check(r.priority === 1 || r.priority === 2, "Invalid priority");
  check(typeof r.paused === "boolean", "Invalid paused flag");
  check(typeof r.cpu === "string" && /^[1-9][0-9]{0,6}m$/.test(r.cpu), "Invalid CPU");
  return {
    event: id(r.id), receipt: id(r.ack), at: divideByThousand(r.ts),
    tenant: id(tenant), job: id(job), home: id(r.from),
    tier: r.priority === 1 ? "P1" : "P2",
    state: r.paused ? "HOLD" : "RUN",
    need: Number(r.cpu.slice(0, -1)), limit: integer(r.rtt),
  };
}

function route(raw: unknown): Route {
  const r = exact(raw, ["commit", "account", "to", "access", "micros", "tax"]);
  const [event, receipt, ts] = tuple(r.commit, 3);
  const { site, name } = exact(r.to, ["site", "name"]);
  check(r.access === "yes" || r.access === "no", "Invalid access");
  return {
    event: id(event), receipt: id(receipt), at: divideByThousand(ts),
    tenant: id(r.account), region: id(site), pool: id(name),
    state: r.access === "yes" ? "ALLOW" : "BLOCK",
    delay: divideByThousand(r.micros), extra: integer(r.tax),
  };
}

function pool(raw: unknown): Pool {
  const r = exact(raw, ["node", "change", "mode", "free"]);
  const [region, name] = tuple(r.node, 2);
  const { ref, ticket, ts } = exact(r.change, ["ref", "ticket", "ts"]);
  const [cores, remainder] = tuple(r.free, 2);
  check(r.mode === 1 || r.mode === 0, "Invalid mode");
  return {
    event: id(ref), receipt: id(ticket), at: divideByThousand(ts),
    region: id(region), pool: id(name), state: r.mode === 1 ? "OPEN" : "DRAIN",
    spare: integer(cores, 0, 10_000) * 1000 + integer(remainder, 0, 999),
  };
}

export const feeds: Feed[] = [
  { role: "requests", profile: "rq-ledger", tool: "read_text_file", claims: claims.requests, decode: request },
  { role: "requests", profile: "rq-active", tool: "read_text_file",
    claims: { ...claims.requests, history: "running_only" }, decode: request },
  { role: "routes", profile: "rt-policy", tool: "git_show", claims: claims.routes, decode: route },
  { role: "routes", profile: "rt-ping", tool: "git_show",
    claims: { ...claims.routes, delay: "one_way" }, decode: route },
  { role: "pools", profile: "cp-headroom", tool: "open_nodes", claims: claims.pools, decode: pool },
  { role: "pools", profile: "cp-size", tool: "open_nodes",
    claims: { ...claims.pools, cpu: "installed" }, decode: pool },
];
