// Synthetic PagerDuty REST listOnCalls (oncalls.read), one policy and legacy
// schedule, one page. Only level 1 counts. Adjacent shifts are possible
// handoffs, never proof that anyone was reached or changed responsibility.
// https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json#L53907-L54041
import { type Read, ReadFailure } from "../replay.js";

export const host = { policyId: "PPOL001", scheduleId: "PSCH001",
  since: "2026-10-01T10:00:00Z", until: "2026-10-01T12:00:00Z" };
const args = { policyId: "PPOL001" };
const query = { "escalation_policy_ids[]": "PPOL001", "schedule_ids[]": "PSCH001",
  since: host.since, until: host.until, earliest: "false", time_zone: "UTC", limit: "5", offset: "0" };
const list = (result: unknown): Read => ({ path: "/oncalls", query, result });
const page = { offset: 0, limit: 5, more: false, total: null };
const shift = (start: string, end: string, level = 1) => ({
  escalation_policy: { type: "escalation_policy_reference", id: "PPOL001" },
  schedule: { type: "schedule_reference", id: "PSCH001" },
  user: { type: "user_reference", id: "PUSR001", summary: "private-fixture" },
  escalation_level: level, start: "2026-10-01T" + start + ":00Z", end: "2026-10-01T" + end + ":00Z",
});

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "primary-gap-and-shift-boundary", args, reads: [list({ ...page, oncalls: [
    shift("11:15", "12:30"), shift("09:30", "10:30"), shift("10:30", "11:00"), shift("10:00", "12:00", 2),
  ] })], expected: "level 1 schedule covers 6300/7200s, gaps 1 (longest 900s), adjacent boundaries 1, handoffs unverified" },
  { name: "overlap-and-edge-gaps", args, reads: [list({ ...page, oncalls: [
    shift("10:10", "11:15"), shift("10:45", "11:40"),
  ] })], expected: "level 1 schedule covers 5400/7200s, gaps 2 (longest 1200s), adjacent boundaries 0, handoffs unverified" },
  { name: "no-primary-shifts", args, reads: [list({ ...page, oncalls: [shift("10:00", "12:00", 2)] })],
    expected: "level 1 coverage unknown (no level 1 entries)" },
  { name: "truncated-shifts", args, reads: [list({ ...page, more: true, oncalls: [
    shift("10:00", "10:20"), shift("10:20", "10:40"), shift("10:40", "11:00"),
    shift("11:00", "11:20"), shift("11:20", "11:40"),
  ] })], expected: "level 1 coverage unknown (first page only)" },
  { name: "other-policy", args, reads: [list({ ...page, oncalls: [
    { ...shift("10:00", "12:00"), escalation_policy: { type: "escalation_policy_reference", id: "PPOL002" } },
  ] })], expected: "level 1 coverage unknown (scope_mismatch)" },
  { name: "read-timeout", args, reads: [list(new ReadFailure("timeout"))],
    expected: "level 1 coverage unknown (timeout)" },
];
