import { describe, expect, it, vi } from "vitest";
import { read, review } from "./operations.js";

const id = "062e095c-5489-4649-931c-315765d76d9f";
const other = "062e095c-5489-4649-931c-315765d76d90";
const host = { functionArn: "arn:aws:lambda:us-west-2:123456789012:function:jobs:prod", allowedMappingId: id };
const args = { mappingId: id };
const signal = new AbortController().signal;
const row = {
  UUID: id, FunctionArn: host.functionArn, State: "Enabled", BatchSize: 10_000,
  EventSourceMappingArn: "arn:aws:lambda:us-west-2:123456789012:event-source-mapping:" + id,
  LastProcessingResult: "PROBLEM: private detail", LastModified: 1735819200,
  FilterCriteria: { Filters: [{ Pattern: "private" }] },
};
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);

describe("single Lambda mapping read", () => {
  it("keeps mapping state independent from the last attempt and drops private fields and configuration dates", async () => {
    const get = vi.fn(async () => row);
    const raw = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledExactlyOnceWith("GetEventSourceMapping", { UUID: id }, signal);
    expect(raw).toStrictEqual({
      ...args, functionArn: host.functionArn,
      observation: { state: "observed", mappingState: "Enabled", lastAttempt: "PROBLEM", batchSize: 10_000 },
    });
    expect(review(host, args, raw)?.answer).toBe("Mapping Enabled, last attempt PROBLEM, batch size 10000");
  });

  it("rejects caller overrides and UUIDs outside policy before a lookup", async () => {
    const get = vi.fn(async () => row);
    for (const input of [{ mappingId: other }, { mappingId: "bad" }, { ...args, functionArn: host.functionArn }]) {
      await expect(read({ get }, host, input, signal)).rejects.toThrow();
    }
    await expect(read({ get }, { ...host, functionArn: "jobs" }, args, signal)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    { UUID: other }, { FunctionArn: host.functionArn.replace(":prod", ":stage") },
    { EventSourceMappingArn: row.EventSourceMappingArn.replace("us-west-2", "us-east-1") },
  ])("drops mismatched rows %j", async patch => {
    expect((await collect({ ...row, ...patch })).observation).toEqual({ state: "scope_mismatch" });
  });

  it.each([null, {}, { ...row, BatchSize: 0 }, { ...row, BatchSize: 10_001 },
    { ...row, LastProcessingResult: "x".repeat(1025) }, { ...row, UUID: undefined }])(
    "rejects invalid mapping data %#", async value => {
      expect((await collect(value)).observation).toEqual({ state: "malformed" });
    });

  it("preserves known state or last result independently of missing and unrecognized fields", async () => {
    for (const [patch, answer] of [
      [{ State: "Disabled", LastProcessingResult: "OK" }, "Mapping Disabled, last attempt OK, batch size 10000"],
      [{ State: "other", LastProcessingResult: "No records processed" },
        "Mapping unknown, last attempt No records processed, batch size 10000"],
      [{ LastProcessingResult: "OK private" }, "Mapping Enabled, last attempt unknown, batch size 10000"],
      [{ State: undefined, LastProcessingResult: null, BatchSize: undefined },
        "Mapping unknown, last attempt unknown, batch size unknown"],
    ] as const) {
      const result = review(host, args, await collect({ ...row, ...patch }));
      expect(result?.answer).toBe(answer);
      expect(JSON.stringify(result)).not.toContain("private");
    }
  });

  it.each(["access_denied", "rate_limited", "not_found", "timeout", "unavailable"])(
    "preserves typed %s without leaking the upstream message", async reason => {
      const get = async () => { throw Object.assign(new Error("private"), { reason }); };
      const raw = await read({ get }, host, args, signal);
      expect(raw.observation).toEqual({ state: reason });
      expect(review(host, args, raw)?.answer).toBe(`Mapping unavailable (${reason})`);
    });

  it("rejects invalid bindings and injected conclusions at review", async () => {
    const raw = await collect(row);
    for (const patch of [{ mappingId: other }, { functionArn: host.functionArn + "2" }, { answer: "OK" },
      { observation: { ...raw.observation, batchSize: 0 } }, { observation: { ...raw.observation, lastAttempt: "private" } }]) {
      expect(review(host, args, { ...raw, ...patch })).toBeNull();
    }
    expect(review({ ...host, allowedMappingId: other }, args, raw)).toBeNull();
    expect(review(host, { mappingId: other }, raw)).toBeNull();
    expect(review(null, args, raw)).toBeNull();
    expect(review(host, {}, raw)).toBeNull();
  });

  it("propagates cancellation before and during the read", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return row; });
    await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    expect(get).not.toHaveBeenCalled();
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledOnce();
  });
});
