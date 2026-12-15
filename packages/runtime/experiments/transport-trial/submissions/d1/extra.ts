import {
  check, claims, exact, id, integer, tuple,
  type Feed, type Pool, type Request, type Route,
} from "./contract.js";

function decodeRequest(raw: unknown): Request {
  const row = exact(raw, ["key", "revision", "source", "class", "intent", "microcores", "maxMs"]);
  const { account, service } = exact(row.key, ["account", "service"]);
  const [event, at, receipt] = tuple(row.revision, 3);
  check(row.class === "urgent" || row.class === "normal", "Invalid work class");
  check(row.intent === "move" || row.intent === "stop", "Invalid work intent");
  const microcores = integer(row.microcores, 1_000, 1_000_000_000);
  check(microcores % 1_000 === 0, "Expected whole millicores");
  return {
    event: id(event), at: integer(at, 0, 4_000_000_000), receipt: id(receipt),
    tenant: id(account), job: id(service), home: id(row.source),
    tier: row.class === "urgent" ? "P1" : "P2",
    state: row.intent === "move" ? "RUN" : "HOLD",
    need: microcores / 1_000, limit: integer(row.maxMs, 0, 100_000),
  };
}

function decodeRoute(raw: unknown): Route {
  const row = exact(raw, ["row", "posting", "valid", "path", "denied", "metrics"]);
  const [tenant, region, pool] = tuple(row.path, 3);
  const [delay, percent] = tuple(row.metrics, 2);
  check(typeof row.denied === "boolean", "Invalid denial flag");
  check(typeof percent === "string" && /^(?:0|[1-9][0-9]{0,2})\.[0-9]{2}%$/.test(percent),
    "Invalid surcharge percentage");
  return {
    event: id(row.row), receipt: id(row.posting), at: integer(row.valid, 0, 4_000_000_000),
    tenant: id(tenant), region: id(region), pool: id(pool),
    state: row.denied ? "BLOCK" : "ALLOW", delay: integer(delay, 0, 100_000),
    extra: integer(Number(percent.slice(0, -1).replace(".", "")), 0, 10_000),
  };
}

function decodePool(raw: unknown): Pool {
  const row = exact(raw, ["record", "when", "location", "status", "milli"]);
  const [receipt, event] = tuple(row.record, 2);
  const { region, rack } = exact(row.location, ["region", "rack"]);
  check(row.status === "ready" || row.status === "evacuating", "Invalid fleet status");
  return {
    event: id(event), receipt: id(receipt), at: integer(row.when, 0, 4_000_000_000),
    region: id(region), pool: id(rack), state: row.status === "ready" ? "OPEN" : "DRAIN",
    spare: integer(row.milli, 0, 10_000_000),
  };
}

export const feeds: Feed[] = [
  { profile: "work-journal", role: "requests", tool: "open_nodes",
    claims: claims.requests, decode: decodeRequest },
  { profile: "work-pods", role: "requests", tool: "open_nodes",
    claims: { ...claims.requests, cpu: "per_replica" }, decode: decodeRequest },
  { profile: "edge-audit", role: "routes", tool: "read_query",
    claims: claims.routes, decode: decodeRoute },
  { profile: "edge-site", role: "routes", tool: "read_query",
    claims: { ...claims.routes, scope: "regional_default" }, decode: decodeRoute },
  { profile: "fleet-changes", role: "pools", tool: "read_text_file",
    claims: claims.pools, decode: decodePool },
  { profile: "fleet-live", role: "pools", tool: "read_text_file",
    claims: { ...claims.pools, history: "open_only" }, decode: decodePool },
];
