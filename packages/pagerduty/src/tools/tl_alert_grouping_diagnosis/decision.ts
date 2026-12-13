import { z } from "zod";

export const description = "Which alert groups mix independently reviewed problems before and after one grouping revision? Compares two adjacent service configurations, without inferring causation.";
const id = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4102444799);
const window = { start: time.describe("Inclusive Unix seconds"), end: time.describe("Exclusive Unix seconds") };
export const input = z.strictObject({ service: id.describe("Service alias"), ...window })
  .refine(q => q.start < q.end, "Empty window");
export const source = z.strictObject({
  account: id, service: id, ...window,
  versionsComplete: z.boolean(), alertsComplete: z.boolean(), reviewsComplete: z.boolean(),
  versions: z.array(z.strictObject({ version: id, ...window })).max(12),
  alerts: z.array(z.strictObject({ alert: id, at: time, group: id.nullable() })).max(48),
  reviews: z.array(z.strictObject({ alert: id, problem: id })).max(64)
    .describe("Independent reviewed problem labels by alert alias"),
}).refine(d => d.start < d.end && d.versions.every(v => v.start < v.end), "Invalid interval");

const ids = z.array(id).max(48);
const count = z.number().int().min(0).max(48);
const period = z.strictObject({
  version: id, ...window, alertCount: count, groupCount: count,
  mixed: ids, homogeneous: ids, unresolved: ids,
  unreviewedAlerts: ids, conflictingReviews: ids, ungroupedAlerts: ids,
});
export const answer = z.strictObject({
  status: z.enum(["scope_mismatch", "window_uncovered", "configuration_unresolved", "alert_conflict", "empty", "partial", "compared"]),
  before: period.nullable(), after: period.nullable(),
});
type Data = z.infer<typeof source>;
type Alert = Data["alerts"][number];
function summarize(d: Data, alerts: Alert[], version: string, start: number, end: number): z.infer<typeof period> {
  const rows = alerts.filter(r => start <= r.at && r.at < end);
  const result: z.infer<typeof period> = {
    version, start, end, alertCount: rows.length, groupCount: 0, mixed: [], homogeneous: [], unresolved: [],
    unreviewedAlerts: [], conflictingReviews: [], ungroupedAlerts: [],
  };
  const groups = new Map<string, Set<string | null>>();
  for (const row of rows) {
    const labels = new Set(d.reviews.filter(r => r.alert === row.alert).map(r => r.problem));
    if (!labels.size) result.unreviewedAlerts.push(row.alert);
    if (labels.size > 1) result.conflictingReviews.push(row.alert);
    if (row.group === null) { result.ungroupedAlerts.push(row.alert); continue; }
    const problems = groups.get(row.group) ?? new Set<string | null>();
    problems.add(labels.size === 1 ? [...labels][0]! : null);
    groups.set(row.group, problems);
  }
  result.groupCount = groups.size;
  for (const group of [...groups.keys()].sort()) {
    const labels = groups.get(group)!;
    const incomplete = labels.delete(null);
    if (labels.size > 1) result.mixed.push(group);
    else if (incomplete || !d.alertsComplete || !d.reviewsComplete || result.ungroupedAlerts.length) result.unresolved.push(group);
    else result.homogeneous.push(group);
  }
  return result;
}

export function analyze(q: z.infer<typeof input>, d: Data): z.infer<typeof answer> {
  const none = { before: null, after: null };
  if (q.service !== d.service) return { ...none, status: "scope_mismatch" };
  if (q.start < d.start || q.end > d.end) return { ...none, status: "window_uncovered" };
  const versions = new Map(d.versions.filter(v => v.start < q.end && v.end > q.start)
    .map(v => [[v.version, v.start, v.end].join("/"), v] as const));
  const [a,b] = [...versions.values()].sort((x,y) => x.start - y.start);
  if (!d.versionsComplete || versions.size !== 2 || !a || !b || a.start > q.start || a.end !== b.start || b.end < q.end || a.version === b.version)
    return { ...none, status: "configuration_unresolved" };
  const unique = new Map<string, Alert>();
  for (const row of d.alerts) {
    const previous = unique.get(row.alert);
    if (previous && (previous.group !== row.group || previous.at !== row.at)) return { ...none, status: "alert_conflict" };
    unique.set(row.alert, row);
  }
  const alerts = [...unique.keys()].sort().map(k => unique.get(k)!);
  const before = summarize(d, alerts, a.version, q.start, b.start);
  const after = summarize(d, alerts, b.version, b.start, q.end);
  const partial = !d.alertsComplete || !d.reviewsComplete || [before, after].some(p =>
    p.unreviewedAlerts.length || p.conflictingReviews.length || p.ungroupedAlerts.length);
  return { before, after, status: partial ? "partial" : !before.alertCount || !after.alertCount ? "empty" : "compared" };
}
