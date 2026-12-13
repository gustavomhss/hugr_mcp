import { expect, it, vi } from "vitest";
import { incidentTimelineSchema, readIncidentTimeline } from "./timeline.js";

const scope = { serviceId: "S1", incidentId: "I1" };
const start = "2026-01-01T00:00:00Z";
const end = "2026-01-01T01:00:00Z";
const input = { ...scope, start, end };
const signal = new AbortController().signal;
const service = { id: "S1" };
const incident = { id: "I1", service, created_at: "2026-01-01T00:30:00Z", title: "private" };
const base = { ...scope, incidentAt: 1767227400 };
const event = (id: string, timestamp = start) => ({ id, timestamp, services: [service], summary: "private" });
const first = { change_events: [event("A")], more: true, offset: 0, total: 2 };
const read = async (get: ReturnType<typeof vi.fn>) =>
  incidentTimelineSchema.parse(await readIncidentTimeline({ get }, input, signal));

it("uses raw offsets, exact service membership and [start,end), stripping all free text", async () => {
  const get = vi.fn().mockResolvedValueOnce({ incident }).mockResolvedValueOnce({
    change_events: [
      event("Z", end), event("C", "2026-01-01T00:59:59.999Z"), event("Y", "2025-12-31T23:59:59Z"),
    ], more: true, offset: 0, limit: 25, total: 5,
  }).mockResolvedValueOnce({
    change_events: [{ ...event("B"), services: [{ id: "S2" }, service], links: ["private"] }, event("A")],
    more: false, offset: 3, total: 5,
  });
  const result = await read(get);
  expect(result).toEqual({
    ...base, state: "observed",
    changes: [{ id: "A", at: 1767225600 }, { id: "B", at: 1767225600 }, { id: "C", at: 1767229199 }],
  });
  const path = "/services/S1/change_events";
  const query = { since: start, until: end, limit: "25" };
  expect(get.mock.calls).toEqual([
    ["/incidents/I1", {}, signal], [path, { ...query, offset: "0" }, signal], [path, { ...query, offset: "3" }, signal],
  ]);
  for (const changes of [[...result.changes].reverse(), [result.changes[0], result.changes[0]]]) {
    expect(incidentTimelineSchema.safeParse({ ...result, changes }).success).toBe(false);
  }
  expect(incidentTimelineSchema.safeParse({ ...result, reason: "timeout" }).success).toBe(false);
});

it("accepts terminal null pagination metadata and normalizes UTC whole seconds", async () => {
  const get = vi.fn().mockResolvedValueOnce({ incident }).mockResolvedValueOnce({
    change_events: [], limit: null, offset: null, total: null, more: false,
  });
  expect(await readIncidentTimeline({ get }, { ...input, start: "2026-01-01T00:00:00.000Z" }, signal))
    .toEqual({ ...base, state: "observed", changes: [] });
  expect(get.mock.calls[1]![1].since).toBe(start);
});

it.each([
  [{ id: "I2" }, "incident_mismatch"], [{ service: { id: "S2" } }, "service_mismatch"],
  [{ created_at: end }, "outside_window"], [{ created_at: "2026-02-30T00:00:00Z" }, "malformed"],
] as const)("requires a verified focal incident before listing events %j", async (patch, reason) => {
  const get = vi.fn().mockResolvedValue({ incident: { ...incident, ...patch } });
  expect(await read(get)).toEqual({ ...scope, state: "unavailable", reason, incidentAt: null, changes: [] });
  expect(get).toHaveBeenCalledTimes(1);
});

it.each([
  [{ change_events: [] }, "malformed"],
  [{ change_events: [event("X", "not-a-date")], more: false }, "malformed"],
  [{ change_events: Array(26).fill(event("X")), more: false }, "malformed"],
  [{ change_events: [{ ...event("X"), services: [{ id: "S2" }] }], more: false }, "service_mismatch"],
  [{ change_events: [], more: true }, "pagination_mismatch"],
  [{ change_events: [], more: false, total: 1 }, "pagination_mismatch"],
] as const)("does not report complete absence on a failed page %j", async (page, reason) => {
  const get = vi.fn().mockResolvedValueOnce({ incident }).mockResolvedValueOnce(page);
  expect(await read(get)).toEqual({ ...base, state: "partial", reason, changes: [] });
});

it.each([
  [{ offset: 0 }, "pagination_mismatch"], [{ offset: null }, "pagination_mismatch"],
  [{ total: 3 }, "pagination_mismatch"], [{ change_events: [event("A")] }, "duplicate"],
] as const)("keeps confirmed changes when pagination breaks %j", async (patch, reason) => {
  const get = vi.fn().mockResolvedValueOnce({ incident }).mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ offset: 1, change_events: [event("B")], more: false, ...patch });
  expect(await read(get)).toEqual({ ...base, state: "partial", reason, changes: [{ id: "A", at: 1767225600 }] });
});

it("stops after four pages", async () => {
  const get = vi.fn().mockResolvedValueOnce({ incident });
  for (let offset = 0; offset < 4; offset++) {
    get.mockResolvedValueOnce({ change_events: [event(String(offset))], more: true, offset });
  }
  const result = await read(get);
  expect(result).toMatchObject({ state: "partial", reason: "page_limit" });
  expect(result.changes).toHaveLength(4);
  expect(get).toHaveBeenCalledTimes(5);
});

it.each(["access_denied", "not_found", "rate_limited", "timeout", "unavailable"])(
  "keeps %s free of provider errors at both stages", async reason => {
    const error = Object.assign(new Error("private"), { reason });
    const get = vi.fn().mockRejectedValue(error);
    expect(await read(get)).toEqual({ ...scope, state: "unavailable", reason, incidentAt: null, changes: [] });
    get.mockResolvedValueOnce({ incident }).mockResolvedValueOnce(first);
    expect(await read(get)).toEqual({ ...base, state: "partial", reason, changes: [{ id: "A", at: 1767225600 }] });
  },
);

it("rejects unscoped paths, bad windows and cancellation before another read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return { incident }; });
  for (const patch of [{ incidentId: "../" }, { serviceId: "a/b" }, { start: end }, { start: "2026-01-01T00:00:00+01:00" }]) {
    await expect(readIncidentTimeline({ get }, { ...input, ...patch }, signal)).rejects.toThrow();
  }
  expect(get).not.toHaveBeenCalled();
  await expect(readIncidentTimeline({ get }, input, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
