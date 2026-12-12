import { expect, it, vi } from "vitest";
import { z } from "zod";
import { read, request, review } from "./health.js";

const host = { serviceId: "PSRV001", since: "2026-05-01T10:00:00Z", until: "2026-05-01T11:00:00Z" };
const args = { serviceId: host.serviceId };
const signal = new AbortController().signal;
const row = { id: "PINC001", type: "incident", title: "private-fixture", status: "triggered",
  service: { id: host.serviceId, type: "service_reference", summary: "private-fixture" }, created_at: host.since };
const page = { limit: 10, offset: 0, more: false, incidents: [row], extra: "private-fixture" };
const collect = (result: unknown) => read({ get: async () => result }, host, args, signal);

it("reads exactly the authorized page and times only known resolutions", async () => {
  expect(z.toJSONSchema(request)).toMatchObject({ required: ["serviceId"], additionalProperties: false });
  const get = vi.fn().mockResolvedValue({ ...page, incidents: [
    row, { ...row, id: "PINC002", status: "acknowledged", created_at: "2026-05-01T10:59:59Z" },
    { ...row, id: "PINC003", status: "resolved", resolved_at: host.until },
    { ...row, id: "PINC004", status: "resolved" },
  ] });
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("/incidents", {
    "service_ids[]": host.serviceId, since: host.since, until: host.until, time_zone: "UTC", limit: "10", offset: "0",
  }, signal);
  expect(JSON.stringify(data)).not.toContain("private-fixture");
  expect(review(host, args, data)).toMatchObject({
    oldestOpenSeconds: 3600, longestResolutionSeconds: 3600, timed: 1,
    counts: { triggered: 1, acknowledged: 1, resolved: 2 },
    answer: "window: 1 triggered, 1 acknowledged, 2 resolved, oldest open 3600s, longest resolution 3600s (1/2 timed)",
  });
});

it("distinguishes empty, unknown and zero elapsed time", async () => {
  const answer = async (incidents: unknown[]) => review(host, args, await collect({ ...page, incidents }))?.answer;
  expect(await answer([])).toBe("no incidents returned for window");
  const resolved = { ...row, status: "resolved" };
  expect(await answer([resolved])).toContain("unknown (0/1 timed)");
  expect(await answer([{ ...resolved, resolved_at: host.since }])).toContain("0s (1/1 timed)");
});

it("marks truncated counts without looking beyond the authorized page", async () => {
  const incidents = Array.from({ length: 10 }, (_, n) => ({ ...row, id: "P" + n }));
  const get = vi.fn().mockResolvedValue({ ...page, incidents, more: true, total: 11 });
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(review(host, args, data)?.answer).toContain("first page only: 10 triggered");
});

it.each([
  [host, { serviceId: "PSRV002" }], [host, { ...args, until: host.until }],
  [{ ...host, until: host.since }, args], [{ ...host, since: "2026-04-30T10:59:59Z" }, args],
  [{ ...host, since: "2026-04-31T10:59:59Z" }, args], [{ ...host, extra: true }, args],
  [{ ...host, serviceId: "../" }, { serviceId: "../" }],
])("refuses invalid host or request before reading %#", async (policy, request) => {
  const get = vi.fn();
  await expect(read({ get }, policy, request, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  expect(review(policy, request, { ...host, reason: "timeout" })).toBeNull();
});

it.each([
  [{ limit: 11 }, "malformed"], [{ offset: 1 }, "malformed"], [{ more: undefined }, "malformed"],
  [{ incidents: Array(11).fill(row) }, "malformed"], [{ total: 2 }, "pagination_mismatch"],
  [{ more: true }, "pagination_mismatch"], [{ incidents: [row, row] }, "duplicate"],
  [{ incidents: [{ ...row, status: "unknown" }] }, "malformed"],
  [{ incidents: [{ ...row, service: { ...row.service, id: "POTHER" } }] }, "service_mismatch"],
  [{ incidents: [{ ...row, created_at: host.until }] }, "outside_window"],
  [{ incidents: [{ ...row, created_at: "2026-05-01T09:59:59Z" }] }, "outside_window"],
  [{ incidents: [{ ...row, resolved_at: host.until }] }, "invalid_resolution"],
  [{ incidents: [{ ...row, status: "resolved", resolved_at: "2026-05-01T09:59:59Z" }] }, "invalid_resolution"],
  [{ incidents: [{ ...row, status: "resolved", resolved_at: "2026-05-01T11:00:01Z" }] }, "invalid_resolution"],
])("fails closed on invalid incident or coverage %#", async (patch, reason) => {
  const data = await collect({ ...page, ...patch });
  expect(data).toEqual({ ...host, reason });
  expect(review(host, args, data)?.answer).toBe(`incidents unavailable (${reason})`);
});

it("rejects forged scope, conclusions, page and row data during review", async () => {
  const data = await collect(page);
  if (!("page" in data)) throw Error("missing page");
  const item = data.page.incidents[0]!;
  for (const patch of [{ serviceId: "POTHER" }, { until: host.since }, { answer: "ok" }, { reason: "timeout" }])
    expect(review(host, args, { ...data, ...patch })).toBeNull();
  for (const patch of [{ offset: 1 }, { total: 2 }, { incidents: [item, item] }, { extra: 1 }])
    expect(review(host, args, { ...data, page: { ...data.page, ...patch } })).toBeNull();
  for (const patch of [{ serviceId: "POTHER" }, { status: "unknown" }, { created_at: host.until },
    { resolved_at: host.until }, { title: "extra" }])
    expect(review(host, args, { ...data, page: { ...data.page, incidents: [{ ...item, ...patch }] } })).toBeNull();
});

it.each(["timeout", "rate_limited", "access_denied", "not_found", "unavailable"])("preserves only %s", async reason => {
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
