import { describe, expect, it, vi } from "vitest";
import { read, review } from "./operations.js";

const host = { teamId: "team_shop", projectId: "prj_shop", untilMs: 100_000_000 };
const args = { lookbackHours: 2 };
const signal = new AbortController().signal;
const row = {
  id: "dpl_one", uid: "dpl_one", ownerId: host.teamId, team: { id: host.teamId },
  projectId: host.projectId, target: "production", readyState: "ERROR", state: "ERROR",
  created: 99_000_000, createdAt: 99_000_000, errorMessage: "private",
};
const pagination = { count: 1, next: null, prev: null };
const collect = (deployments: object[], meta: object = pagination) =>
  read({ get: async () => ({ deployments, pagination: meta }) }, host, args, signal);
const answer = async (rows: object[], meta?: object) => review(host, args, await collect(rows, meta))?.answer;

describe("production deployment attempts", () => {
  it("binds the sole read to the team, project and creation range and strips free text", async () => {
    const get = vi.fn(async () => ({ deployments: [row], pagination }));
    const result = await read({ get }, host, args, signal);
    expect(get.mock.calls).toEqual([["/v7/deployments", {
      teamId: "team_shop", projectId: "prj_shop", target: "production",
      limit: "40", since: "92800000", until: "100000000",
    }, signal]]);
    expect(JSON.stringify(result)).not.toContain("private");
    expect(review(host, args, result)).toMatchObject({
      answer: "COMPLETE/ERROR=1", count: 1, comparable: 1, failedIds: ["dpl_one"],
    });
  });

  it.each([
    [host, { ...args, teamId: "team_other" }], [host, { lookbackHours: 0 }], [host, { lookbackHours: 25 }],
    [host, { lookbackHours: 1.5 }], [{ ...host, untilMs: 50 }, args], [{ ...host, teamId: "" }, args],
  ])("rejects invalid policy or lookback before reading", async (h, a) => {
    const get = vi.fn();
    await expect(read({ get }, h, a, signal)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    { projectId: "prj_other" }, { ownerId: "team_other", team: { id: "team_other" } },
    { created: 92_800_000, createdAt: 92_800_000 }, { created: host.untilMs, createdAt: host.untilMs },
  ])("discards the entire page for a foreign attempt %o", async patch => {
    expect(await answer([{ ...row, ...patch }])).toBe("UNKNOWN/scope_mismatch");
  });

  it.each([
    { target: "preview" }, { uid: "dpl_other" }, { team: { id: "team_other" } },
    { created: 99_000_001 }, { state: "READY" }, { readyState: "NEW" }, { readyState: undefined },
  ])("rejects ambiguous or unsupported observations %o", async patch => {
    expect(await answer([{ ...row, ...patch }])).toBe("UNKNOWN/malformed");
  });

  it("distinguishes empty history, unread pages, invalid counts, cursors, duplicates and excess rows", async () => {
    expect(await answer([], { ...pagination, count: 0 })).toBe("COMPLETE/EMPTY");
    expect(await answer([row], { ...pagination, next: 98_000_000 })).toBe("PARTIAL/ERROR=1");
    expect(await answer([row], { ...pagination, prev: 99_000_000 })).toBe("PARTIAL/ERROR=1");
    expect(await answer([row], { ...pagination, next: 1 })).toBe("UNKNOWN/malformed");
    expect(await answer([row], { count: 1 })).toBe("UNKNOWN/malformed");
    expect(await answer([])).toBe("UNKNOWN/malformed");
    expect(await answer([row, row], { ...pagination, count: 2 })).toBe("UNKNOWN/malformed");
    const many = Array.from({ length: 41 }, (_, i) => ({ ...row, id: "dpl_" + i, uid: "dpl_" + i }));
    expect(await answer(many, { ...pagination, count: 41 })).toBe("UNKNOWN/malformed");
    expect(await answer(many.slice(1), { ...pagination, count: 40 })).toBe("COMPLETE/ERROR=40");
  });

  it("keeps canceled, blocked, deleted and pending attempts outside the denominator", async () => {
    const rows = ["QUEUED", "READY", "ERROR", "BLOCKED", "DELETED", "BUILDING", "INITIALIZING", "CANCELED"]
      .map(state => ({ ...row, state, readyState: state, id: "dpl_" + state, uid: "dpl_" + state }));
    expect(review(host, args, await collect(rows, { ...pagination, count: 8 }))).toMatchObject({
      comparable: 2, count: 8, failedIds: ["dpl_ERROR"],
      answer: "COMPLETE/ERROR=1, READY=1, CANCELED=1, BLOCKED=1, BUILDING=1, INITIALIZING=1, QUEUED=1, DELETED=1",
    });
  });

  it("rejects injected conclusions, altered bindings and tampered rows during review", async () => {
    const data = await collect([row]);
    expect(review(host, args, { ...data, answer: "healthy" })).toBeNull();
    expect(review(host, { lookbackHours: 3 }, data)).toBeNull();
    expect(review({ ...host, untilMs: host.untilMs + 1 }, args, data)).toBeNull();
    expect(review({ ...host, teamId: "team_other" }, args, data)).toBeNull();
    expect(review({ ...host, projectId: "prj_other" }, args, data)).toBeNull();
    if (data.history.state !== "observed") throw Error("missing page");
    const page = data.history.value;
    page.pagination.count++;
    expect(review(host, args, data)).toBeNull();
    page.pagination.count--;
    page.deployments[0]!.ownerId = "team_other";
    expect(review(host, args, data)).toBeNull();
  });

  it.each(["rate_limited", "timeout", "access_denied", "not_found", "unavailable"])("retains %s without details", async reason => {
    const get = async () => { throw Object.assign(new Error("private"), { reason }); };
    const result = await read({ get }, host, args, signal);
    expect(review(host, args, result)?.answer).toBe("UNKNOWN/" + reason);
    expect(JSON.stringify(result)).not.toContain("private");
  });

  it("honors cancellation both before and during collection", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return { deployments: [row], pagination }; });
    await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
    await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
