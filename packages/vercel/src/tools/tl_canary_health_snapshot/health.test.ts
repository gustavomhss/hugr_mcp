import { describe, expect, it, vi } from "vitest";
import { read, review } from "./health.js";

const args = { canaryId: "dpl_canary", baselineId: "dpl_baseline" };
const host = { teamId: "team_one", projectId: "prj_one", ...args, checkIds: ["pay", "cart"] };
const signal = new AbortController().signal;
const run = {
  id: "one", checkId: "pay", deploymentId: args.canaryId, ownerId: host.teamId, projectId: host.projectId,
  status: "completed", conclusion: "failed", name: "private", output: { details: "private" },
};
const base = { ...run, deploymentId: args.baselineId, id: "two", conclusion: "succeeded" };
const collect = (canary: unknown, baseline: unknown = { runs: [base] }) =>
  read({ get: vi.fn().mockResolvedValueOnce(canary).mockResolvedValueOnce(baseline) }, host, args, signal);
const assess = async (runs: object[]) => review(host, args, await collect({ runs }));

describe("canary check comparisons", () => {
  it("joins by selected check ID, preserving both directions and stripping unrelated fields and runs", async () => {
    const get = vi.fn().mockResolvedValueOnce({ runs: [
      { ...run, id: "unselected", checkId: "optional" }, { ...run, id: "anon", checkId: undefined },
      { ...run, id: "cart1", checkId: "cart", conclusion: "succeeded" }, run,
    ] }).mockResolvedValueOnce({ runs: [base, { ...base, id: "cart2", checkId: "cart", conclusion: "failed" }] });
    const evidence = await read({ get }, host, args, signal);
    expect(get.mock.calls).toEqual([
      ["/v2/deployments/dpl_canary/check-runs", { teamId: "team_one" }, signal],
      ["/v2/deployments/dpl_baseline/check-runs", { teamId: "team_one" }, signal],
    ]);
    expect(JSON.stringify(evidence)).not.toMatch(/private|unselected|anon/);
    expect(review(host, args, evidence)).toMatchObject({
      answer: "CANARY passed=1 failed=1 gaps=0 / PAIRED 2/2 pass-to-fail=1 fail-to-pass=1",
      passToFail: ["pay"], failToPass: ["cart"],
    });
  });

  it.each([
    [host, { ...args, baselineId: "dpl_other" }], [host, { ...args, canaryId: "dpl_other" }],
    [host, { ...args, teamId: "team_other" }], [{ ...host, checkIds: ["pay", "pay"] }, args],
    [{ ...host, checkIds: [] }, args], [{ ...host, checkIds: Array.from({ length: 41 }, (_, i) => "x" + i) }, args],
    [{ ...host, projectId: "" }, args], [{ ...host, canaryId: "dpl_../" }, { ...args, canaryId: "dpl_../" }],
    [{ ...host, baselineId: args.canaryId }, { ...args, baselineId: args.canaryId }],
  ])("rejects invalid policy or request before reading", async (h, a) => {
    const get = vi.fn();
    await expect(read({ get }, h, a, signal)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });

  it.each([{ ownerId: "team_other" }, { projectId: "prj_other" }, { deploymentId: "dpl_other" }])(
    "checks scope before excluding unselected runs %o", async patch => {
      expect((await assess([run, { ...run, id: "other", checkId: "extra", ...patch }]))?.answer)
        .toBe("UNKNOWN/canary:scope_mismatch");
    });

  it("distinguishes ambiguous attempts from duplicate IDs and keeps known failures", async () => {
    const rerun = { ...run, id: "rerun", conclusion: "succeeded" };
    expect(await assess([run, rerun])).toEqual(await assess([rerun, run]));
    expect(await assess([run, rerun])).toMatchObject({
      answer: "CANARY passed=0 failed=1 gaps=2 / PAIRED 0/2 pass-to-fail=0 fail-to-pass=0",
      checks: [{ canary: { result: "multiple", failures: ["one"] } }, { canary: { result: "missing" } }],
    });
    expect((await assess([run, run]))?.answer).toBe("UNKNOWN/canary:malformed");
    expect((await assess([{ ...run, id: base.id }]))?.answer).toBe("UNKNOWN/canary:malformed");
  });

  it.each([
    { status: "running", conclusion: undefined }, { status: "queued", conclusion: undefined },
    { conclusion: undefined }, { conclusion: "neutral" }, { conclusion: "timeout" },
    { conclusion: "skipped" }, { conclusion: "canceled" },
    { conclusion: "succeeded", taskSummary: { failed: 1, pending: 0, succeeded: 0, total: 1 } },
  ])("keeps unresolved checks outside the paired denominator %o", async patch => {
    expect((await assess([{ ...run, ...patch }]))?.answer)
      .toBe("CANARY passed=0 failed=0 gaps=2 / PAIRED 0/2 pass-to-fail=0 fail-to-pass=0");
  });

  it("rejects paged results, unsupported states, missing identity, contradictory status and excess rows", async () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ ...run, id: "r" + i }));
    expect((await assess(rows))?.answer).toContain("failed=1");
    for (const page of [{ runs: [run], next: 10 }, { runs: [...rows, run] }, { runs: [{ ...run, status: "new" }] },
      { runs: [{ ...run, projectId: undefined }] }, { runs: [{ ...run, status: "running" }] }]) {
      expect(review(host, args, await collect(page))?.answer).toBe("UNKNOWN/canary:malformed");
    }
  });

  it.each(["timeout", "rate_limited", "access_denied", "unavailable", "not_found"])(
    "preserves the canary failure with unavailable baseline %s", async reason => {
      const get = vi.fn().mockResolvedValueOnce({ runs: [run] }).mockRejectedValueOnce(Object.assign(Error("private"), { reason }));
      const result = await read({ get }, host, args, signal);
      expect(JSON.stringify(result)).not.toContain("private");
      expect(review(host, args, result)?.answer).toBe("CANARY passed=0 failed=1 gaps=1 / UNKNOWN/baseline:" + reason);
    });

  it("revalidates policy, evidence, mode and row bindings", async () => {
    const e = await collect({ runs: [run] });
    expect(review(host, args, { ...e, answer: "yes" })).toBeNull();
    expect(review(host, { ...args, canaryId: args.baselineId }, e)).toBeNull();
    expect(review({ ...host, checkIds: ["pay"] }, args, e)).toBeNull();
    expect(review(host, args, { ...e, scope: { ...host, teamId: "team_other" } })).toBeNull();
    if (e.canary.state !== "observed") throw Error("missing canary");
    for (const patch of [{ checkId: "other" }, { status: "new" }, { conclusion: "new" }, { id: base.id },
      { deploymentId: args.baselineId }, { ownerId: "team_other" }, { extra: "private" }]) {
      const canary = { state: "observed", runs: [{ ...e.canary.runs[0], ...patch }] };
      expect(review(host, args, { ...e, canary })).toBeNull();
    }
  });

  it("stops between reads and rejects pre-aborted requests", async () => {
    const abort = new AbortController();
    const get = vi.fn(async () => { abort.abort(); return { runs: [run] }; });
    await expect(read({ get }, host, args, abort.signal)).rejects.toThrow();
    await expect(read({ get }, host, args, abort.signal)).rejects.toThrow();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
