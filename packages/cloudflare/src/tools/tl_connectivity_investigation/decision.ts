import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial"]);

export const description = "Which sites show connected-to-disconnected transitions between two exact samples? Compares site-local device aliases and lists coincident events, not causes or continuous outages.";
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
  samples: z.array(sample).max(24).describe("One device census per site and time, with stable site-local aliases"),
  events: z.strictObject({ coverage, rows: z.array(event).max(32) }),
}).refine(d => new Set(d.sites).size === d.sites.length &&
  [...d.samples, ...d.events.rows].every(r => d.sites.includes(r.site)), "Invalid site selection");

const state = z.enum(["complete", "partial", "missing", "conflict"]);
const count = z.int().min(0).max(400).nullable();
const siteResult = z.strictObject({
  site: alias, first: state, last: state, connectedBefore: count, connectedAfter: count,
  compared: count, disconnected: count, reconnected: count, enteredSample: count, leftSample: count,
  eventIds: z.array(alias).max(32),
});
export const answer = z.strictObject({
  decision: z.enum(["multiple_sites_observed", "one_site_observed", "none_observed", "inconclusive"]),
  sites: z.array(siteResult).max(8), eventsCoverage: coverage, conflictingEvents: z.array(alias).max(32),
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
  return { state: rows.some(r => r.coverage === "partial") ? "partial" : "complete", devices };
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
  const sites = [...d.sites].sort().map(site => {
    const at = (t: number) => census(d.samples.filter(r => r.site === site && r.at === t));
    const first = at(start), last = at(end);
    const a = first.devices, b = last.devices;
    return {
      site, first: first.state, last: last.state,
      connectedBefore: a ? [...a.values()].filter(Boolean).length : null,
      connectedAfter: b ? [...b.values()].filter(Boolean).length : null,
      compared: a && b ? [...a.keys()].filter(id => b.has(id)).length : null,
      disconnected: a && b ? [...a].filter(([id, v]) => v && b.get(id) === false).length : null,
      reconnected: a && b ? [...a].filter(([id, v]) => !v && b.get(id) === true).length : null,
      enteredSample: a && b ? [...b.keys()].filter(id => !a.has(id)).length : null,
      leftSample: a && b ? [...a.keys()].filter(id => !b.has(id)).length : null,
      eventIds: events.filter(e => e.site === site).map(e => e.id),
    };
  });
  const affected = sites.filter(s => s.disconnected).length;
  const uncertain = sites.some(s => s.first !== "complete" || s.last !== "complete" || !s.compared);
  return { decision: affected >= 2 ? "multiple_sites_observed" : uncertain ? "inconclusive"
    : affected ? "one_site_observed" : "none_observed", sites, eventsCoverage: d.events.coverage, conflictingEvents };
}
