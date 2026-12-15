import { claims, decimal, exact, integer, text, type Feed } from "./contract.js";

function rill(raw: unknown): unknown {
  const row = exact(raw, ["trace", "run", "at", "op", "account", "class", "ended", "duration"]);
  const run = text(row.run).split("#");
  if (run.length !== 2) throw new Error("Invalid run");
  const account = text(row.account);
  if (!account.startsWith("acct/")) throw new Error("Invalid account");
  const duration = text(row.duration);
  if (!duration.endsWith("ms")) throw new Error("Expected milliseconds");
  if (row.op !== "+" && row.op !== "-") throw new Error("Invalid op");
  if (row.class !== "standard" && row.class !== "accelerated") throw new Error("Invalid class");
  return {
    eid: row.trace, job: run[0], version: decimal(run[1]), posted: row.at,
    state: row.op === "+" ? "live" : "void", tenant: account.slice(5),
    tier: row.class === "standard" ? "CPU" : "GPU", end: row.ended,
    millis: decimal(duration.slice(0, -2)),
  };
}

function cedar(raw: unknown): unknown {
  const row = exact(raw, ["hash", "grant", "saved", "revoked", "owner", "scope", "window", "units"]);
  const grant = exact(row.grant, ["code", "rev"]);
  if (typeof row.revoked !== "boolean") throw new Error("Invalid revoked flag");
  if (!Array.isArray(row.window) || row.window.length !== 2) throw new Error("Invalid window");
  const scope = integer(row.scope, 0, 2);
  return {
    eid: row.hash, pass: grant.code, version: grant.rev, posted: row.saved,
    state: row.revoked ? "void" : "live", tenant: String(integer(row.owner, 0, 9999)).padStart(4, "0"),
    tier: ["ALL", "CPU", "GPU"][scope], start: row.window[0], stop: row.window[1], credits: row.units,
  };
}

export const feeds: Feed[] = [
  { profile: "rill-41", tool: "read_text_file", claims: claims.bursts, decode: rill },
  { profile: "rill-42", tool: "read_text_file", claims: {...claims.bursts, meter: "rounded"}, decode: rill },
  { profile: "cedar-9", tool: "git_show", claims: claims.passes, decode: cedar },
  { profile: "cedar-7", tool: "git_show", claims: {...claims.passes, balance: "remaining"}, decode: cedar },
];
