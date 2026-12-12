import { expect, it, vi } from "vitest";
import { read, review } from "./acquisition.js";

const args = { policyId: "focus" };
const host = { ...args, feed: "example", start: 100000, end: 103600 };
const row = { id: "x", policyId: "focus", sent: host.start };
const sample = { feed: host.feed, type: "maintenance_event_notification", asOf: host.end,
  state: "complete", rows: [row] };
const signal = new AbortController().signal;
const collect = (patch: object) => read({ get: async () => ({ ...sample, ...patch }) }, host, args, signal);

it("retains both inclusive boundaries and separates known exclusions from unknown links", async () => {
  const rows = [
    { ...row, id: "y", sent: host.end }, row,
    { ...row, id: "b", policyId: null, sent: host.start - 1 },
    { ...row, id: "a", policyId: null },
    { ...row, id: "c", sent: null, policyId: "different" },
    { ...row, id: "d", sent: null },
  ];
  const get = vi.fn(async () => ({ ...sample, rows, state: "partial", note: "private-fixture" }));
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("fixture:maintenance-history",
    { feed: host.feed, asOf: "103600", limit: "12" }, signal);
  expect(data).toEqual(await collect({ rows, state: "partial" }));
  expect(JSON.stringify(data)).not.toContain("private-fixture");
  expect(review(host, args, data)).toMatchObject({
    presence: { matchedIndexes: [4, 5], unresolvedIndexes: [0, 3] },
    answer: "Partial sample, 2 matched, 2 excluded, 2 unresolved. Policy match observed. Delivery unknown.",
  });
});

it("keeps incomplete negatives and unknown references distinct from bounded absence", async () => {
  const evaluate = async (patch: object) => review(host, args, await collect(patch))?.answer;
  expect(await evaluate({ rows: [] })).toContain("No match in sample.");
  expect(await evaluate({ rows: [], state: "partial" })).toContain("Policy match unknown.");
  expect(await evaluate({ rows: [{ ...row, policyId: null }] })).toContain("1 unresolved. Policy match unknown.");
  expect(await evaluate({ rows: [{ ...row, policyId: "Focus" }] })).toContain("1 excluded, 0 unresolved. No match");
});

it("rejects unauthorized scope and invalid windows before reading", async () => {
  const get = vi.fn();
  for (const [h, q] of [[host, { policyId: "other" }], [host, host], [{ ...host, unknown: 1 }, args],
    [{ ...host, start: host.end + 1 }, args], [{ ...host, start: host.end - 86401 }, args]]) {
    await expect(read({ get }, h, q, signal)).rejects.toThrow();
  }
  expect(get).not.toHaveBeenCalled();
});

it("validates source identity, timestamps and rows on both sides", async () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ ...row, id: String(i) }));
  expect(review(host, args, await collect({ rows }))?.answer).toContain("12 matched");
  for (const patch of [{ feed: "other" }, { asOf: host.end - 1 }, { type: "other" }, { state: "unknown" },
    { rows: [row, row] }, { rows: [...rows, row] }, { rows: [{ ...row, sent: host.end + 1 }] },
    { rows: [{ ...row, sent: host.end - 86401 }] }, { rows: [{ ...row, extra: true }] }]) {
    expect(await collect(patch)).toHaveProperty("reason",
      "feed" in patch || "asOf" in patch ? "scope_mismatch" : "malformed");
    expect(review(host, args, { scope: host, history: { ...sample, ...patch } })).toBeNull();
  }
});

it("binds observations and typed failures without echoing diagnostics", async () => {
  const get = async () => { throw Object.assign(Error("private-fixture"), { reason: "timeout" }); };
  const failure = await read({ get }, host, args, signal);
  expect(failure).toEqual({ scope: host, reason: "timeout" });
  expect(review(host, args, failure)?.answer).toEqual("Maintenance history unavailable (timeout). Delivery unknown.");
  for (const data of [failure, await collect({})]) {
    expect(review(host, args, { ...data, answer: "delivered" })).toBeNull();
    expect(review(host, { policyId: "foreign" }, data)).toBeNull();
    for (const patch of [{ start: 99999 }, { end: host.end + 1 }, { policyId: "other" }, { feed: "other" }])
      expect(review(host, args, { ...data, scope: { ...host, ...patch } })).toBeNull();
  }
});

it("honors cancellation during and before a fixture read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return sample; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
