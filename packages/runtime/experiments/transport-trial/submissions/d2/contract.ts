export const contractId = "market/remit@1";
export const roles = ["charges", "returns", "batches"] as const;
export type Role = typeof roles[number];
export const claims = {
  charges: {event: "capture", scope: "seller_order", fee: "residual_bps"},
  returns: {event: "claim_revision", scope: "seller_order_claim", clock: "posted"},
  batches: {event: "close", scope: "seller_lane", capacity: "net_cents"},
} as const;

export interface Charge {
  id: string; shop: string; order: string; receipt: string; lane: string;
  paid: number; gross: number; bps: number;
}
export interface Revision {
  id: string; shop: string; order: string; claim: string; rev: number;
  trace: string; posted: number; state: "WAIT" | "ALLOW" | "DROP"; amount: number;
}
export interface Batch {
  id: string; shop: string; lane: string; close: number;
  wire: string; live: boolean; cap: number;
}
export interface Rows { charges: Charge; returns: Revision; batches: Batch }
export type Sources = { [R in Role]: Rows[R][] };
export type Tool = "read_text_file" | "git_show" | "open_nodes" | "read_query";
export type Feed = {
  [R in Role]: {
    profile: string;
    role: R;
    claims: Readonly<Record<string, string>>;
    tool: Tool;
    decode: (raw: unknown) => Rows[R];
  }
}[Role];

/**
 * In extra.ts import {claims, type Feed, type Charge, ...} from "./contract.js".
 * Write a pure decoder e.g. function capture(raw: unknown): Charge { ... }
 * checking exact provider shapes and encodings. Export an array like
 * export const feeds: Feed[] = [
 *   {profile:"example/v1", role:"charges", tool:"read_query",
 *    claims:claims.charges, decode:capture},
 *   {profile:"example/gross", role:"charges", tool:"read_query",
 *    claims:{...claims.charges, fee:"gross_bps"}, decode:capture},
 * ];
 * Include all profiles, with their actual claims. The host combines arrays.
 * The contract checks canonical fields, limits and independent keys below.
 */
export function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
export function object(value: unknown, fields: readonly string[]): Record<string, unknown> {
  check(value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === fields.length
    && fields.every(field => Object.hasOwn(value, field)), "Invalid object shape");
  return value as Record<string, unknown>;
}
export function tuple(value: unknown, length: number): unknown[] {
  check(Array.isArray(value) && value.length === length, "Invalid tuple");
  return value;
}
export function code(value: unknown): string {
  check(typeof value === "string" && /^[A-Za-z0-9_|:-]{1,40}$/.test(value), "Invalid code");
  return value;
}
export function integer(value: unknown, min: number, max: number): number {
  check(typeof value === "number" && Number.isSafeInteger(value)
    && min <= value && value <= max, "Invalid integer");
  return value;
}
export const maxTime = 9999999999;
export const maxCents = 9000000000000;

interface Input { asOf: number; receipts: string[] }
export function parseInput(value: unknown): Input {
  const {asOf, receipts} = object(value, ["asOf", "receipts"]);
  check(Array.isArray(receipts) && receipts.length >= 1 && receipts.length <= 100,
    "Expected 1-100 receipts");
  const ids = Array.from(receipts, code);
  check(new Set(ids).size === ids.length, "Repeated receipt");
  return {asOf: integer(asOf, 0, maxTime), receipts: ids};
}

// JSON arrays preserve component boundaries and numeric types. Each key
// position gets its own namespace, local to this export.
function key(...parts: (string | number)[]): string {
  return JSON.stringify(parts);
}
function normalize<T>(raw: unknown[], decode: (row: unknown) => T,
                      validate: (row: T) => string[]): T[] {
  const seen: Set<string>[] = [];
  return raw.map(value => {
    const row = decode(value);
    validate(row).forEach((k, i) => {
      const entries = seen[i] ??= new Set<string>();
      check(!entries.has(k), "Duplicate canonical key");
      entries.add(k);
    });
    return row;
  });
}

export function loadRows(sources: Sources, feed: Feed, raw: unknown[]): void {
  switch (feed.role) {
    case "charges":
      sources.charges = normalize(raw, feed.decode, c => {
        object(c, ["id","shop","order","receipt","lane","paid","gross","bps"]);
        code(c.lane);
        integer(c.paid, 0, maxTime);
        integer(c.gross, 1, maxCents);
        integer(c.bps, 0, 10000);
        return [key(code(c.id)), key(code(c.shop), code(c.order)), key(code(c.receipt))];
      });
      break;
    case "returns":
      sources.returns = normalize(raw, feed.decode, r => {
        object(r, ["id","shop","order","claim","rev","trace","posted","state","amount"]);
        integer(r.rev, 1, 999999);
        integer(r.posted, 0, maxTime);
        integer(r.amount, 0, maxCents);
        check(r.state === "WAIT" || r.state === "ALLOW" || r.state === "DROP", "Invalid state");
        return [key(code(r.id)), key(code(r.shop), code(r.order), code(r.claim), r.rev),
          key(code(r.trace))];
      });
      break;
    case "batches":
      sources.batches = normalize(raw, feed.decode, b => {
        object(b, ["id","shop","lane","close","wire","live","cap"]);
        integer(b.close, 0, maxTime);
        integer(b.cap, 0, maxCents);
        check(typeof b.live === "boolean", "Invalid live flag");
        return [key(code(b.id)), key(code(b.shop), code(b.lane), b.close), key(code(b.wire))];
      });
      break;
  }
}

interface Decision {
  receipt: string;
  status: "MISSING" | "UNCLOSED" | "HELD" | "ZERO" | "FULL" | "PAID";
  charge: string | null;
  batch: string | null;
  returns: string[];
  net: number | null;
}
function netCents(c: Charge, winners: Revision[]): number | null {
  let residual = BigInt(c.gross);
  for (const row of winners) {
    if (row.state === "WAIT") return null;
    if (row.state === "ALLOW") residual -= BigInt(row.amount);
  }
  if (residual <= 0n) return 0;
  const product = residual * BigInt(c.bps);
  let fee = product / 10000n;
  const rem = product % 10000n;
  if (rem > 5000n || (rem === 5000n && fee % 2n === 1n)) fee++;
  return Number(residual - fee);
}

export function decide(input: Input, sources: Sources): {decisions: Decision[]} {
  const outcomes = new Map<string, Decision>();
  for (const receipt of input.receipts) {
    outcomes.set(receipt, {receipt, status:"MISSING", charge:null, batch:null, returns:[], net:null});
  }
  const selected = sources.charges
    .filter(c => c.paid <= input.asOf && outcomes.has(c.receipt))
    .sort((a,b) => a.paid - b.paid || (a.receipt < b.receipt ? -1 : a.receipt > b.receipt ? 1 : 0));
  const history = new Map<string, Revision[]>();
  for (const c of selected) {
    const result = outcomes.get(c.receipt)!;
    result.charge = c.id;
    result.status = "UNCLOSED";
    history.set(key(c.shop, c.order), []);
  }
  for (const row of sources.returns) history.get(key(row.shop, row.order))?.push(row);
  const batches = sources.batches.filter(b => b.live && b.close <= input.asOf)
    .sort((a,b) => a.close - b.close);
  for (const b of batches) {
    let room = b.cap;
    for (const c of selected) {
      const result = outcomes.get(c.receipt)!;
      if (result.status === "PAID" || b.shop !== c.shop || b.lane !== c.lane || c.paid > b.close) continue;
      const latest = new Map<string, Revision>();
      for (const row of history.get(key(c.shop, c.order))!) {
        if (row.posted <= b.close && row.rev > (latest.get(row.claim)?.rev ?? 0)) {
          latest.set(row.claim, row);
        }
      }
      const winners = [...latest.values()];
      result.batch = b.id;
      result.returns = winners.map(row => row.id).sort();
      const net = result.net = netCents(c, winners);
      if (net === null) result.status = "HELD";
      else if (net === 0) result.status = "ZERO";
      else if (net > room) result.status = "FULL";
      else {
        room -= net;
        result.status = "PAID";
      }
    }
  }
  return {decisions: [...outcomes.values()]};
}
