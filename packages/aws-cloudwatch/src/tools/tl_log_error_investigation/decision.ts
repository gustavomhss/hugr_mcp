import { z } from "zod";

export const description = "Which error signatures started recurring after a change? Compares equal windows inside a local service export using operation and error code, without attributing cause.";
const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(253402300799);
const interval = { start: time, end: time };
const code = z.string().min(1).max(16).regex(/^[A-Za-z0-9_-]+$/);
export const input = z.strictObject({
  service: alias.describe("Service alias in the host export"),
  changeAt: time.describe("Unix seconds, inclusive start of the second window"),
});
const event = z.strictObject({
  id: alias, at: time.nullable(), code: code.nullable(), operation: alias.nullable(),
  orderAlias: alias.nullable().describe("Variable pseudonymous order reference excluded from signatures"),
});
export const source = z.strictObject({
  scopeAlias: alias, service: alias, ...interval,
  coverage: z.enum(["complete", "partial", "unavailable"]).describe("Coverage outside explicitly listed gaps"),
  gaps: z.array(z.strictObject(interval).refine(g => g.start < g.end)).max(8),
  events: z.array(event).max(40),
}).refine(d => d.start < d.end && d.gaps.every(g => g.start >= d.start && g.end <= d.end));
const count = z.int().min(0).max(40);
const group = z.strictObject({
  code, operation: alias, before: count, after: count, examples: z.array(alias).max(2),
  recurrence: z.enum(["new", "became_repeated", "already_repeated", "not_repeated", "unknown"]),
});
export const answer = z.strictObject({
  status: z.enum(["service_mismatch", "outside_export", "complete", "partial", "conflict"]),
  normalization: z.literal("operation_code_v1"),
  secondsPerWindow: time, beforeComplete: z.boolean(), afterComplete: z.boolean(),
  conflicts: z.array(alias).max(40), unresolved: z.array(alias).max(40),
  groups: z.array(group).max(40),
});
type Result = z.infer<typeof answer>;
type Event = z.infer<typeof event>;

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Result {
  const { service, changeAt } = input.parse(query);
  const host = source.parse(data);
  const result: Result = {
    status: "service_mismatch", normalization: "operation_code_v1", secondsPerWindow: 0,
    beforeComplete: false, afterComplete: false, conflicts: [], unresolved: [], groups: [],
  };
  if (service !== host.service) return result;
  const width = Math.min(changeAt - host.start, host.end - changeAt);
  if (width <= 0) return { ...result, status: "outside_export" };
  result.secondsPerWindow = width;
  const start = changeAt - width, end = changeAt + width;
  const covered = (a: number, b: number) => host.coverage === "complete" &&
    !host.gaps.some(g => g.start < b && g.end > a);
  result.beforeComplete = covered(start, changeAt);
  result.afterComplete = covered(changeAt, end);
  const groups = new Map<string, z.infer<typeof group>>();
  for (const id of [...new Set(host.events.map(e => e.id))].sort()) {
    const rows = host.events.filter(e => e.id === id);
    const relevant = rows.filter(e => e.at === null || (e.at >= start && e.at < end));
    if (!relevant.length) continue;
    const row: Event = relevant[0]!;
    const conflict = rows.some(e => e.at !== row.at || e.operation !== row.operation ||
      e.orderAlias !== row.orderAlias || e.code !== row.code);
    if (conflict || row.at === null || row.operation === null || row.code === null) {
      (conflict ? result.conflicts : result.unresolved).push(id);
      if (relevant.some(e => e.at === null || e.at < changeAt)) result.beforeComplete = false;
      if (relevant.some(e => e.at === null || e.at >= changeAt)) result.afterComplete = false;
      continue;
    }
    // Version 1 folds operation case, preserves exact codes and strips variable order references.
    const operation = row.operation.toLowerCase();
    const key = operation + "/" + row.code;
    const current: z.infer<typeof group> = groups.get(key) ?? {
      code: row.code, operation, before: 0, after: 0, examples: [], recurrence: "unknown",
    };
    if (row.at < changeAt) current.before++;
    else {
      current.after++;
      if (current.examples.length < 2) current.examples.push(id);
    }
    groups.set(key, current);
  }
  result.status = result.conflicts.length ? "conflict" :
    result.beforeComplete && result.afterComplete ? "complete" : "partial";
  for (const key of [...groups.keys()].sort()) {
    const row = groups.get(key)!;
    if (result.status === "complete") {
      row.recurrence = row.after < 2 ? "not_repeated" : row.before === 0 ? "new"
        : row.before === 1 ? "became_repeated" : "already_repeated";
    }
    result.groups.push(row);
  }
  return result;
}
