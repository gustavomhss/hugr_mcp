import {
  claims, decimal, exact, integer, text,
  type Burst, type Feed, type Pass,
} from "./contract.js";

function decodeStrand(raw: unknown): Burst {
  const {node, key, postedAt, active, ownerId, meter} = exact(raw, [
    "node", "key", "postedAt", "active", "ownerId", "meter",
  ]);
  if (!Array.isArray(key) || key.length !== 2) throw new Error("Expected [job, version]");
  if (typeof active !== "boolean") throw new Error("Invalid active flag");

  const {engine, finish, micros} = exact(meter, ["engine", "finish", "micros"]);
  if (engine !== "C" && engine !== "G") throw new Error("Invalid strand engine");
  const duration = integer(micros, 1000, 999_999_999_000);
  if (duration % 1000 !== 0) throw new Error("Expected whole milliseconds");

  return {
    eid: text(node),
    job: text(key[0]),
    version: integer(key[1], 1),
    posted: integer(postedAt),
    state: active ? "live" : "void",
    tenant: String(integer(ownerId, 0, 9999)).padStart(4, "0"),
    tier: engine === "C" ? "CPU" : "GPU",
    end: integer(finish),
    millis: duration / 1000,
  };
}

function decodeDelta(raw: unknown): Pass {
  const row = exact(raw, [
    "event_id", "pass_id", "revision", "written", "status", "bill_to",
    "engine", "from_sec", "length_sec", "capacity",
  ]);
  const {status, engine} = row;
  if (status !== "I" && status !== "X") throw new Error("Invalid delta status");
  if (engine !== "c" && engine !== "g" && engine !== "*") throw new Error("Invalid delta engine");
  const start = integer(row.from_sec);
  const capacity = text(row.capacity);
  if (!capacity.endsWith("cr")) throw new Error("Expected capacity in credits");

  return {
    eid: text(row.event_id),
    pass: text(row.pass_id),
    version: integer(decimal(row.revision), 1),
    posted: integer(row.written),
    state: status === "I" ? "live" : "void",
    tenant: text(row.bill_to),
    tier: engine === "*" ? "ALL" : engine === "c" ? "CPU" : "GPU",
    start,
    stop: integer(start + integer(row.length_sec, 1)),
    credits: decimal(capacity.slice(0, -2)),
  };
}

export const feeds: Feed[] = [
  {profile: "strand-5", tool: "open_nodes", claims: claims.bursts, decode: decodeStrand},
  {profile: "strand-3", tool: "open_nodes", claims: {...claims.bursts, history: "latest"}, decode: decodeStrand},
  {profile: "delta-2", tool: "read_query", claims: claims.passes, decode: decodeDelta},
  {profile: "delta-8", tool: "read_query", claims: {...claims.passes, subject: "wallet"}, decode: decodeDelta},
];
