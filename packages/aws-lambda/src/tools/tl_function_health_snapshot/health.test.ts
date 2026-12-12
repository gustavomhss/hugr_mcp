import { describe, expect, it, vi } from "vitest";
import { read, review } from "./health.js";

const host = { functionArn: "arn:aws:lambda:us-east-1:123456789012:function:jobs" };
const args = { functionName: "jobs" };
const signal = new AbortController().signal;
const row = {
  FunctionArn: host.functionArn + ":prod", Status: "FAILED", StatusReason: "private",
  RequestedProvisionedConcurrentExecutions: 6, AllocatedProvisionedConcurrentExecutions: 0,
  AvailableProvisionedConcurrentExecutions: 2, LastModified: "2025-01-02T03:04:05Z",
};
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);

describe("Lambda provisioned allocation comparison", () => {
  it("compares each pair separately and drops private fields, edit dates and available capacity", async () => {
    const get = vi.fn(async () => ({ NextMarker: "private", ProvisionedConcurrencyConfigs: [
      row, { ...row, FunctionArn: host.functionArn + ":12", Status: "IN_PROGRESS",
        AllocatedProvisionedConcurrentExecutions: 12 },
      { ...row, FunctionArn: host.functionArn + ":staging", Status: "READY",
        AllocatedProvisionedConcurrentExecutions: 6 },
      { FunctionArn: host.functionArn + ":dev", AllocatedProvisionedConcurrentExecutions: 2 },
    ] }));
    const raw = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledExactlyOnceWith("ListProvisionedConcurrencyConfigs",
      { FunctionName: host.functionArn, MaxItems: "32" }, signal);
    expect(raw).toStrictEqual({ ...host, observation: { state: "observed", more: true, rows: [
      { qualifier: "prod", requested: 6, allocated: 0, status: "FAILED" },
      { qualifier: "12", requested: 6, allocated: 12, status: "IN_PROGRESS" },
      { qualifier: "staging", requested: 6, allocated: 6, status: "READY" },
      { qualifier: "dev", requested: null, allocated: 2, status: null },
    ] } });
    expect(review(host, args, raw)).toMatchObject({
      answer: "First page only: 1 matched, 1 below, 1 above, 1 unknown",
      rows: [{ difference: -6 }, { difference: 6 }, { difference: 0 }, { difference: null }],
    });
  });

  it("rejects invalid policy, overrides and different functions before reading", async () => {
    const get = vi.fn(async () => ({}));
    for (const input of [{ functionName: "obs" }, { functionName: "jobs:prod" }, { ...args, ...host }]) {
      await expect(read({ get }, host, input, signal)).rejects.toThrow();
    }
    for (const functionArn of ["jobs", host.functionArn + ":prod", "arn:aws:lambda:us-east-1:*:function:jobs"]) {
      await expect(read({ get }, { functionArn }, args, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it.each([["jobs", "jobs-other"], ["us-east-1", "us-east-2"], ["123456789012", "000000000000"]])(
    "discards mixed scopes with a different %s", async (from, to) => {
      const FunctionArn = row.FunctionArn.replace(from, to);
      expect((await collect({ ProvisionedConcurrencyConfigs: [row, { ...row, FunctionArn }] })).observation)
        .toEqual({ state: "scope_mismatch" });
    });

  it.each([
    {}, { ProvisionedConcurrencyConfigs: [], NextMarker: "" }, { ProvisionedConcurrencyConfigs: [row, row] },
    ...[{ FunctionArn: undefined }, { FunctionArn: row.FunctionArn + ":extra" }, { Status: "OK" },
      { RequestedProvisionedConcurrentExecutions: 0 }, { AllocatedProvisionedConcurrentExecutions: -1 },
      { AllocatedProvisionedConcurrentExecutions: 0.5 }, { RequestedProvisionedConcurrentExecutions: 1_000_000_001 }]
      .map(patch => ({ ProvisionedConcurrencyConfigs: [{ ...row, ...patch }] })),
  ])("rejects malformed or ambiguous pages %#", async value => {
    expect((await collect(value)).observation).toEqual({ state: "malformed" });
  });

  it("bounds page size and does not treat missing counts or empty pages as matches", async () => {
    const rows = Array.from({ length: 33 }, (_, i) => ({ FunctionArn: host.functionArn + ":" + (i + 1) }));
    expect((await collect({ ProvisionedConcurrencyConfigs: rows })).observation).toEqual({ state: "malformed" });
    const page = await collect({ ProvisionedConcurrencyConfigs: rows.slice(0, 32) });
    expect(review(host, args, page)?.answer).toBe("Listed allocations: 0 matched, 0 below, 0 above, 32 unknown");
    const empty = { ProvisionedConcurrencyConfigs: [] };
    expect(review(host, args, await collect(empty))?.answer).toBe("No allocation configurations listed");
    expect(review(host, args, await collect({ ...empty, NextMarker: "private" }))?.answer)
      .toBe("No allocation configurations on first page, more pages remain");
  });

  it.each(["timeout", "not_found", "access_denied", "rate_limited", "unavailable"])(
    "preserves %s without exception details", async reason => {
      const get = async () => { throw Object.assign(new Error("private"), { reason }); };
      const raw = await read({ get }, host, args, signal);
      expect(raw.observation).toStrictEqual({ state: reason });
      expect(review(host, args, raw)?.answer).toBe(`Allocation comparison unavailable (${reason})`);
    });

  it("rejects forged scope, duplicated rows, invalid status and injected conclusions at review", async () => {
    const raw = await collect({ ProvisionedConcurrencyConfigs: [row] });
    const obs = raw.observation;
    if (obs.state !== "observed") throw Error("expected observed page");
    const first = obs.rows[0]!;
    expect(review({ functionArn: host.functionArn.replace("east", "west") }, args, raw)).toBeNull();
    expect(review(host, { functionName: "other" }, raw)).toBeNull();
    expect(review(host, args, { ...raw, answer: "matched" })).toBeNull();
    for (const rows of [[first, first], [{ ...first, status: "OK" }], [{ ...first, difference: 0 }],
      [{ ...first, qualifier: "other:prod" }], [{ ...first, requested: 0 }]]) {
      expect(review(host, args, { ...host, observation: { ...obs, rows } })).toBeNull();
    }
  });

  it("propagates cancellation before and during a read", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return { ProvisionedConcurrencyConfigs: [] }; });
    await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    expect(get).not.toHaveBeenCalled();
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledOnce();
  });
});
