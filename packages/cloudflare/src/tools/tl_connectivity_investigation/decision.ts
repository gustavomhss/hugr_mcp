import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial"]);

export const description = "Which sites lost connections between endpoints or in consecutive minutes? Separates sample turnover from device losses and finds simultaneous drops. Coincident events do not establish cause.";
export const input = z.strictObject({
  fleet: alias.describe("Fleet alias"), start: time.describe("First sample in Unix seconds"),
  end: time.describe("Later sample in Unix seconds"),
});
const sample = z.strictObject({
  site: alias, at: time, coverage,
  connected: z.array(alias).max(200), disconnected: z.array(alias).max(200),
});
const event = z.strictObject({ id: alias, site: alias, at: time });
export const source = z.strictObject({
  fleet: alias, sites: z.array(alias).min(1).max(8),
  samples: z.array(sample).max(8 * 1441).describe("One device census per site and time, with stable site-local aliases"),
  events: z.strictObject({ coverage, rows: z.array(event).max(32) }),
}).refine(d => d.samples.reduce((n, r) => n + r.connected.length + r.disconnected.length, 0) <= 24 * 1441,
  "Too many device observations").refine(d => new Set(d.sites).size === d.sites.length &&
  [...d.samples, ...d.events.rows].every(r => d.sites.includes(r.site)), "Invalid site selection");

const state = z.enum(["complete", "partial", "missing", "conflict"]);
const count = z.int().min(0).max(400).nullable();
const total = z.int().nonnegative();
const transitions = { drops: total, recoveries: total, transientDrops: total };
const minutes = z.strictObject({
  ...transitions, missingMinutes: total, partialMinutes: total, conflictMinutes: total,
  netDisconnected: z.int().min(-400).max(400).nullable(),
  devices: z.array(z.strictObject({ device: alias, ...transitions, missingMinutes: total })).max(24).nullable(),
});
const siteResult = z.strictObject({
  site: alias, first: state, last: state, connectedBefore: count, connectedAfter: count,
  compared: count, disconnected: count, reconnected: count, enteredSample: count, leftSample: count,
  connectedChange: z.strictObject({
    observed: z.int().min(-200).max(200), matched: z.int().min(-200).max(200),
    enteredConnected: total.max(200), leftConnected: total.max(200),
  }).nullable().optional(),
  eventIds: z.array(alias).max(32),
  minutes: minutes.optional(),
});
export const answer = z.strictObject({
  decision: z.enum(["multiple_sites_observed", "one_site_observed", "none_observed", "inconclusive"]),
  sites: z.array(siteResult).max(8), eventsCoverage: coverage, conflictingEvents: z.array(alias).max(32),
  transientSites: total.max(8).optional(),
  dropOverlap: z.strictObject({
    multiSiteMinutes: total.max(8 * 1441),
    peak: z.strictObject({ at: time, sites: z.array(alias).min(1).max(8), drops: total.positive().max(1600) }).nullable(),
  }).optional(),
});

function census(rows: z.infer<typeof sample>[]): { state: z.infer<typeof state>, devices?: Map<string, boolean> } {
  if (!rows.length) return { state: "missing" };
  const devices = new Map<string, boolean>();
  for (const r of rows) {
    const current = new Map<string, boolean>();
    for (const id of r.connected) current.set(id, true);
    for (const id of r.disconnected) {
      if (current.get(id)) return { state: "conflict" };
      current.set(id, false);
    }
    if (r !== rows[0] && (current.size !== devices.size ||
      [...current].some(([id, value]) => devices.get(id) !== value))) return { state: "conflict" };
    for (const [id, value] of current) devices.set(id, value);
  }
  if (!devices.size) return { state: "missing" };
  return { state: rows.some(r => r.coverage === "partial") ? "partial" : "complete", devices };
}

function minuteTransitions(rows: z.infer<typeof sample>[], start: number, end: number, details: boolean,
  recordDrop: (at: number) => void) {
  const buckets = new Map<number, typeof rows>();
  for (const row of rows) {
    if (row.at < start || row.at > end || (row.at - start) % 60) continue;
    const group = buckets.get(row.at) ?? [];
    group.push(row);
    buckets.set(row.at, group);
  }
  const expected = (end - start) / 60 + 1;
  const counts = { drops: 0, recoveries: 0, transientDrops: 0 };
  const devices = new Map<string, typeof counts & { missingMinutes: number }>();
  let missingMinutes = expected, partialMinutes = 0, conflictMinutes = 0;
  let previous = new Map<string, boolean>(), pending = new Set<string>(), lastAt = -1;
  // Walk supplied buckets only. A gap, conflict or absent device breaks its recovery chain.
  for (const at of [...buckets.keys()].sort((a, b) => a - b)) {
    const current = census(buckets.get(at)!);
    if (current.state === "conflict") { conflictMinutes++; missingMinutes--; continue; }
    if (!current.devices?.size) continue;
    missingMinutes--;
    if (current.state === "partial") partialMinutes++;
    const next = new Set<string>();
    for (const [id, connected] of current.devices) {
      const record = devices.get(id) ?? { drops: 0, recoveries: 0, transientDrops: 0, missingMinutes: expected };
      devices.set(id, record);
      record.missingMinutes--;
      if (at - lastAt !== 60 || !previous.has(id)) continue;
      if (!connected) {
        if (previous.get(id)) { counts.drops++; record.drops++; recordDrop(at); }
        if (previous.get(id) || pending.has(id)) next.add(id);
      } else if (!previous.get(id)) {
        counts.recoveries++;
        record.recoveries++;
        if (pending.has(id)) { counts.transientDrops++; record.transientDrops++; }
      }
    }
    previous = current.devices;
    pending = next;
    lastAt = at;
  }
  return { ...counts, missingMinutes, partialMinutes, conflictMinutes,
    devices: details ? [...devices.keys()].sort().map(device => ({ device, ...devices.get(device)! })) : null };
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { fleet, start, end } = input.parse(query);
  const d = source.parse(data);
  if (fleet !== d.fleet || start >= end) throw Error("Invalid fleet or interval");
  const events: z.infer<typeof event>[] = [], conflictingEvents: string[] = [];
  for (const id of [...new Set(d.events.rows.map(e => e.id))].sort()) {
    const rows = d.events.rows.filter(e => e.id === id);
    const witness = rows.find(e => e.at >= start && e.at <= end);
    if (!witness) continue;
    if (rows.some(e => e.at !== witness.at || e.site !== witness.site)) conflictingEvents.push(id);
    else events.push(witness);
  }
  const byMinute = (end - start) % 60 === 0;
  const details = new Set(d.samples.flatMap(r => [...r.connected, ...r.disconnected].map(id => r.site + "/" + id))).size <= 24;
  const dropsByTime = new Map<number, { at: number, sites: Set<string>, drops: number }>();
  const sites = [...d.sites].sort().map(site => {
    const rows = d.samples.filter(r => r.site === site);
    const at = (t: number) => census(rows.filter(r => r.at === t));
    const first = at(start), last = at(end);
    const a = first.devices, b = last.devices;
    const disconnected = a && b ? [...a].filter(([id, v]) => v && b.get(id) === false).length : null;
    const reconnected = a && b ? [...a].filter(([id, v]) => !v && b.get(id) === true).length : null;
    const connectedBefore = a ? [...a.values()].filter(Boolean).length : null;
    const connectedAfter = b ? [...b.values()].filter(Boolean).length : null;
    const connectedChange = a && b ? {
      observed: connectedAfter! - connectedBefore!, matched: reconnected! - disconnected!,
      enteredConnected: [...b].filter(([id, v]) => v && !a.has(id)).length,
      leftConnected: [...a].filter(([id, v]) => v && !b.has(id)).length,
    } : null;
    const recordDrop = (at: number) => {
      const bucket = dropsByTime.get(at) ?? { at, sites: new Set<string>(), drops: 0 };
      bucket.sites.add(site);
      bucket.drops++;
      dropsByTime.set(at, bucket);
    };
    return {
      site, first: first.state, last: last.state,
      connectedBefore, connectedAfter, connectedChange,
      compared: a && b ? [...a.keys()].filter(id => b.has(id)).length : null,
      disconnected, reconnected,
      ...(byMinute ? { minutes: { ...minuteTransitions(rows, start, end, details, recordDrop),
        netDisconnected: disconnected === null || reconnected === null ? null : disconnected - reconnected } } : {}),
      enteredSample: a && b ? [...b.keys()].filter(id => !a.has(id)).length : null,
      leftSample: a && b ? [...a.keys()].filter(id => !b.has(id)).length : null,
      eventIds: events.filter(e => e.site === site).map(e => e.id),
    };
  });
  const buckets = [...dropsByTime.values()].sort((a, b) =>
    b.sites.size - a.sites.size || b.drops - a.drops || a.at - b.at);
  const peak = buckets[0];
  const dropOverlap = { multiSiteMinutes: buckets.filter(b => b.sites.size > 1).length,
    peak: peak ? { at: peak.at, sites: [...peak.sites], drops: peak.drops } : null };
  const affected = sites.filter(s => s.disconnected || s.minutes?.drops).length;
  const uncertain = sites.some(s => s.first !== "complete" || s.last !== "complete" || !s.compared ||
    (!s.disconnected && !s.minutes?.drops && (s.minutes?.missingMinutes || s.minutes?.partialMinutes || s.minutes?.conflictMinutes)));
  return { decision: affected >= 2 ? "multiple_sites_observed" : uncertain ? "inconclusive"
    : affected ? "one_site_observed" : "none_observed", sites, eventsCoverage: d.events.coverage, conflictingEvents,
    ...(byMinute ? { dropOverlap, transientSites: sites.filter(s => s.minutes?.transientDrops).length } : {}) };
}
