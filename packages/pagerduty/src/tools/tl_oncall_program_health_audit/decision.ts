import { z } from "zod";

export const description = "Which anonymous team members exceeded the assignment median multiplier after substitutions and overlapping shifts? Shows gaps and sole coverage by distinct assignee. Scheduled minutes only.";
const id = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const minute = z.number().int().min(0).max(100000000);
const window = { start: minute.describe("Inclusive Unix minute"), end: minute.describe("Exclusive Unix minute") };
const valid = (w: { start: number; end: number }) => w.start < w.end && w.end - w.start <= 527040;
export const input = z.strictObject({
  team: id.describe("Team alias"), ...window,
  multiplier: z.number().int().min(2).max(5).describe("Strict review threshold as a multiple of the observed median"),
}).refine(valid, "Window must span one minute to 366 days");
const assignment = z.strictObject({ shift: id, member: id, ...window });
export const source = z.strictObject({
  team: id, ...window, rosterComplete: z.boolean(), substitutionsComplete: z.boolean(),
  members: z.array(z.strictObject({ member: id, shiftsComplete: z.boolean() })).max(32),
  shifts: z.array(assignment).max(96),
  substitutions: z.array(assignment).max(96).describe("Replacement assignee for part or all of an identified shift"),
}).refine(d => valid(d) && new Set(d.members.map(r => r.member)).size === d.members.length &&
  [...d.shifts, ...d.substitutions].every(r => r.start < r.end && d.members.some(m => m.member === r.member)),
  "Expected positive intervals and unique roster aliases covering all assignees");
const duration = z.number().int().min(0).max(527040);
const memberResult = z.strictObject({
  member: id, uniqueMinutes: duration.nullable(), overlapMinutes: z.number().int().min(0).max(96 * 527040).nullable(),
  above: z.boolean().nullable(), sharePercent: z.number().min(0).max(100).nullable(),
});
export const answer = z.strictObject({
  status: z.enum(["scope_mismatch", "window_uncovered", "conflict", "missing_shift", "insufficient_coverage", "zero_median", "compared"]),
  staffing: z.strictObject({
    uncoveredMinutes: duration, longestGap: z.strictObject(window).nullable(),
    soloMinutes: duration, sharedMinutes: duration,
    soleAssignees: z.array(z.strictObject({ member: id, minutes: duration.positive() })).max(32),
  }).optional().describe("Coverage by distinct assignees across selected schedules only, when every shift and substitution is known. A shared minute does not guarantee backup for a specific service."),
  medianMinutes: z.number().min(0).max(527040).nullable(), members: z.array(memberResult).max(32),
});
type Assignment = z.infer<typeof assignment>;
type Span = { start: number; end: number };

function merge(rows: Span[]) {
  let raw = 0, unique = 0, last = 0;
  for (const r of [...rows].sort((a,b) => a.start - b.start)) {
    raw += r.end - r.start;
    unique += Math.max(0, r.end - Math.max(last, r.start));
    last = Math.max(last, r.end);
  }
  return { uniqueMinutes: unique, overlapMinutes: raw - unique };
}

// Count people, not schedules. Replacements and clipping have already split
// the shifts. Multiple simultaneous assignments to one member give no backup.
function staffing(q: Span, pieces: Map<string, Span[]>) {
  const cuts = new Set([q.start, q.end]);
  for (const spans of pieces.values()) for (const { start, end } of spans) {
    cuts.add(start);
    cuts.add(end);
  }
  const points = [...cuts].sort((a, b) => a - b);
  const solo = new Map<string, number>();
  let uncoveredMinutes = 0, soloMinutes = 0, sharedMinutes = 0;
  let longestGap: Span | null = null;
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1]!, end = points[i]!, minutes = end - start;
    const active = [...pieces].filter(([, spans]) => spans.some(r => r.start <= start && r.end >= end));
    if (!active.length) {
      uncoveredMinutes += minutes;
      if (!longestGap || minutes > longestGap.end - longestGap.start) longestGap = { start, end };
    } else if (active.length === 1) {
      const member = active[0]![0];
      solo.set(member, (solo.get(member) ?? 0) + minutes);
      soloMinutes += minutes;
    } else sharedMinutes += minutes;
  }
  const soleAssignees = [...solo].map(([member, minutes]) => ({ member, minutes }))
    .sort((a, b) => b.minutes - a.minutes || (a.member < b.member ? -1 : 1));
  return { uncoveredMinutes, longestGap, soloMinutes, sharedMinutes, soleAssignees };
}

export function analyze(q: z.infer<typeof input>, d: z.infer<typeof source>): z.infer<typeof answer> {
  const empty = { medianMinutes: null, members: [] };
  if (q.team !== d.team) return { ...empty, status: "scope_mismatch" };
  if (q.start < d.start || q.end > d.end) return { ...empty, status: "window_uncovered" };
  const shifts = new Map<string, Assignment>();
  for (const r of d.shifts) {
    const prior = shifts.get(r.shift);
    if (prior && (prior.start !== r.start || prior.end !== r.end || prior.member !== r.member))
      return { ...empty, status: "conflict" };
    shifts.set(r.shift, r);
  }
  if (d.substitutions.some(r => !shifts.has(r.shift))) return { ...empty, status: "missing_shift" };
  const pieces = new Map(d.members.map(m => [m.member, [] as Span[]] as const));
  for (const shift of shifts.values()) {
    const replacements = d.substitutions.filter(r => r.shift === shift.shift);
    if (replacements.some(r => r.start < shift.start || r.end > shift.end)) return { ...empty, status: "conflict" };
    const start = Math.max(q.start, shift.start), end = Math.min(q.end, shift.end);
    if (start >= end) continue;
    // Split before assigning so an override removes the original assignee's minutes.
    const cuts = new Set([start, end]);
    for (const r of replacements) {
      if (r.start > start && r.start < end) cuts.add(r.start);
      if (r.end > start && r.end < end) cuts.add(r.end);
    }
    const points = [...cuts].sort((a,b) => a - b);
    for (let i = 1; i < points.length; i++) {
      const left = points[i - 1]!, right = points[i]!;
      const active = new Set(replacements.filter(r => r.start <= left && r.end >= right).map(r => r.member));
      if (active.size > 1) return { ...empty, status: "conflict" };
      pieces.get([...active][0] ?? shift.member)!.push({ start: left, end: right });
    }
  }
  const members = [...pieces.keys()].sort().map((member): z.infer<typeof memberResult> => {
    const known = d.substitutionsComplete && d.members.find(m => m.member === member)!.shiftsComplete;
    const minutes = known ? merge(pieces.get(member)!) : { uniqueMinutes: null, overlapMinutes: null };
    return { member, ...minutes, above: null, sharePercent: null };
  });
  const values = members.flatMap(m => m.uniqueMinutes === null ? [] : [m.uniqueMinutes]).sort((a,b) => a - b);
  const n = values.length;
  const total = values.reduce((sum, value) => sum + value, 0);
  if (d.rosterComplete && n === members.length && total > 0) {
    for (const m of members) m.sharePercent = Math.round(10000 * m.uniqueMinutes! / total) / 100;
  }
  const detail = d.rosterComplete && d.substitutionsComplete && n === members.length
    ? { staffing: staffing(q, pieces) } : {};
  if (!d.rosterComplete || n < 5 || 5*n < 4*members.length)
    return { status: "insufficient_coverage", medianMinutes: null, members, ...detail };
  const medianMinutes = (values[Math.floor((n-1)/2)]! + values[Math.floor(n/2)]!) / 2;
  if (!medianMinutes) return { status: "zero_median", medianMinutes, members, ...detail };
  for (const m of members) if (m.uniqueMinutes !== null) m.above = m.uniqueMinutes > q.multiplier * medianMinutes;
  return { status: "compared", medianMinutes, members, ...detail };
}
