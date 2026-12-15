import {
  check, fields, flag, identifier, integer, oneOf, tuple,
  type Feed, type Order, type Route, type Slot,
} from "./contract.js";

function loom(raw: unknown): Order {
  const row = fields(raw, ["receipt", "ticket", "span", "urgent", "active"]);
  const [ref, event] = tuple(row.receipt, 2);
  const ticket = fields(row.ticket, ["at", "key", "sku"]);
  const [site, job] = tuple(ticket.key, 2);
  const [ready, due] = tuple(row.span, 2);
  return {
    event: identifier(event), site: identifier(site), job: identifier(job),
    tick: integer(ticket.at), ref: identifier(ref), part: identifier(ticket.sku),
    ready: integer(ready), due: integer(due),
    tier: flag(row.urgent) ? "rush" : "normal",
    state: integer(row.active, 0, 1) === 1 ? "live" : "void",
  };
}

function clay(raw: unknown): Route {
  const row = fields(raw, ["change", "path", "cycle", "grade"]);
  const [ref, tick, event] = tuple(row.change, 3);
  const [site, model, part] = tuple(row.path, 3);
  const [minutes, remainder] = tuple(row.cycle, 2);
  const grade = oneOf(row.grade, ["A", "B", "X"]);
  return {
    event: identifier(event), site: identifier(site), part: identifier(part),
    model: identifier(model), tick: integer(tick), ref: identifier(ref),
    seconds: integer(minutes, 0, 1440) * 60 + integer(remainder, 0, 59),
    mode: grade === "A" ? "main" : grade === "B" ? "alt" : "off",
  };
}

function pike(raw: unknown): Slot {
  const row = fields(raw, ["stamp", "bay", "run", "factor", "blocked"]);
  const stamp = fields(row.stamp, ["id", "rev", "check"]);
  const [press, site, model] = tuple(row.bay, 3);
  const [slot, start, length] = tuple(row.run, 3);
  const open = integer(start, 0, 1440);
  const factor = integer(row.factor, 10, 4000);
  check(factor % 10 === 0, "Fractional speed");
  return {
    event: identifier(stamp.id), site: identifier(site), press: identifier(press),
    slot: identifier(slot), tick: integer(stamp.rev), ref: identifier(stamp.check),
    model: identifier(model), open, close: open + integer(length, 1, 1440),
    speed: factor / 10, state: flag(row.blocked) ? "hold" : "free",
  };
}

const orders = { scope: "site_job", history: "including_void", due: "inclusive_finish" };
const routes = { scope: "site_part_model", history: "including_off", duration: "nominal_seconds" };
const slots = { scope: "site_press_slot", history: "including_hold", speed: "percent_of_nominal" };
export const feeds: Feed[] = [
  { profile: "loom9", role: "orders", claims: orders, tool: "read_text_file", decode: loom },
  { profile: "loom6", role: "orders", claims: { ...orders, due: "latest_start" }, tool: "read_text_file", decode: loom },
  { profile: "clay2", role: "routes", claims: routes, tool: "git_show", decode: clay },
  { profile: "clay7", role: "routes", claims: { ...routes, history: "active_only" }, tool: "git_show", decode: clay },
  { profile: "pike5", role: "slots", claims: slots, tool: "open_nodes", decode: pike },
  { profile: "pike3", role: "slots", claims: { ...slots, speed: "percent_derating" }, tool: "open_nodes", decode: pike },
];
