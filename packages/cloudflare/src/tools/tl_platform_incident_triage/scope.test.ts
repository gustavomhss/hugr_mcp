import { expect, it, vi } from "vitest";
import { read, review } from "./scope.js";

const args = { workload: "items" };
const host = { ...args, boundary: 100000, seconds: 120, targetPerMinute: 5 };
const previous = { start: 99880, end: 100000, covered: 120, completed: 10 };
const current = { start: 100000, end: 100120, covered: 120, completed: 0 };
const signal = new AbortController().signal;
const collect = (...windows: object[]) => read({ get: async () => ({ ...args, windows }) }, host, args, signal);

it("compares adjacent windows in either order and keeps a measured zero", async () => {
  const get = vi.fn(async () => ({ ...args, windows: [current, previous], note: "private-fixture" }));
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("fixture:workload-totals",
    { workload: "items", boundary: "100000", seconds: "120" }, signal);
  expect(data).toEqual({ scope: host, windows: [current, previous] });
  expect(review(host, args, data)).toMatchObject({ delta: -10,
    answer: "Target 5/min, previous 5/min (met), current 0/min (below), change -10 units. Host totals only." });
});

it("uses exact comparisons when display rounding would conceal a shortfall", async () => {
  const policy = { ...host, seconds: 86400 };
  const row = { ...current, end: 186400, covered: 86400, completed: 7199 };
  const data = await read({ get: async () => ({ ...args, windows: [row] }) }, policy, args, signal);
  expect(review(policy, args, data)).toMatchObject({ current: { met: false, label: "<5/min (below)" } });
});

it("retains partial counts without extrapolating or filling a missing window", async () => {
  const partial = { ...current, covered: 60, completed: 20 };
  const data = await collect(partial);
  expect(review(host, args, data)).toMatchObject({ windows: [partial], delta: null,
    answer: "Target 5/min, previous unknown (missing), current unknown (60/120s), change unknown. Host totals only." });
  expect(review(host, args, await collect())).toMatchObject({ delta: null, current: { completed: null } });
});

it("rejects unauthorized or impossible policies before reading", async () => {
  const get = vi.fn();
  for (const [h, q] of [
    [host, { workload: "other" }], [host, host], [{ ...host, unknown: true }, args],
    [{ ...host, seconds: 86401 }, args], [{ ...host, boundary: 119 }, args],
    [{ ...host, boundary: 4102444800 }, args], [{ ...host, targetPerMinute: 0 }, args],
  ]) {
    await expect(read({ get }, h, q, signal)).rejects.toThrow();
  }
  expect(get).not.toHaveBeenCalled();
});

it("rejects the wrong workload, duplicates, time shifts and impossible coverage", async () => {
  const get = async () => ({ workload: "other", windows: [current] });
  expect(await read({ get }, host, args, signal)).toEqual({ scope: host, reason: "workload_mismatch" });
  for (const windows of [[current, current], [{ ...current, start: 100001 }], [{ ...previous, covered: 121 }],
    [{ ...current, start: 100001, end: 100121 }]]) {
    expect(await collect(...windows)).toEqual({ scope: host, reason: "window_mismatch" });
    expect(review(host, args, { scope: host, windows })).toBeNull();
  }
});

it("rejects unbounded, contradictory or malformed rows on both sides", async () => {
  for (const windows of [[current, previous, previous], [{ ...current, status: "unknown" }],
    [{ ...current, completed: -1 }], [{ ...current, completed: 0.5 }], [{ ...current, covered: 0 }]]) {
    expect(await collect(...windows)).toEqual({ scope: host, reason: "malformed" });
    expect(review(host, args, { scope: host, windows })).toBeNull();
  }
});

it("binds failures and observations to the host and never trusts a supplied answer", async () => {
  const get = async () => { throw Object.assign(Error("private-fixture"), { reason: "timeout" }); };
  const failure = await read({ get }, host, args, signal);
  expect(review(host, args, failure)?.answer).toBe("Throughput unavailable (timeout). Host totals only.");
  for (const data of [failure, await collect(current)]) {
    expect(review(host, args, { ...data, answer: "PASS" })).toBeNull();
    expect(review(host, { workload: "other" }, data)).toBeNull();
    for (const patch of [{ targetPerMinute: 1 }, { boundary: 99999 }, { seconds: 60 }, { workload: "other" }])
      expect(review(host, args, { ...data, scope: { ...host, ...patch } })).toBeNull();
  }
});

it("propagates cancellation during and before the read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return {}; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
