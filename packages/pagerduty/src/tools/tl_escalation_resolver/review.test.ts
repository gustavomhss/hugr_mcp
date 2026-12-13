import { expect, it, vi } from "vitest";
import { z } from "zod";
import { read, request, review } from "./review.js";

const since = "2026-11-20T10:00:00Z", until = "2026-11-20T11:00:00Z";
const args = { policyId: "POLICY1" };
const host = { ...args, scheduleId: "PSCHED1", since, until };
const signal = new AbortController().signal;
const shift = {
  escalation_policy: { type: "escalation_policy_reference", id: args.policyId },
  schedule: { type: "schedule_reference", id: host.scheduleId },
  user: { type: "user_reference", id: "PRIV001", summary: "private-fixture" },
  escalation_level: 1, start: since, end: until,
};
const page = { limit: 5, offset: 0, more: false, oncalls: [shift] };
const collect = (patch: unknown) => read({ get: async () => patch }, host, args, signal);
const at = (minute: string) => "2026-11-20T10:" + minute + ":00Z";

it("clips and unions shifts, preserving gaps and possible boundaries without identifying people", async () => {
  expect(z.toJSONSchema(request)).toMatchObject({ required: ["policyId"], additionalProperties: false });
  const get = vi.fn().mockResolvedValue({ ...page, total: 5, oncalls: [
    { ...shift, start: at("40"), end: "2026-11-20T12:00:00Z" },
    { ...shift, start: at("20"), end: at("30") },
    { ...shift, start: "2026-11-20T05:59:00-04:00", end: at("20") },
    { ...shift, start: at("13"), end: at("18") },
    { ...shift, escalation_level: 2 },
  ] });
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("/oncalls", {
    "escalation_policy_ids[]": args.policyId, "schedule_ids[]": host.scheduleId,
    since, until, earliest: "false", time_zone: "UTC", limit: "5", offset: "0",
  }, signal);
  expect(JSON.stringify(data)).not.toMatch(/private-fixture|PRIV001|05:59|12:00/);
  expect(review(host, args, data)).toMatchObject({
    gaps: [{ start: at("30"), end: at("40"), seconds: 600 }], boundaries: [at("20")],
    answer: "level 1 schedule covers 3000/3600s, gaps 1 (longest 600s), adjacent boundaries 1, handoffs unverified",
  });
});

it("does not double count overlapping shifts or infer handoffs across a bridging shift", async () => {
  const data = await collect({ ...page, oncalls: [shift, { ...shift, end: at("30") }, { ...shift, start: at("30") }] });
  expect(review(host, args, data)).toMatchObject({ coveredSeconds: 3600, gaps: [], boundaries: [] });
});

it("distinguishes incomplete and missing data without assuming gaps or full coverage", async () => {
  for (const oncalls of [[], [{ ...shift, escalation_level: 2 }]]) {
    const result = review(host, args, await collect({ ...page, oncalls }));
    expect(result?.answer).toBe("level 1 coverage unknown (no level 1 entries)");
    expect(result).not.toHaveProperty("gaps");
  }
  const get = vi.fn().mockResolvedValue({ ...page, more: true, oncalls: Array(5).fill(shift), total: 6 });
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(review(host, args, data)?.answer).toBe("level 1 coverage unknown (first page only)");
});

it.each([
  [host, { policyId: "OTHER" }], [host, host], [host, { ...args, scheduleId: host.scheduleId }],
  [{ ...host, since: until }, args], [{ ...host, until: "2026-11-21T10:00:01Z" }, args],
  [{ ...host, since: "2026-11-31T00:00:00Z" }, args], [{ ...host, scheduleId: "../" }, args],
  [{ ...host, extra: true }, args], [{ ...host, policyId: " " }, { policyId: " " }],
])("refuses invalid policy or request before reading %#", async (p, q) => {
  const get = vi.fn();
  await expect(read({ get }, p, q, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  expect(review(p, q, { ...host, reason: "timeout" })).toBeNull();
});

it.each([
  [{ more: true }, "pagination_mismatch"], [{ total: 0 }, "pagination_mismatch"],
  [{ offset: 1 }, "malformed"], [{ limit: 6 }, "malformed"], [{ more: null }, "malformed"],
  [{ oncalls: Array(6).fill(shift) }, "malformed"],
  [{ oncalls: [{ ...shift, escalation_level: 0 }] }, "malformed"],
  [{ oncalls: [{ ...shift, start: null, end: null, schedule: null }] }, "malformed"],
  [{ oncalls: [{ ...shift, user: null }] }, "malformed"],
  [{ oncalls: [{ ...shift, start: at("20"), end: at("19") }] }, "invalid_interval"],
  [{ oncalls: [{ ...shift, start: until, end: "2026-11-20T12:00:00Z" }] }, "invalid_interval"],
  [{ oncalls: [{ ...shift, start: "2026-11-20T09:59:59Z", end: since }] }, "invalid_interval"],
  [{ oncalls: [{ ...shift, schedule: { ...shift.schedule, id: "OTHER" } }] }, "scope_mismatch"],
  [{ oncalls: [{ ...shift, escalation_policy: { ...shift.escalation_policy, id: "OTHER" } }] }, "scope_mismatch"],
])("refuses unreliable evidence %#", async (patch, reason) => {
  const data = await collect({ ...page, ...patch });
  expect(data).toEqual({ ...host, reason });
  expect(review(host, args, data)?.answer).toBe(`level 1 coverage unknown (${reason})`);
});

it("revalidates host, evidence and each shift at review time", async () => {
  const data = await collect(page);
  if (!("page" in data)) throw Error("missing page");
  for (const patch of [{ policyId: "OTHER" }, { scheduleId: "OTHER" }, { since: at("10") }, { until: at("50") },
    { answer: "covered" }, { reason: "timeout" }])
    expect(review(host, args, { ...data, ...patch })).toBeNull();
  expect(review(host, args, { ...host, reason: "ok" })).toBeNull();
  for (const patch of [{ total: 0 }, { more: true }, { claimed: true }, { offset: 1 }])
    expect(review(host, args, { ...data, page: { ...data.page, ...patch } })).toBeNull();
  for (const patch of [{ level: -1 }, { scheduleId: "OTHER" }, { policyId: "OTHER" }, { user: shift.user },
    { start: until }, { start: "2026-11-20T09:59:59Z" }, { end: "2026-11-20T11:00:01Z" }]) {
    const shifts = [{ ...data.page.shifts[0], ...patch }];
    expect(review(host, args, { ...data, page: { ...data.page, shifts } })).toBeNull();
  }
});

it.each(["access_denied", "rate_limited", "timeout", "not_found", "unavailable"])("retains only %s", async reason => {
  const get = vi.fn().mockRejectedValue(Object.assign(Error("private-fixture"), { reason }));
  expect(await read({ get }, host, args, signal)).toEqual({ ...host, reason });
});

it("propagates cancellation before and during a read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return page; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(get).toHaveBeenCalledTimes(1);
});
