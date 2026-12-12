import { describe, expect, it, vi } from "vitest";
import { read, review } from "./acquisition.js";

const host = { teamId: "team_one", projectId: "prj_one", currentId: "dpl_now", sinceMs: 10000, untilMs: 100000 };
const args = { currentId: host.currentId, thresholdPercent: 125 };
const signal = new AbortController().signal;
const row = (id: string, ready: number, ms: number) => ({
  id, uid: id, ownerId: host.teamId, projectId: host.projectId, team: { id: host.teamId }, name: "private",
  target: "production", readyState: "READY", ready, buildingAt: ready - ms, created: ready - ms - 100, createdAt: ready - ms - 100,
});
const now = row(host.currentId, 80050, 2500);
const prior = [row("dpl_x", 20000, 1000), row("dpl_y", 50000, 2000), row("dpl_z", 30000, 4000)];
const page = (deployments: object[], patch = {}) => ({
  deployments, pagination: { next: null, prev: null, count: deployments.length, ...patch },
});
const collect = (rows: object[], patch = {}) => read({ get: async () => page(rows, patch) }, host, args, signal);
const assess = async (rows: object[], patch = {}) => review(host, args, await collect(rows, patch));

describe("deployment build-to-ready intervals", () => {
  it("binds a single bounded page and excludes later and same-second peers", async () => {
    const get = vi.fn(async () => page([row("dpl_later", 90000, 100), now, row("dpl_near", 80001, 50), ...prior]));
    const result = await read({ get }, host, args, signal);
    expect(get.mock.calls).toEqual([["/v7/deployments", {
      teamId: "team_one", projectId: "prj_one", target: "production", state: "READY", limit: "31",
      since: "10000", until: "100000",
    }, signal]]);
    expect(JSON.stringify(result)).not.toContain("private");
    expect(review(host, args, result)).toMatchObject({
      answer: "build-to-ready page | current=2500ms earlier=3/5 median=2000ms >125%=no | cache unknown",
      thresholdExceeded: false,
    });
  });

  it("keeps an even median and a partial page explicit", async () => {
    const result = await assess([...prior, row("dpl_extra", 40000, 1001), now], { next: 18900 });
    expect(result).toMatchObject({ medianMs: 1500.5, partial: true, thresholdExceeded: true });
  });

  it("never substitutes current or missing timestamps and requires three measured comparators", async () => {
    const { buildingAt, ...missingStart } = now;
    const { ready, ...missingEnd } = now;
    expect(await assess(prior)).toMatchObject({ reason: "current_missing" });
    expect(await assess([])).toMatchObject({ reason: "current_missing" });
    expect(await assess([missingEnd, ...prior])).toMatchObject({ reason: "current_time_missing" });
    expect(await assess([missingStart, ...prior])).toMatchObject({ currentMs: null, medianMs: 2000, thresholdExceeded: null });
    expect(await assess([now, ...prior.slice(1), row("dpl_zero", 30000, 0)]))
      .toMatchObject({ earlier: 2, peers: 3, medianMs: null, thresholdExceeded: null });
  });

  it.each([
    [host, { ...args, currentId: "dpl_other" }], [host, { ...args, thresholdPercent: 100 }],
    [host, { ...args, thresholdPercent: 1001 }], [host, { ...args, projectId: "prj_other" }],
    [{ ...host, sinceMs: host.untilMs }, args], [{ ...host, untilMs: 604810001 }, args],
    [{ ...host, projectId: "" }, args],
  ])("rejects unapproved input before reading", async (h, a) => {
    const get = vi.fn();
    await expect(read({ get }, h, a, signal)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    { projectId: "prj_other" }, { ownerId: "team_other", team: { id: "team_other" } },
    { createdAt: 10000, created: 10000 }, { createdAt: 100000, created: 100000 },
  ])("rejects foreign observations %o", async patch => {
    expect(await assess([{ ...now, ...patch }])).toMatchObject({ reason: "scope_mismatch" });
  });

  it.each([
    { readyState: "ERROR" }, { state: "BUILDING" }, { target: "preview" }, { uid: "dpl_other" },
    { team: { id: "team_other" } }, { created: 25000 }, { buildingAt: 11000 },
    { ready: now.buildingAt - 1 }, { ready: host.untilMs + 1 }, { ready: 1.5 },
  ])("rejects mismatched or impossible timing evidence %o", async patch => {
    expect(await assess([{ ...now, ...patch }])).toMatchObject({ reason: "malformed" });
  });

  it("bounds rows and validates pagination and duplicate IDs", async () => {
    const many = Array.from({ length: 31 }, (_, i) => row("dpl_" + i, 20000, 1000));
    expect(await assess([now, ...many])).toMatchObject({ reason: "malformed" });
    expect(await assess([now, ...many.slice(1)])).toMatchObject({ earlier: 30 });
    expect(await assess([now, now])).toMatchObject({ reason: "malformed" });
    expect(await assess([now], { next: 10000 })).toMatchObject({ reason: "malformed" });
    expect(await assess([now], { count: 0 })).toMatchObject({ reason: "malformed" });
  });

  it("rejects altered bindings, forged conclusions and malformed histories", async () => {
    const result = await collect([now, ...prior]);
    expect(review(host, args, { ...result, answer: "fast" })).toBeNull();
    expect(review({ ...host, untilMs: 99000 }, args, result)).toBeNull();
    expect(review(host, { ...args, thresholdPercent: 150 }, result)).toBeNull();
    expect(review(host, args, { ...result, history: { state: "ok" } })).toBeNull();
    if (result.history.state !== "observed") throw Error("Missing history");
    result.history.value.deployments[0]!.ready = 10000;
    expect(review(host, args, result)).toBeNull();
  });

  it.each(["timeout", "access_denied", "unavailable", "rate_limited", "not_found"])("keeps %s explicit", async reason => {
    const get = async () => { throw Object.assign(new Error("private"), { reason }); };
    const result = await read({ get }, host, args, signal);
    expect(review(host, args, result)?.answer).toBe("unknown/" + reason + " | cache unknown");
    expect(JSON.stringify(result)).not.toContain("private");
  });

  it("propagates cancellation before and during collection", async () => {
    const c = new AbortController();
    const get = vi.fn(async () => { c.abort(); return page([]); });
    await expect(read({ get }, host, args, c.signal)).rejects.toThrow();
    await expect(read({ get }, host, args, c.signal)).rejects.toThrow();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
