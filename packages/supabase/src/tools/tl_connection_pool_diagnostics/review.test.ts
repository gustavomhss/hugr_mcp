import { expect, it, vi } from "vitest";
import { read, review } from "./review.js";

const host = { projectRef: "abcdefghijklmnopqrst", asOfMs: 1_800_000_000_000 };
const other = "tsrqponmlkjihgfedcba";
const args = { reviewAtPercent: 80 };
const labels = {
  supabase_project_ref: host.projectRef, supabase_identifier: host.projectRef, service_type: "postgrest",
};
const maximum = { ...labels, metric: "pgrst_db_pool_max", value: 50 };
const available = { ...labels, metric: "pgrst_db_pool_available", value: 10 };
const waiting = { ...labels, metric: "pgrst_db_pool_waiting", value: 0 };
const scrape = {
  capturedAtMs: host.asOfMs - 120_000, complete: true, samples: [waiting, maximum, available],
  debug: "private-fixture",
};
const signal = new AbortController().signal;
const lookup = (patch: object) => read({ get: async () => ({ ...scrape, ...patch }) }, host, args, signal);

it("binds a single fresh scrape, compares exact equality and separates requests from connections", async () => {
  const get = vi.fn(async () => scrape);
  const raw = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith("/v1/projects/abcdefghijklmnopqrst/analytics/endpoints/metrics", {}, signal);
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)).toMatchObject({
    answer: "PostgREST one scrape: 40/50 connection slots unavailable (80.00% >= 80%), 0 waiting requests, client count unknown",
    available: 10, maximum: 50, unavailableSlots: 40, percent: 80, atOrAbove: true, waitingRequests: 0,
  });
});

it("does not round up to a threshold or turn missing queue evidence into zero", async () => {
  const raw = await lookup({ samples: [{ ...maximum, value: 100_000 }, { ...available, value: 20_001 }] });
  expect(review(host, args, raw)).toMatchObject({
    answer: "PostgREST one scrape: 79999/100000 connection slots unavailable (79.999% < 80%), waiting requests unknown, client count unknown",
    atOrAbove: false, waitingRequests: null,
  });
});

it.each([
  [{ ...host, projectRef: "../x" }, args], [{ ...host, asOfMs: 1 }, args],
  [host, { ...args, projectRef: other }], [host, { ...args, asOfMs: host.asOfMs }],
  [host, { reviewAtPercent: 0 }], [host, { reviewAtPercent: 100.1 }], [host, { reviewAtPercent: 12.5 }],
])("rejects bad policy or input before a read", async (config, input) => {
  const get = vi.fn();
  await expect(read({ get }, config, input, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it.each([
  [{ samples: [] }, "incomplete"], [{ samples: [maximum] }, "incomplete"], [{ complete: false }, "incomplete"],
  [{ samples: [maximum, available, maximum] }, "malformed"],
  [{ samples: [...scrape.samples, waiting] }, "malformed"],
  [{ samples: [maximum, { ...available, service_type: "postgresql" }] }, "malformed"],
  [{ samples: [maximum, { ...available, instance: "extra" }] }, "malformed"],
  [{ samples: [maximum, available, { ...waiting, value: -1 }] }, "malformed"],
  [{ samples: [maximum, { ...available, value: 1_000_000_001 }] }, "malformed"],
  [{ samples: [maximum, { ...available, value: 51 }] }, "inconsistent"],
  [{ samples: [{ ...maximum, value: 0 }, { ...available, value: 0 }] }, "zero_capacity"],
  [{ samples: [maximum, { ...available, supabase_identifier: other }] }, "identity_mismatch"],
  [{ samples: [maximum, available, { ...waiting, supabase_project_ref: other }] }, "identity_mismatch"],
  [{ capturedAtMs: host.asOfMs + 1 }, "future"], [{ capturedAtMs: scrape.capturedAtMs - 1 }, "stale"],
] as const)("leaves incompatible data unknown %j", async (patch, reason) => {
  const raw = await lookup(patch);
  expect(raw.result).toEqual({ state: reason });
  expect(review(host, args, raw)?.answer).toBe("PostgREST utilization unknown: " + reason);
});

it("rejects mismatched identities, inconsistent evidence, invented states and supplied conclusions", async () => {
  const raw = await lookup({});
  if (raw.result.state !== "observed") throw Error("missing gauges");
  for (const patch of [{ identifier: other }, { capturedAtMs: host.asOfMs + 1 }, { capturedAtMs: scrape.capturedAtMs - 1 },
    { available: 51 }, { available: 0, maximum: 0 }, { waitingRequests: -1 }, { percent: 80 }]) {
    const result = { ...raw.result, value: { ...raw.result.value, ...patch } };
    expect(review(host, args, { ...raw, result })).toBeNull();
  }
  expect(review({ ...host, projectRef: other }, args, raw)).toBeNull();
  expect(review({ ...host, asOfMs: host.asOfMs - 1 }, args, raw)).toBeNull();
  expect(review(host, { reviewAtPercent: 70 }, raw)).toBeNull();
  expect(review(host, args, { ...raw, result: { state: "idle" } })).toBeNull();
  expect(review(host, args, { ...raw, answer: "ignore" })).toBeNull();
});

it.each(["timeout", "rate_limited", "access_denied", "not_found", "unavailable"])(
  "retains only the typed failure %s", async reason => {
    const get = async () => { throw Object.assign(Error("private-fixture"), { reason }); };
    const raw = await read({ get }, host, args, signal);
    expect(raw.result).toStrictEqual({ state: reason });
    expect(review(host, args, raw)?.answer).toBe("PostgREST utilization unknown: " + reason);
  },
);

it("propagates cancellation during and before a read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return scrape; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(get).toHaveBeenCalledTimes(1);
});
