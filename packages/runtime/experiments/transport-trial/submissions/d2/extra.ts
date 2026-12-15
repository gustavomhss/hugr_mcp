import {
  check, claims, code, integer, maxCents, maxTime, object, tuple,
  type Batch, type Charge, type Feed, type Revision,
} from "./contract.js";

function unsigned(value: unknown, min: number, max: number): number {
  check(typeof value === "string" && /^(?:0|[1-9][0-9]*)$/.test(value),
    "Expected a canonical unsigned integer string");
  return integer(Number(value), min, max);
}

function seconds(value: unknown): number {
  const ms = integer(value, 0, maxTime * 1000);
  check(ms % 1000 === 0, "Expected whole seconds");
  return ms / 1000;
}

function capture(raw: unknown): Charge {
  const [receipt, id, sale, paid, gross, fee] = tuple(raw, 6);
  const [lane, order, shop] = tuple(sale, 3);
  const ppm = integer(fee, 0, 1_000_000);
  check(ppm % 100 === 0, "Expected whole basis points");
  return {
    id: code(id), shop: code(shop), order: code(order), receipt: code(receipt),
    lane: code(lane), paid: integer(paid, 0, maxTime),
    gross: integer(gross, 1, maxCents), bps: ppm / 100,
  };
}

function state(result: unknown): Revision["state"] {
  switch (result) {
    case "open": return "WAIT";
    case "credit": return "ALLOW";
    case "denied": return "DROP";
    default: throw new Error("Invalid claim result");
  }
}

function revision(raw: unknown): Revision {
  const {ref, change, sale, issue, at, result, cents} = object(raw,
    ["ref", "change", "sale", "issue", "at", "result", "cents"]);
  const [order, shop] = tuple(sale, 2);
  const details = object(issue, ["code", "version"]);
  return {
    id: code(change), shop: code(shop), order: code(order), claim: code(details.code),
    rev: unsigned(details.version, 1, 999999), trace: code(ref), posted: seconds(at),
    state: state(result), amount: integer(cents, 0, maxCents),
  };
}

function batch(raw: unknown): Batch {
  const [wire, close, id, route, live, cap] = tuple(raw, 6);
  const {channel, seller} = object(route, ["channel", "seller"]);
  check(typeof live === "boolean", "Expected a boolean live flag");
  return {
    id: code(id), shop: code(seller), lane: code(channel), close: seconds(close),
    wire: code(wire), live, cap: unsigned(cap, 0, maxCents),
  };
}

export const feeds: Feed[] = [
  {profile: "counter/seller-v2", role: "charges", tool: "open_nodes",
    claims: claims.charges, decode: capture},
  {profile: "counter/network-v2", role: "charges", tool: "open_nodes",
    claims: {...claims.charges, scope: "network_order"}, decode: capture},
  {profile: "claims/history-v4", role: "returns", tool: "read_query",
    claims: claims.returns, decode: revision},
  {profile: "claims/latest-v4", role: "returns", tool: "read_query",
    claims: {...claims.returns, event: "claim_snapshot"}, decode: revision},
  {profile: "remit/lane-v1", role: "batches", tool: "read_text_file",
    claims: claims.batches, decode: batch},
  {profile: "remit/shared-v1", role: "batches", tool: "read_text_file",
    claims: {...claims.batches, scope: "seller"}, decode: batch},
];
