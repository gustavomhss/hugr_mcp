import { z } from "zod";

export const description = "Which instance checks still show failures at the end of a group window? Reports adjacent sampled runs and observed recoveries only, no continuous uptime or cause inference.";
const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(253402300799);
const check = z.enum(["system", "guest", "storage"]);
const status = z.enum(["ok", "failed"]).nullable();
export const input = z.strictObject({
  group: alias.describe("Selected group alias in the host export"),
  start: time.describe("Inclusive Unix second on the sample grid"),
  end: time.describe("Exclusive Unix second, up to 12 aligned periods after start"),
});
const reading = z.strictObject({
  instance: alias, at: time, state: z.enum(["running", "stopped", "unknown"]),
  system: status, guest: status, storage: status,
});
export const source = z.strictObject({
  scopeAlias: alias, group: alias, coverage: z.enum(["complete", "partial", "unavailable"]),
  periodSeconds: z.int().min(1).max(86400),
  gridStart: time, gridEnd: time,
  selectedAt: time.optional(),
  intervals: z.array(z.strictObject({ instance: alias, start: time, end: time })).max(30).optional(),
  instances: z.array(alias).max(6).describe("Selected instances, restricted to membership intervals when supplied"),
  checks: z.array(check).min(1).max(3),
  readings: z.array(reading).max(80),
}).refine(d => d.gridEnd > d.gridStart && (d.gridEnd - d.gridStart) % d.periodSeconds === 0 &&
  (!d.intervals || (d.selectedAt !== undefined && d.selectedAt >= d.gridEnd &&
    d.instances.every(id => d.intervals?.some(w => w.instance === id)) &&
    d.intervals.every((w, i, all) => d.instances.includes(w.instance) && w.start < w.end &&
      w.start >= d.gridStart && w.end <= d.gridEnd && (w.start - d.gridStart) % d.periodSeconds === 0 &&
      (w.end - d.gridStart) % d.periodSeconds === 0 &&
      !all.some((other, j) => i !== j && other.instance === w.instance && other.start < w.end && w.start < other.end)))) &&
  d.readings.every(r => (!d.intervals || d.intervals.some(w => w.instance === r.instance && w.start <= r.at && r.at < w.end)) && d.instances.includes(r.instance) && r.at >= d.gridStart && r.at < d.gridEnd &&
    (r.at - d.gridStart) % d.periodSeconds === 0));

const sample = z.enum(["ok", "failed", "stopped", "outside_group", "missing", "unknown", "conflict"]);
const line = z.strictObject({
  instance: alias, check,
  latest: sample, lastFailure: time.nullable(),
  runs: z.array(z.strictObject({ first: time, last: time, samples: z.int().min(1).max(12) })).max(6),
  recoveries: z.array(time).max(6),
  timeline: z.array(sample).min(1).max(12),
});
export const answer = z.strictObject({
  status: z.enum(["group_mismatch", "invalid_window", "empty", "complete", "partial", "conflict"]),
  periodSeconds: z.int().min(1).max(86400),
  selectedAt: time.optional(),
  lines: z.array(line).max(18),
  fleetPeak: z.strictObject({
    firstAt: time.nullable(), instances: z.array(alias).max(6),
    possiblePeak: z.int().min(0).max(6).nullable(),
  }).optional().describe("First largest concurrent set of observed failing instances and upper bound across all sampled slots"),
});
type Result = z.infer<typeof answer>;
type Line = z.infer<typeof line>;
type Reading = z.infer<typeof reading>;

function resolve(rows: Reading[], kind: Line["check"]): Line["latest"] {
  const first = rows[0];
  if (!first) return "missing";
  if (rows.some(r => r.state !== first.state)) return "conflict";
  if (first.state !== "running") return first.state;
  const observed = new Set(rows.map(r => r[kind]).filter(v => v !== null));
  if (observed.size > 1) return "conflict";
  return observed.values().next().value ?? "unknown";
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Result {
  const { group, start, end } = input.parse(query);
  const host = source.parse(data);
  const { periodSeconds, gridStart, gridEnd } = host;
  const result: Result = { status: "group_mismatch", periodSeconds, lines: [] };
  if (group !== host.group) return result;
  if (host.selectedAt !== undefined) result.selectedAt = host.selectedAt;
  const slots = (end - start) / periodSeconds;
  if (start < gridStart || end > gridEnd || (start - gridStart) % periodSeconds !== 0 ||
      !Number.isInteger(slots) || slots < 1 || slots > 12) return { ...result, status: "invalid_window" };
  result.status = host.coverage !== "complete" ? "partial" : host.instances.length ? "complete" : "empty";
  for (const instance of [...new Set(host.instances)].sort()) {
    const rows = host.readings.filter(r => r.instance === instance);
    for (const kind of [...new Set(host.checks)].sort()) {
      const row: Line = { instance, check: kind, latest: "unknown", lastFailure: null,
        runs: [], recoveries: [], timeline: [] };
      for (let at = start; at < end; at += periodSeconds) {
        const member = !host.intervals || host.intervals.some(w =>
          w.instance === instance && w.start <= at && at < w.end);
        const value = member ? resolve(rows.filter(r => r.at === at), kind) : "outside_group";
        if (value === "conflict") result.status = "conflict";
        if ((value === "missing" || value === "unknown") && result.status === "complete") result.status = "partial";
        if (value === "failed") {
          row.lastFailure = at;
          if (row.latest === "failed") {
            const run = row.runs[row.runs.length - 1]!;
            run.last = at;
            run.samples++;
          } else row.runs.push({ first: at, last: at, samples: 1 });
        } else if (value === "ok" && row.latest === "failed") row.recoveries.push(at);
        row.timeline.push(value);
        row.latest = value;
      }
      result.lines.push(row);
    }
  }
  // A failed check suffices for the whole instance. Unknown checks can add
  // at most one instance per slot, never one instance per check.
  const peak: NonNullable<Result["fleetPeak"]> = { firstAt: null, instances: [], possiblePeak: null };
  let upper = 0;
  for (let slot = 0; slot < slots; slot++) {
    const failed = new Set<string>(), possible = new Set<string>();
    for (const row of result.lines) {
      const value = row.timeline[slot]!;
      if (value === "failed") failed.add(row.instance);
      if (["failed", "conflict", "unknown", "missing"].includes(value)) possible.add(row.instance);
    }
    if (failed.size > peak.instances.length) {
      peak.firstAt = start + slot * periodSeconds;
      peak.instances = [...failed];
    }
    upper = Math.max(upper, possible.size);
  }
  if (host.coverage === "complete") peak.possiblePeak = upper;
  result.fleetPeak = peak;
  // Keep current observed failures first, then longer current sequences, then stable identity order.
  const activeLength = (r: Line) => r.latest === "failed" ? r.runs[r.runs.length - 1]!.samples : 0;
  result.lines.sort((a, b) => activeLength(b) - activeLength(a));
  return result;
}
