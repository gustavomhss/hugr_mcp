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
const gapEpisode = z.strictObject({
  group: z.int().min(0).max(47), ...windowFields, eventCount: z.int().min(1).max(48),
});
const gapReview = z.strictObject({
  episodes: z.array(gapEpisode).max(48), episodesWithoutDisputedLinks: z.int().min(0).max(48),
});
export const answer = z.strictObject({
  scopeMatches: z.boolean(), auditComplete: z.boolean(), historyComplete: z.boolean(),
  events: z.array(row).max(48), gapGroups: z.array(gapGroup).max(48).optional(),
  gapReview: gapReview.optional(),
});

// Separate gaps even when an intervening link had no audit events. Removing every
// disputed ID is a sensitivity check, not a choice between conflicting versions.
function reviewGaps(groups: z.infer<typeof gapGroup>[], events: z.infer<typeof row>[],
  history: z.infer<typeof source>["history"], disputed: Set<string>): z.infer<typeof gapReview> {
  const times = new Map(events.map(e => [e.event, e.at]));
  function episodes(links: typeof history.links) {
    const result: z.infer<typeof gapEpisode>[] = [];
    for (const [group, { actor, kind, gaps }] of groups.entries()) {
      const matching = links.filter(l => l.actor === actor && l.kind === kind);
      for (const gap of gaps) {
        const at = times.get(gap.event)!;
        const previous = result.at(-1);
        if (previous?.group === group && at < previous.end) {
          previous.eventCount++;
          continue;
        }
        const start = Math.max(history.start, ...matching.filter(l => l.end !== null && l.end <= at).map(l => l.end!));
        const end = Math.min(history.end, ...matching.filter(l => l.start > at).map(l => l.start));
        result.push({ group, start, end, eventCount: 1 });
      }
    }
    return result;
  }
  return { episodes: episodes(history.links),
    episodesWithoutDisputedLinks: episodes(history.links.filter(l => !disputed.has(l.id))).length };
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { audit, history } = data;
  if (data.account !== query.account)
    return { scopeMatches: false, auditComplete: false, historyComplete: false, events: [] };
  const covers = (s: typeof audit | typeof history) =>
    s.coverage === "complete" && s.start <= query.start && s.end >= query.end;
  const disputed = new Set(history.links.filter(a => history.links.some(b => a.id === b.id &&
    (a.actor !== b.actor || a.kind !== b.kind || a.start !== b.start || a.end !== b.end))).map(l => l.id));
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
    if (matches.some(l => l.id !== match.id) || disputed.has(match.id))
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
      !disputed.has(nearest.id);
    group.gaps.push({ event: e.event, previousLink: reliable ? nearest.id : null,
      secondsSinceEnd: reliable ? event.at - nearest.end! : null });
    groups.set(key, group);
  }
  const gapGroups = [...groups.values()];
  return { scopeMatches: true, auditComplete: covers(audit), historyComplete: covers(history), events,
    ...(groups.size ? { gapGroups } : {}), gapReview: reviewGaps(gapGroups, events, history, disputed) };
}
