import { expect, it, vi } from "vitest";
import { z } from "zod";
import { read, request, review } from "./acquisition.js";

const args = { serviceId: "PSVC001" };
const host = { ...args, since: "2026-11-11T09:00:00Z", until: "2026-11-11T10:00:00Z" };
const signal = new AbortController().signal;
const assignment = { at: host.since, assignee: { type: "user_reference", id: "PREF001", summary: "private-fixture" } };
const row = {
  type: "incident", id: "PINC001", created_at: host.since, status: "triggered",
  service: { type: "service_reference", id: args.serviceId }, title: "private-fixture",
};
const listed = { ...row, assignments: [assignment] };
const page = { limit: 5, offset: 0, more: false, incidents: [listed] };
const collect = (result: unknown) => read({ get: async () => result }, host, args, signal);
const evaluate = async (incidents: unknown[]) => review(host, args, await collect({ ...page, incidents }));

it("compares open incident lists without returning assignees or counting resolved incidents", async () => {
  expect(z.toJSONSchema(request)).toMatchObject({ required: ["serviceId"], additionalProperties: false });
  const get = vi.fn().mockResolvedValue({ ...page, total: 5, incidents: [
    listed, { ...row, id: "PINC002", assignments: [] },
    { ...row, id: "PINC003", status: "acknowledged", assignments: [
      assignment, { at: host.until, assignee: { ...assignment.assignee, id: "PREF002" } },
    ] },
    { ...row, id: "PINC004", status: "resolved", assignments: [] }, { ...row, id: "PINC005" },
  ] });
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("/incidents", {
    "service_ids[]": args.serviceId, since: host.since, until: host.until,
    time_zone: "UTC", limit: "5", offset: "0",
  }, signal);
  expect(JSON.stringify(data)).not.toMatch(/private-fixture|PREF|assignee/);
  expect(review(host, args, data)).toMatchObject({
    open: 4, resolved: 1, assigned: 2, empty: 1, known: 3, unknown: 1, assignmentRows: 3,
    answer: "window: 3/4 open lists known, 2 assigned, 1 empty, 3 assignment rows, 1 resolved excluded, workload unknown",
  });
});

it("keeps missing lists, explicit zero and empty cohorts distinct", async () => {
  expect(await evaluate([row])).toMatchObject({
    assignmentRows: null, known: 0, unknown: 1, empty: null,
    answer: "window: 0/1 open lists known, assignment count unknown, 0 resolved excluded, workload unknown",
  });
  expect(await evaluate([{ ...row, assignments: [] }])).toMatchObject({ assignmentRows: 0, empty: 1 });
  expect((await evaluate([]))?.answer).toContain("no incidents returned");
  expect((await evaluate([{ ...row, status: "resolved" }]))?.answer).toContain("no open incidents");
});

it("marks truncation without requesting another page", async () => {
  const incidents = Array.from({ length: 5 }, (_, i) => ({ ...listed, id: "PINC" + i }));
  const get = vi.fn().mockResolvedValue({ ...page, incidents, more: true, total: 6 });
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(review(host, args, data)?.answer).toContain("first page only: 5/5 open lists known");
});

it.each([
  [host, { serviceId: "POTHER" }], [host, host], [{ ...host, extra: true }, args],
  [{ ...host, until: host.since }, args], [{ ...host, until: "2026-11-12T09:00:01Z" }, args],
  [{ ...host, since: "2026-11-31T09:00:00Z" }, args], [{ ...host, serviceId: "../" }, { serviceId: "../" }],
])("refuses invalid scope before reading %#", async (p, q) => {
  const get = vi.fn();
  await expect(read({ get }, p, q, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  expect(review(p, q, { scope: host, reason: "timeout" })).toBeNull();
});

it.each([
  [{ more: true }, "pagination_mismatch"], [{ total: 2 }, "pagination_mismatch"],
  [{ offset: 1 }, "malformed"], [{ limit: 6 }, "malformed"], [{ more: null }, "malformed"],
  [{ incidents: [listed, listed] }, "duplicate"], [{ incidents: Array(6).fill(listed) }, "malformed"],
])("rejects inconsistent page metadata or rows %#", async (patch, reason) => {
  expect(await collect({ ...page, ...patch })).toEqual({ scope: host, reason });
});

it.each([
  [{ service: { ...row.service, id: "POTHER" } }, "service_mismatch"],
  [{ status: "other" }, "malformed"], [{ status: "resolved" }, "resolved_with_assignments"],
  [{ created_at: host.until }, "outside_window"], [{ created_at: "2026-11-11T08:59:59Z" }, "outside_window"],
  [{ created_at: "2026-11-11T09:00:01Z" }, "invalid_assignment_time"],
  [{ assignments: [{ ...assignment, at: "2026-11-11T10:00:01Z" }] }, "invalid_assignment_time"],
  [{ assignments: [assignment, assignment] }, "malformed"], [{ assignments: null }, "malformed"],
  [{ assignments: [{ assignee: assignment.assignee }] }, "malformed"],
  [{ assignments: [{ ...assignment, assignee: { id: "PREF", type: "other" } }] }, "malformed"],
  [{ assignments: Array.from({ length: 21 }, (_, i) => ({
    ...assignment, assignee: { ...assignment.assignee, id: "PREF" + i },
  })) }, "malformed"],
])("rejects invalid incidents and assignments %#", async (patch, reason) => {
  const result = await evaluate([{ ...listed, ...patch }]);
  expect(result?.answer).toBe(`assignments unavailable (${reason}), workload unknown`);
});

it("rechecks provider bindings, chronology and counts without trusting supplied answers", async () => {
  const data = await collect(page);
  if (!("page" in data)) throw Error("missing page");
  expect(review(host, args, { scope: host, reason: "other" })).toBeNull();
  expect(review(host, args, { ...data, answer: "ok" })).toBeNull();
  for (const patch of [{ serviceId: "POTHER" }, { since: "2026-11-11T08:00:00Z" }, { until: "2026-11-11T11:00:00Z" }])
    expect(review(host, args, { ...data, scope: { ...host, ...patch } })).toBeNull();
  for (const patch of [{ more: true }, { total: 2 }, { extra: true }, { offset: 1 }])
    expect(review(host, args, { ...data, page: { ...data.page, ...patch } })).toBeNull();
  for (const patch of [{ serviceId: "POTHER" }, { status: "resolved" }, { status: "other" }, { assignee: "x" },
    { assignedAt: ["2026-11-11T08:59:59Z"] }, { created_at: host.until }]) {
    const incidents = [{ ...data.page.incidents[0], ...patch }];
    expect(review(host, args, { ...data, page: { ...data.page, incidents } })).toBeNull();
  }
});

it.each(["timeout", "access_denied", "rate_limited", "not_found", "unavailable"])("retains only %s", async reason => {
  const get = vi.fn().mockRejectedValue(Object.assign(Error("private-fixture"), { reason }));
  expect(await read({ get }, host, args, signal)).toEqual({ scope: host, reason });
});

it("propagates cancellation before and during a read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return page; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(get).toHaveBeenCalledTimes(1);
});
