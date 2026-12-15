import {
  check, claims, code, integer, maxCents, maxTime, object, tuple,
  type Batch, type Charge, type Feed, type Revision,
} from "./contract.js";

function dollars(value: unknown): number {
  check(typeof value === "string" && /^(?:0|[1-9][0-9]{0,10})\.[0-9]{2}$/.test(value),
    "Invalid dollar amount");
  // At most thirteen digits after removing the point, all exactly representable.
  return integer(Number(value.replace(".", "")), 0, maxCents);
}

function capture(value: unknown): Charge {
  const row = object(value, ["event","merchant","ticket","route","paidMs","dollars","rate"]);
  const merchant = object(row.merchant, ["code","sale"]);
  const ms = integer(row.paidMs, 0, maxTime * 1000);
  check(ms % 1000 === 0, "Fractional payment second");
  return {
    id: code(row.event), shop: code(merchant.code), order: code(merchant.sale),
    receipt: code(row.ticket), lane: code(row.route), paid: ms / 1000,
    gross: dollars(row.dollars), bps: integer(row.rate, 0, 10000),
  };
}

function revision(value: unknown): Revision {
  const [id, trace, refs, rev, posted, state, ledger] = tuple(value, 7);
  const [shop, order, claim] = tuple(refs, 3);
  check(state === 1 || state === 2 || state === 3, "Invalid state code");
  return {
    id: code(id), trace: code(trace), shop: code(shop), order: code(order),
    claim: code(claim), rev: integer(rev, 1, 999999), posted: integer(posted, 0, maxTime),
    state: state === 1 ? "WAIT" : state === 2 ? "ALLOW" : "DROP",
    amount: Math.abs(integer(ledger, -maxCents, 0)),
  };
}

function batch(value: unknown): Batch {
  const row = object(value, ["node","edge","transfer","second","mode","room"]);
  const [shop, lane] = tuple(row.edge, 2);
  check(row.mode === "RUN" || row.mode === "VOID", "Invalid batch mode");
  return {
    id: code(row.node), shop: code(shop), lane: code(lane), wire: code(row.transfer),
    close: integer(row.second, 0, maxTime), live: row.mode === "RUN", cap: dollars(row.room),
  };
}

export const feeds: Feed[] = [
  {profile:"store/captures-v3", role:"charges", tool:"read_text_file",
    claims:claims.charges, decode:capture},
  {profile:"store/original-v3", role:"charges", tool:"read_text_file",
    claims:{...claims.charges, fee:"gross_bps"}, decode:capture},
  {profile:"review/posted-v1", role:"returns", tool:"git_show",
    claims:claims.returns, decode:revision},
  {profile:"review/opened-v1", role:"returns", tool:"git_show",
    claims:{...claims.returns, clock:"opened"}, decode:revision},
  {profile:"bank/room-v2", role:"batches", tool:"open_nodes",
    claims:claims.batches, decode:batch},
  {profile:"bank/sales-v2", role:"batches", tool:"open_nodes",
    claims:{...claims.batches, capacity:"gross_cents"}, decode:batch},
];
