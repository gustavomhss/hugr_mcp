import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);

export const description = "Which audit events have a documented actor reference at event time? Account-scoped, half-open intervals. No attribution or authorization inference.";
const windowFields = { start: time, end: time };
const ordered = (r: { start: number; end: number }) => r.start < r.end;
export const input = z.strictObject({
  account: alias.describe("Authorized account alias"),
  start: time.describe("Inclusive event window start in Unix seconds"),
  end: time.describe("Exclusive event window end in Unix seconds"),
}).refine(ordered, "Invalid event window");
const kind = z.enum(["token", "member"]);
const event = z.strictObject({ id: alias, at: time, actor: alias.nullable(), kind: kind.nullable() });
const link = z.strictObject({
  id: alias, actor: alias, kind, start: time,
  end: time.nullable().describe("Exclusive end, null for documented continuity through history coverage"),
}).refine(r => r.end === null || ordered({ start: r.start, end: r.end }), "Invalid link duration");
export const source = z.strictObject({
  account: alias.describe("Single authorized account shared by both collections"),
  audit: z.strictObject({ coverage, ...windowFields, events: z.array(event).max(48) })
    .refine(a => ordered(a) && a.events.every(e => e.at >= a.start && e.at < a.end), "Invalid audit range"),
  history: z.strictObject({ coverage, ...windowFields, links: z.array(link).max(72) })
    .refine(ordered, "Invalid history range"),
});
const row = z.strictObject({
  event: alias, at: time.nullable(), link: alias.nullable(),
  state: z.enum(["supported", "gap", "ambiguous", "unknown_actor", "incomplete", "event_conflict"]),
});
const gapGroup = z.strictObject({
  actor: alias, kind, gaps: z.array(z.strictObject({
    event: alias, previousLink: alias.nullable(), secondsSinceEnd: time.nullable(),
  })).max(48),
});
export const answer = z.strictObject({
  scopeMatches: z.boolean(), auditComplete: z.boolean(), historyComplete: z.boolean(),
  events: z.array(row).max(48), gapGroups: z.array(gapGroup).max(48).optional(),
});

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { audit, history } = data;
  if (data.account !== query.account)
    return { scopeMatches: false, auditComplete: false, historyComplete: false, events: [] };
  const covers = (s: typeof audit | typeof history) =>
    s.coverage === "complete" && s.start <= query.start && s.end >= query.end;
  const selected = audit.events.filter(e => e.at >= query.start && e.at < query.end);
  const ids = [...new Set(selected.map(e => e.id))].sort();
  const events = ids.map<z.infer<typeof row>>(id => {
    const { at, actor, kind } = selected.find(e => e.id === id)!;
    const base = { event: id, at, link: null };
    if (audit.events.some(e => e.id === id && (e.at !== at || e.actor !== actor || e.kind !== kind)))
      return { ...base, at: null, state: "event_conflict" };
    if (actor === null || kind === null) return { ...base, state: "unknown_actor" };
    if (at < history.start || at >= history.end || history.coverage !== "complete")
      return { ...base, state: "incomplete" };
    const matches = history.links.filter(l => l.actor === actor && l.kind === kind &&
      l.start <= at && (l.end === null || at < l.end));
    const match = matches[0];
    if (!match) return { ...base, state: "gap" };
    if (matches.some(l => l.id !== match.id) || history.links.some(l => l.id === match.id &&
        (l.actor !== actor || l.kind !== kind || l.start !== match.start || l.end !== match.end)))
      return { ...base, state: "ambiguous" };
    return { ...base, link: match.id, state: "supported" };
  });
  const groups = new Map<string, z.infer<typeof gapGroup>>();
  for (const e of events.filter(e => e.state === "gap").sort((a,b) => a.at! - b.at!)) {
    const event = selected.find(r => r.id === e.event)!;
    const actor = event.actor!, kind = event.kind!;
    const key = actor + "/" + kind;
    const group = groups.get(key) ?? { actor, kind, gaps: [] as z.infer<typeof gapGroup>["gaps"] };
    const prior = history.links.filter(l => l.actor === actor && l.kind === kind &&
      l.end !== null && l.end >= history.start && l.end <= event.at).sort((a,b) => b.end! - a.end!);
    const nearest = prior[0];
    const reliable = nearest && !prior.some(l => l.end === nearest.end && l.id !== nearest.id) &&
      !history.links.some(l => l.id === nearest.id &&
        (l.actor !== actor || l.kind !== kind || l.start !== nearest.start || l.end !== nearest.end));
    group.gaps.push({ event: e.event, previousLink: reliable ? nearest.id : null,
      secondsSinceEnd: reliable ? event.at - nearest.end! : null });
    groups.set(key, group);
  }
  return { scopeMatches: true, auditComplete: covers(audit), historyComplete: covers(history), events,
    ...(groups.size ? { gapGroups: [...groups.values()] } : {}) };
}
