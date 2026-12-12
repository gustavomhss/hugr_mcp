// One host-authorized schedule, policy and half-open UTC window. The scoped
// reader owns the account. A shift boundary cannot establish a human handoff.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { id } from "../tl_alert_grouping_diagnosis/rest.js";

const key = id.regex(/^[A-Za-z]/);
const utc = z.iso.datetime({ precision: 0 });
const identity = { policyId: key, scheduleId: key };
const binding = { ...identity, since: utc, until: utc };
export const request = z.strictObject({ policyId: key });
export const policy = z.strictObject(binding).refine(({ since, until }) =>
  since < until && Date.parse(until) - Date.parse(since) <= 86_400_000);

function scope(host: unknown, args: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args);
  return p.success && q.success && p.data.policyId === q.data.policyId ? p.data : null;
}

const limit = 5;
const paging = { limit: z.literal(limit), offset: z.literal(0), more: z.boolean() };
const total = z.int().nonnegative().nullable();
const level = z.int().positive();
const instant = z.iso.datetime({ precision: 0, offset: true }).refine(value => Number.isFinite(Date.parse(value)));
const upstream = z.object({
  ...paging, total: total.optional(),
  oncalls: z.array(z.object({
    escalation_policy: z.object({ id: key, type: z.literal("escalation_policy_reference") }),
    schedule: z.object({ id: key, type: z.literal("schedule_reference") }),
    user: z.object({ id: key, type: z.literal("user_reference") }),
    escalation_level: level, start: instant, end: instant,
  })).max(limit),
});

const page = z.strictObject({
  ...paging, total,
  shifts: z.array(z.strictObject({ ...identity, level, start: utc, end: utc })).max(limit),
});
const evidence = z.union([
  z.strictObject({ ...binding, page }),
  z.strictObject({ ...binding, reason: z.enum([
    "timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed",
    "pagination_mismatch", "scope_mismatch", "invalid_interval",
  ]) }),
]);

function issue(selected: z.infer<typeof policy>, data: z.infer<typeof page>) {
  const { shifts, more, total } = data;
  const n = shifts.length;
  if ((more && n !== limit) || (total !== null && (more ? total <= n : total !== n))) return "pagination_mismatch";
  for (const s of shifts) {
    if (s.policyId !== selected.policyId || s.scheduleId !== selected.scheduleId) return "scope_mismatch";
    if (s.start >= s.end || s.start < selected.since || s.end > selected.until) return "invalid_interval";
  }
  return null;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
Promise<z.infer<typeof evidence>> {
  const selected = scope(host, args);
  if (!selected) throw Error("Invalid policy, schedule or window");
  const { policyId, scheduleId, since, until } = selected;
  const result = await observe(reader, signal, upstream, "/oncalls", {
    "escalation_policy_ids[]": policyId, "schedule_ids[]": scheduleId,
    since, until, earliest: "false", time_zone: "UTC", limit: String(limit), offset: "0",
  });
  if (result.state !== "observed") return { ...selected, reason: result.state };

  // PagerDuty includes overlapping shifts. Keep only the authorized portion.
  const { oncalls, ...meta } = result.value;
  const stamp = (value: string) => {
    const ms = Date.parse(value);
    if (ms <= Date.parse(since)) return since;
    if (ms >= Date.parse(until)) return until;
    return new Date(ms).toISOString().replace(".000Z", "Z");
  };
  const shifts = oncalls.map(row => ({
    policyId: row.escalation_policy.id, scheduleId: row.schedule.id, level: row.escalation_level,
    start: stamp(row.start), end: stamp(row.end),
  }));
  const data = { ...meta, total: meta.total ?? null, shifts };
  const reason = issue(selected, data);
  return reason ? { ...selected, reason } : { ...selected, page: data };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const selected = scope(host, args), parsed = evidence.safeParse(raw);
  if (!selected || !parsed.success) return null;
  const data = parsed.data;
  if (data.policyId !== selected.policyId || data.scheduleId !== selected.scheduleId ||
      data.since !== selected.since || data.until !== selected.until) return null;
  const unknown = (why: string) => ({ ...data, answer: `level 1 coverage unknown (${why})` });
  if ("reason" in data) return unknown(data.reason);
  if (issue(selected, data.page)) return null;
  if (data.page.more) return unknown("first page only");
  const primary = data.page.shifts.filter(s => s.level === 1).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (!primary.length) return unknown("no level 1 entries");

  // Merge overlaps once. Only count touching boundaries without a bridging shift.
  const gaps: { start: string; end: string; seconds: number }[] = [];
  const boundaries: string[] = [];
  const seconds = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 1000;
  let cursor = data.since;
  function gapTo(end: string) {
    if (cursor < end) gaps.push({ start: cursor, end, seconds: seconds(cursor, end) });
  }
  for (const { start, end } of primary) {
    gapTo(start);
    if (start === cursor && cursor !== data.since) boundaries.push(start);
    if (end > cursor) cursor = end;
  }
  gapTo(data.until);
  const windowSeconds = seconds(data.since, data.until);
  const coveredSeconds = windowSeconds - gaps.reduce((sum, gap) => sum + gap.seconds, 0);
  const longest = Math.max(0, ...gaps.map(gap => gap.seconds));
  const answer = `level 1 schedule covers ${coveredSeconds}/${windowSeconds}s, gaps ${gaps.length} ` +
    `(longest ${longest}s), adjacent boundaries ${boundaries.length}, handoffs unverified`;
  return { ...data, gaps, boundaries, windowSeconds, coveredSeconds, answer };
}
