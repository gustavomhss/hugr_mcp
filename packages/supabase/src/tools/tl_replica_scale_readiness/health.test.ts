import { expect, it, vi } from "vitest";
import { read, review } from "./health.js";

const host = { projectRef: "abcdefghijklmnopqrst", reserve: 10, asOfMs: 1_780_000_000_000 };
const other = "tsrqponmlkjihgfedcba";
const args = { additional: 13 };
const labels = {
  supabase_project_ref: host.projectRef, supabase_identifier: host.projectRef,
  service_type: "postgresql", server: "localhost:5432",
};
const limit = { ...labels, metric: "max_connections_connection_count", value: 100 };
const used = { ...labels, metric: "pg_stat_database_num_backends", value: 79 };
const scrape = {
  complete: true, capturedAtMs: host.asOfMs - 120_000, samples: [limit, used], debug: "private-fixture",
};
const signal = new AbortController().signal;
const lookup = (patch: object) => read({ get: async () => ({ ...scrape, ...patch }) }, host, args, signal);

it("binds both gauges at the freshness boundary and accounts for the host reserve", async () => {
  const get = vi.fn(async () => scrape);
  const raw = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith("/v1/projects/abcdefghijklmnopqrst/analytics/endpoints/metrics", {}, signal);
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)).toMatchObject({
    answer: "exceeds_budget:projected=92:budget=90:remaining=-2",
    observed: 79, maximum: 100, capturedAtMs: scrape.capturedAtMs, remaining: -2,
  });
});

it("retains measured zeros and treats equality as within budget", async () => {
  const get = async () => ({ ...scrape, samples: [{ ...used, value: 0 }, { ...limit, value: 10 }] });
  const target = { additional: 0 };
  const raw = await read({ get }, host, target, signal);
  expect(review(host, target, raw)?.answer).toBe("within_budget:projected=0:budget=0:remaining=0");
});

it.each([
  [{ ...host, projectRef: "../other" }, args], [{ ...host, reserve: -1 }, args],
  [{ ...host, asOfMs: 1 }, args], [host, { ...args, projectRef: other }],
  [host, { ...args, reserve: 0 }], [host, { additional: 0.5 }], [host, { additional: 1_000_000_001 }],
])("rejects bad policy or input before any read", async (config, input) => {
  const get = vi.fn();
  await expect(read({ get }, config, input, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it.each([
  [{ samples: [] }, "incomplete"], [{ samples: [used, used] }, "incomplete"],
  [{ complete: false }, "incomplete"], [{ samples: [used, limit, used] }, "malformed"],
  [{ samples: [used, { ...limit, supabase_identifier: "replica" }] }, "identity_mismatch"],
  [{ samples: [{ ...used, supabase_project_ref: other }, limit] }, "identity_mismatch"],
  [{ samples: [used, { ...limit, server: "another:5432" }] }, "malformed"],
  [{ samples: [used, { ...limit, value: 25 }] }, "inconsistent"],
  [{ samples: [{ ...used, value: 0 }, { ...limit, value: 9 }] }, "inconsistent"],
  [{ samples: [{ ...used, value: -1 }, limit] }, "malformed"],
  [{ samples: [{ ...used, metric: "new" }, limit] }, "malformed"],
  [{ capturedAtMs: host.asOfMs + 1 }, "future"], [{ capturedAtMs: scrape.capturedAtMs - 1 }, "stale"],
] as const)("does not score incompatible scrapes %j", async (patch, reason) => {
  const raw = await lookup(patch);
  expect(raw.result).toStrictEqual({ state: reason });
  expect(review(host, args, raw)?.answer).toBe("unknown:" + reason);
});

it("rejects altered bindings, gauges, conclusions and states", async () => {
  const raw = await lookup({});
  if (raw.result.state !== "observed") throw Error("missing gauges");
  for (const patch of [{ identifier: other }, { capturedAtMs: 1 }, { capturedAtMs: host.asOfMs + 1 },
    { observed: 101 }, { remaining: 42 }]) {
    const result = { ...raw.result, value: { ...raw.result.value, ...patch } };
    expect(review(host, args, { ...raw, result })).toBeNull();
  }
  for (const patch of [{ reserve: 0 }, { projectRef: other }, { asOfMs: host.asOfMs + 1 }]) {
    expect(review({ ...host, ...patch }, args, raw)).toBeNull();
  }
  expect(review(host, { additional: 12 }, raw)).toBeNull();
  expect(review(host, args, { ...raw, answer: "ok" })).toBeNull();
  expect(review(host, args, { ...raw, result: { state: "ready" } })).toBeNull();
});

it.each(["access_denied", "rate_limited", "not_found", "timeout", "unavailable"])(
  "retains %s without upstream details", async reason => {
    const get = async () => { throw Object.assign(Error("private"), { reason }); };
    const raw = await read({ get }, host, args, signal);
    expect(raw.result).toStrictEqual({ state: reason });
    expect(review(host, args, raw)?.answer).toBe("unknown:" + reason);
  },
);

it("propagates cancellation during and before reads", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return scrape; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(get).toHaveBeenCalledTimes(1);
});
