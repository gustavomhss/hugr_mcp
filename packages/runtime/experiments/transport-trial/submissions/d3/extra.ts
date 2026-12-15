import {
  check, fields, flag, identifier, integer, oneOf, tuple,
  type Feed, type Order, type Route, type Slot,
} from "./contract.js";

function decimal(value: unknown): number {
  check(typeof value === "string" && /^(?:0|[1-9][0-9]*)$/.test(value), "Invalid decimal");
  return integer(Number(value));
}

function convert(value: unknown, divisor: number): number {
  const amount = integer(value);
  check(amount % divisor === 0, "Inexact time conversion");
  return amount / divisor;
}

function decodeOrder(raw: unknown): Order {
  const row = fields(raw, ["log", "work", "bounds", "class", "released"]);
  const [event, tick, ref] = tuple(row.log, 3);
  const [part, job, site] = tuple(row.work, 3);
  const bounds = fields(row.bounds, ["from", "through"]);
  return {
    event: identifier(event), tick: integer(tick), ref: identifier(ref),
    part: identifier(part), job: identifier(job), site: identifier(site),
    ready: convert(bounds.from, 60), due: convert(bounds.through, 60),
    tier: oneOf(row.class, ["R+", "R"]) === "R+" ? "rush" : "normal",
    state: flag(row.released) ? "live" : "void",
  };
}

function decodeRoute(raw: unknown): Route {
  const row = fields(raw, ["row", "trace", "match", "ms", "rank"]);
  const [ref, tick] = tuple(row.trace, 2);
  const match = fields(row.match, ["tool", "item", "works"]);
  const rank = integer(row.rank, 0, 2);
  return {
    event: identifier(row.row), ref: identifier(ref), tick: decimal(tick),
    model: identifier(match.tool), part: identifier(match.item), site: identifier(match.works),
    seconds: convert(row.ms, 1000),
    mode: rank === 1 ? "main" : rank === 2 ? "alt" : "off",
  };
}

function decodeSlot(raw: unknown): Slot {
  const row = fields(raw, ["key", "event", "rev", "period", "config"]);
  const [site, slot, press] = tuple(row.key, 3);
  const [ref, event] = tuple(row.event, 2);
  const [close, open] = tuple(row.period, 2);
  const config = fields(row.config, ["family", "percent", "availability"]);
  return {
    site: identifier(site), slot: identifier(slot), press: identifier(press),
    ref: identifier(ref), event: identifier(event), tick: integer(row.rev),
    close: integer(close), open: integer(open),
    model: identifier(config.family), speed: decimal(config.percent),
    state: oneOf(config.availability, ["Y", "N"]) === "Y" ? "free" : "hold",
  };
}

const maple = { scope: "site_job", history: "including_void", due: "inclusive_finish" };
const tide = { scope: "site_part_model", history: "including_off", duration: "nominal_seconds" };
const stone = { scope: "site_press_slot", history: "including_hold", speed: "percent_of_nominal" };

export const feeds: Feed[] = [
  { profile: "maple3", role: "orders", tool: "open_nodes", claims: maple, decode: decodeOrder },
  { profile: "maple7", role: "orders", tool: "open_nodes", claims: { ...maple, history: "live_only" }, decode: decodeOrder },
  { profile: "tide8", role: "routes", tool: "read_query", claims: tide, decode: decodeRoute },
  { profile: "tide1", role: "routes", tool: "read_query", claims: { ...tide, duration: "elapsed_seconds" }, decode: decodeRoute },
  { profile: "stone4", role: "slots", tool: "read_text_file", claims: stone, decode: decodeSlot },
  { profile: "stone9", role: "slots", tool: "read_text_file", claims: { ...stone, scope: "global_press_slot" }, decode: decodeSlot },
];
