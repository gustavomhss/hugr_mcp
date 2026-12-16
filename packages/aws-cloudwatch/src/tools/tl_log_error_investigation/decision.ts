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
const volume = z.int().min(0).max(1_000_000_000).nullable();
const traffic = z.strictObject({
  ...interval, changeAt: time,
  rows: z.array(z.strictObject({ operation: alias, before: volume, after: volume, complete: z.boolean() })).max(40),
}).refine(t => t.changeAt > t.start && t.changeAt - t.start === t.end - t.changeAt &&
  new Set(t.rows.map(r => r.operation.toLowerCase())).size === t.rows.length);
export const source = z.strictObject({
  scopeAlias: alias, service: alias, ...interval,
  coverage: z.enum(["complete", "partial", "unavailable"]).describe("Coverage outside explicitly listed gaps"),
  gaps: z.array(z.strictObject(interval).refine(g => g.start < g.end)).max(8),
  events: z.array(event).max(40),
  traffic: traffic.optional(),
}).refine(d => d.start < d.end && (!d.traffic || (d.traffic.start === d.start && d.traffic.end === d.end)) && d.gaps.every(g => g.start >= d.start && g.end <= d.end));
const count = z.int().min(0).max(40);
const group = z.strictObject({
  code, operation: alias, before: count, after: count, examples: z.array(alias).max(2),
  distinctAfterAliases: count.nullable().describe("Distinct order aliases in a complete second window, null if coverage or an alias is missing"),
  repeatTiming: z.strictObject({
    firstAt: time, secondAt: time, lastAt: time, longestGapSeconds: time,
  }).optional().describe("After-window event spacing for repeated signatures with complete after coverage"),
  recurrence: z.enum(["new", "became_repeated", "already_repeated", "not_repeated", "unknown"]),
});
const rate = z.strictObject({
  operation: alias, before: count, after: count,
  beforeVolume: volume, afterVolume: volume,
  beforePercent: z.number().nullable(), afterPercent: z.number().nullable(), deltaPoints: z.number().nullable(),
  status: z.enum(["complete", "incomplete_errors", "incomplete_traffic", "volume_conflict"]),
});
export const answer = z.strictObject({
  status: z.enum(["service_mismatch", "outside_export", "complete", "partial", "conflict"]),
  normalization: z.literal("operation_code_v1"),
  secondsPerWindow: time, beforeComplete: z.boolean(), afterComplete: z.boolean(),
  conflicts: z.array(alias).max(40), unresolved: z.array(alias).max(40),
  groups: z.array(group).max(40),
  rates: z.array(rate).max(40).optional(),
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
  const afterTimes = new Map<string, number[]>();
  const afterAliases = new Map<string, Set<string | null>>();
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
      code: row.code, operation, before: 0, after: 0, distinctAfterAliases: null, examples: [], recurrence: "unknown",
    };
    if (row.at < changeAt) current.before++;
    else {
      current.after++;
      const times = afterTimes.get(key) ?? [];
      times.push(row.at);
      afterTimes.set(key, times);
      const aliases = afterAliases.get(key) ?? new Set<string | null>();
      aliases.add(row.orderAlias);
      afterAliases.set(key, aliases);
      if (current.examples.length < 2) current.examples.push(id);
    }
    groups.set(key, current);
  }
  result.status = result.conflicts.length ? "conflict" :
    result.beforeComplete && result.afterComplete ? "complete" : "partial";
  for (const key of [...groups.keys()].sort()) {
    const row = groups.get(key)!;
    const aliases = afterAliases.get(key);
    if (result.afterComplete && !aliases?.has(null)) row.distinctAfterAliases = aliases?.size ?? 0;
    if (result.afterComplete && row.after >= 2) {
      const times = afterTimes.get(key)!.sort((a, b) => a - b);
      row.repeatTiming = {
        firstAt: times[0]!, secondAt: times[1]!, lastAt: times[times.length - 1]!,
        longestGapSeconds: Math.max(...times.slice(1).map((at, i) => at - times[i]!)),
      };
    }
    if (result.status === "complete") {
      row.recurrence = row.after < 2 ? "not_repeated" : row.before === 0 ? "new"
        : row.before === 1 ? "became_repeated" : "already_repeated";
    }
    result.groups.push(row);
  }
  if (host.traffic) {
    const volumes = host.traffic.changeAt === changeAt ? host.traffic.rows : [];
    result.rates = [...new Set(result.groups.map(g => g.operation))].sort().map(operation => {
      const rows = result.groups.filter(g => g.operation === operation);
      const before = rows.reduce((n, g) => n + g.before, 0);
      const after = rows.reduce((n, g) => n + g.after, 0);
      const record = volumes.find(r => r.operation.toLowerCase() === operation);
      const beforeVolume = record?.before ?? null, afterVolume = record?.after ?? null;
      const base = { operation, before, after, beforeVolume, afterVolume,
        beforePercent: null, afterPercent: null, deltaPoints: null };
      if (result.status !== "complete") return { ...base, status: "incomplete_errors" };
      if (!record?.complete || !beforeVolume || !afterVolume) return { ...base, status: "incomplete_traffic" };
      if (before > beforeVolume || after > afterVolume) return { ...base, status: "volume_conflict" };
      const beforePercent = 100 * before / beforeVolume, afterPercent = 100 * after / afterVolume;
      return { ...base, status: "complete", beforePercent, afterPercent, deltaPoints: afterPercent - beforePercent };
    });
  }
  return result;
}
