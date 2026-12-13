import { z } from "zod";

export const description = "Count observed alerts per incident group. With independent problem reviews and revision history, compare groups mixing different problems before and after a revision without inferring causation.";
const id = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4102444799);
const window = { start: time.describe("Inclusive Unix seconds"), end: time.describe("Exclusive Unix seconds") };
export const input = z.strictObject({ service: id.describe("Service alias"), ...window })
  .refine(q => q.start < q.end, "Empty window");
const history = z.strictObject({
  account: id, service: id, ...window,
  versionsComplete: z.boolean(), alertsComplete: z.boolean(), reviewsComplete: z.boolean(),
  versions: z.array(z.strictObject({ version: id, ...window })).max(12),
  alerts: z.array(z.strictObject({ alert: id, at: time, group: id.nullable() })).max(48),
  reviews: z.array(z.strictObject({ alert: id, problem: id })).max(64)
    .describe("Independent reviewed problem labels by alert alias"),
}).refine(d => d.start < d.end && d.versions.every(v => v.start < v.end), "Invalid interval");

const observed = z.strictObject({
  mode: z.literal("observed_groups"), service: id, since: time, ...window,
  alerts: z.array(z.strictObject({ alert: id, at: time, group: id })).max(48),
}).refine(d => d.since <= d.start && d.start < d.end && d.alerts.every(a => d.start <= a.at && a.at < d.end)
  && new Set(d.alerts.map(a => a.alert)).size === d.alerts.length);
export const source = z.union([history, observed]);
const ids = z.array(id).max(48);
const count = z.number().int().min(0).max(48);
const classification = z.strictObject({
  groupCount: count,
  mixed: ids, homogeneous: ids, unresolved: ids,
});
const period = classification.extend({
  version: id, ...window, alertCount: count,
  unreviewedAlerts: ids, conflictingReviews: ids, ungroupedAlerts: ids,
});
export const answer = z.strictObject({
  status: z.enum(["scope_mismatch", "window_uncovered", "configuration_unresolved", "alert_conflict", "empty", "partial", "compared"]),
  before: period.nullable(), after: period.nullable(),
  crossPeriod: classification.optional(),
  observed: z.strictObject({
    incidentsSince: time, alertCount: count, groupCount: count, mixing: z.literal("unknown"),
    groups: z.array(z.strictObject({ group: id, alertCount: count, firstAt: time, lastAt: time })).max(48),
  }).optional(),
});
type Data = z.infer<typeof history>;
type Alert = Data["alerts"][number];
type Groups = Map<string, Set<string | null>>;

function classify(groups: Groups, complete: boolean): z.infer<typeof classification> {
  const result: z.infer<typeof classification> = { groupCount: groups.size, mixed: [], homogeneous: [], unresolved: [] };
  for (const group of [...groups.keys()].sort()) {
    const labels = groups.get(group)!;
    const missing = labels.has(null);
    if (labels.size - Number(missing) > 1) result.mixed.push(group);
    else if (missing || !complete) result.unresolved.push(group);
    else result.homogeneous.push(group);
  }
  return result;
}

function summarize(d: Data, alerts: Alert[], version: string, start: number, end: number) {
  const rows = alerts.filter(r => start <= r.at && r.at < end);
  const unreviewedAlerts: string[] = [], conflictingReviews: string[] = [], ungroupedAlerts: string[] = [];
  const groups: Groups = new Map();
  for (const row of rows) {
    const labels = new Set(d.reviews.filter(r => r.alert === row.alert).map(r => r.problem));
    if (!labels.size) unreviewedAlerts.push(row.alert);
    if (labels.size > 1) conflictingReviews.push(row.alert);
    if (row.group === null) { ungroupedAlerts.push(row.alert); continue; }
    const problems = groups.get(row.group) ?? new Set<string | null>();
    problems.add(labels.size === 1 ? [...labels][0]! : null);
    groups.set(row.group, problems);
  }
  const evidence = { version, start, end, alertCount: rows.length, unreviewedAlerts, conflictingReviews, ungroupedAlerts };
  const complete = d.alertsComplete && d.reviewsComplete && !ungroupedAlerts.length;
  return { groups, evidence, complete };
}

export function analyze(q: z.infer<typeof input>, d: z.infer<typeof source>): z.infer<typeof answer> {
  const none = { before: null, after: null };
  if (q.service !== d.service) return { ...none, status: "scope_mismatch" };
  if (q.start < d.start || q.end > d.end) return { ...none, status: "window_uncovered" };
  if ("mode" in d) {
    const rows = d.alerts.filter(a => q.start <= a.at && a.at < q.end);
    const groups = [...new Set(rows.map(a => a.group))].sort().map(group => {
      const times = rows.filter(a => a.group === group).map(a => a.at);
      return { group, alertCount: times.length, firstAt: Math.min(...times), lastAt: Math.max(...times) };
    });
    groups.sort((a,b) => b.alertCount - a.alertCount);
    return { ...none, status: "partial", observed: {
      incidentsSince: d.since, alertCount: rows.length, groupCount: groups.length, groups, mixing: "unknown",
    } };
  }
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
  const left = summarize(d, alerts, a.version, q.start, b.start);
  const right = summarize(d, alerts, b.version, b.start, q.end);
  // Keep alert evidence in its original window, but classify each parent exactly once.
  const shared: Groups = new Map();
  for (const [group, labels] of left.groups) {
    const later = right.groups.get(group);
    if (!later) continue;
    shared.set(group, new Set([...labels, ...later]));
    left.groups.delete(group);
    right.groups.delete(group);
  }
  const before = { ...left.evidence, ...classify(left.groups, left.complete) };
  const after = { ...right.evidence, ...classify(right.groups, right.complete) };
  const crossPeriod = classify(shared, left.complete && right.complete);
  const partial = !d.alertsComplete || !d.reviewsComplete || [before, after].some(p =>
    p.unreviewedAlerts.length || p.conflictingReviews.length || p.ungroupedAlerts.length);
  return { before, after, crossPeriod, status: partial ? "partial" : !before.alertCount || !after.alertCount ? "empty" : "compared" };
}
