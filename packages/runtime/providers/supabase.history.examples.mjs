import { examples } from "./supabase.examples.mjs";

const pool = "supabase/connection_pool_diagnostics";
const fleet = "supabase/fleet_cost_audit";
const { readings, ...selection } = examples[pool].options;
const { before, after, budgets, ...account } = examples[fleet].options;

function measured(row) {
  return { ...examples[pool], now: row.minute + 65,
    options: { ...selection, rolling: true, capacityUnchangedSince: row.minute, readings: [row] } };
}

function billed(period) {
  return { ...examples[fleet], now: period.end + 5,
    options: { ...account, rolling: true, after: period,
      budgets: { ...budgets, start: period.start, end: period.end } } };
}

export const histories = {
  [pool]: { first: measured(readings[0]), second: measured(readings[1]) },
  [fleet]: { first: billed(before), second: billed(after) },
};
