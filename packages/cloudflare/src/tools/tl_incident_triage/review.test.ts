import { expect, it, vi } from "vitest";
import { read, review } from "./review.js";

const args = { pageId: "sample" };
const host = { ...args, since: "2026-06-01T13:00:00Z", until: "2026-06-01T14:00:00Z" };
const page = { id: args.pageId, updated_at: "2026-06-01T15:00:00Z" };
const row = { page_id: page.id, id: "a", status: "resolved",
  started_at: "2026-06-01T12:00:00Z", resolved_at: "2026-06-01T13:15:00Z" };
const signal = new AbortController().signal;
const collect = (incidents: object[], info = page) =>
  read({ get: async () => ({ page: info, incidents }) }, host, args, signal);

it("clips, merges nested and adjacent reports and preserves fractional seconds", async () => {
  const get = vi.fn(async () => ({ page: { ...page, description: "private-fixture" }, incidents: [
    { ...row, id: "b", started_at: row.resolved_at, resolved_at: "2026-06-01T13:20:00.500Z" },
    { ...row, id: "c", started_at: "2026-06-01T15:55:00+02:00", resolved_at: page.updated_at },
    { ...row, id: "d", started_at: host.since, resolved_at: "2026-06-01T13:10:00Z" },
    { ...row, name: "private-fixture", status: "postmortem" },
  ] }));
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("/api/v2/incidents.json", {}, signal);
  expect(JSON.stringify(data)).not.toContain("private-fixture");
  expect(review(host, args, data)).toMatchObject({ timed: 4, seconds: 1500.5,
    answer: "4 closed incidents overlap in 2 spans totaling 1500.5s, 0 unknown ends before cutoff. Recent feed only, downtime unknown." });
});

it("excludes both boundaries and counts unknown ends only for starts before the cutoff", async () => {
  const data = await collect([
    { ...row, resolved_at: host.since },
    { ...row, id: "b", started_at: host.until, resolved_at: null, status: "identified" },
    { ...row, id: "c", resolved_at: null, status: "investigating" },
    { ...row, id: "d", resolved_at: null },
  ]);
  expect(review(host, args, data)).toMatchObject({ unknown: 2, timed: 0, spans: [],
    answer: "No timed overlap, 2 unknown ends before cutoff. Recent feed only, downtime unknown." });
  expect(review(host, args, await collect([]))?.answer).toEqual("Empty recent feed, downtime unknown.");
});

it("rejects invalid windows, foreign requests and extra fields before a read", async () => {
  const get = vi.fn();
  for (const [h, a] of [
    [host, { pageId: "other" }], [host, host], [{ ...host, scope: "other" }, args],
    [{ ...host, until: host.since }, args], [{ ...host, since: "2026-05-31T12:00:00Z" }, args],
    [{ ...host, since: "2026-02-30T12:00:00Z" }, args],
  ] as const) {
    await expect(read({ get }, h, a, signal)).rejects.toThrow();
  }
  expect(get).not.toHaveBeenCalled();
});

it("distinguishes page mismatch and stale evidence from an empty feed", async () => {
  expect(await collect([], { ...page, id: "other" })).toMatchObject({ reason: "page_mismatch" });
  expect(await collect([{ ...row, page_id: "other" }])).toMatchObject({ reason: "page_mismatch" });
  expect(await collect([], { ...page, updated_at: host.since })).toMatchObject({ reason: "stale" });
});

it("reports the feed cap and rejects oversized or ambiguous data", async () => {
  const full = Array.from({ length: 50 }, (_, i) => ({ ...row, id: String(i) }));
  expect(review(host, args, await collect(full))?.answer).toContain("Latest 50 only");
  for (const incidents of [[...full, row], [row, row], [{ ...row, status: "unknown" }],
    [{ ...row, status: "monitoring" }], [{ ...row, started_at: host.until }],
    [{ ...row, resolved_at: "2026-06-02T00:00:00Z" }], [{ ...row, resolved_at: "invalid" }]]) {
    expect(await collect(incidents)).toEqual({ scope: host, reason: "malformed" });
  }
});

it("rechecks scope, chronology and strict evidence on the client", async () => {
  const data = await collect([row]);
  expect(review(host, { pageId: "wrong" }, data)).toBeNull();
  expect(review({ ...host, until: page.updated_at }, args, data)).toBeNull();
  for (const patch of [{ answer: "PASS" }, { page: { ...page, id: "other" } },
    { page: { ...page, updated_at: host.since } }, { incidents: [row, row] },
    ...[{ status: "unknown" }, { page_id: "other" }, { extra: 1 }, { started_at: host.until }]
      .map(change => ({ incidents: [{ ...row, ...change }] }))]) {
    expect(review(host, args, { ...data, ...patch })).toBeNull();
  }
});

it("propagates cancellation before and during the read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return {}; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});

it.each(["rate_limited", "timeout", "access_denied", "unavailable"])("retains only the bounded failure %s", async reason => {
  const get = async () => { throw Object.assign(Error("private-fixture"), { reason }); };
  const data = await read({ get }, host, args, signal);
  expect(data).toEqual({ scope: host, reason });
  expect(review(host, args, data)?.answer).toEqual(`Incident timing unavailable (${reason}).`);
});
