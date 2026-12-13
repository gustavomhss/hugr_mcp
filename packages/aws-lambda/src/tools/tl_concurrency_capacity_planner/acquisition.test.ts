import { describe, expect, it, vi } from "vitest";
import { read, review } from "./acquisition.js";

const host = { functionArn: "arn:aws:lambda:us-west-2:123456789012:function:queue-worker" };
const args = { functionName: "queue-worker", demand: 15 };
const signal = new AbortController().signal;
const collect = (result: unknown) => read({ get: async () => result }, host, args, signal);

describe("scoped reserved concurrency against supplied demand", () => {
  it("uses one exact ARN, strips extra fields and computes the signed difference at review", async () => {
    const get = vi.fn(async () => ({
      ReservedConcurrentExecutions: 11, note: "private", LastModified: "2024-01-01", difference: 50,
    }));
    const raw = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledExactlyOnceWith("GetFunctionConcurrency", { FunctionName: host.functionArn }, signal);
    expect(raw).toStrictEqual({ ...host, demand: 15, observation: { state: "observed", reserved: 11 } });
    expect(review(host, args, raw)).toStrictEqual({
      ...raw, difference: -4, answer: "Reserved concurrency 11 is 4 below supplied demand 15. Live usage unknown.",
    });
  });

  it.each([[0, -15], [15, 0], [16, 1], [1_000_000_000, 999_999_985]])(
    "retains explicit reservation %i", async (reserved, difference) => {
      const raw = await collect({ ReservedConcurrentExecutions: reserved });
      expect(review(host, args, raw)?.difference).toBe(difference);
    });

  it("distinguishes omission from zero and read failure", async () => {
    const raw = await collect({});
    expect(review(host, args, raw)).toMatchObject({
      observation: { state: "observed", reserved: null }, difference: null,
      answer: "Reservation unknown (value omitted). Live usage unknown.",
    });
  });

  it("rejects unsupported policy, overrides and out-of-scope names before reading", async () => {
    const get = vi.fn(async () => ({}));
    for (const input of [{ ...args, ...host }, { ...args, functionName: "worker" }, { ...args, demand: -1 },
      { ...args, demand: 1.1 }, { ...args, demand: 1_000_000_001 }, { ...args, demand: "12" }]) {
      await expect(read({ get }, host, input, signal)).rejects.toThrow();
    }
    for (const functionArn of ["queue-worker", host.functionArn + ":prod", host.functionArn.replace("123456789012", "*")]) {
      await expect(read({ get }, { functionArn }, args, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it.each([null, [], { FunctionArn: host.functionArn + "-other", ReservedConcurrentExecutions: 12 },
    ...[-1, 0.1, "2", 1_000_000_001, null].map(ReservedConcurrentExecutions => ({ ReservedConcurrentExecutions }))])(
    "rejects malformed responses %#", async result => {
      const raw = await collect(result);
      expect(raw.observation).toEqual({ state: "malformed" });
      expect(review(host, args, raw)?.difference).toBeNull();
    });

  it.each(["timeout", "not_found", "rate_limited", "access_denied", "unavailable"])(
    "retains only the typed reason for %s", async reason => {
      const get = async () => { throw Object.assign(new Error("private"), { reason }); };
      const raw = await read({ get }, host, args, signal);
      expect(raw.observation).toStrictEqual({ state: reason });
      expect(review(host, args, raw)?.answer).toBe(`Reservation unavailable (${reason}). Live usage unknown.`);
    });

  it("rejects cross-account, cross-request or forged evidence", async () => {
    const raw = await collect({ ReservedConcurrentExecutions: 15 });
    expect(review({ functionArn: host.functionArn.replace("123456789012", "000000000000") }, args, raw)).toBeNull();
    expect(review(host, { ...args, demand: 14 }, raw)).toBeNull();
    expect(review(host, { ...args, functionName: "other" }, raw)).toBeNull();
    expect(review({ ...host, demand: 15 }, args, raw)).toBeNull();
    for (const patch of [{ difference: 1 }, { functionArn: host.functionArn + "-other" }, { demand: 10 },
      { observation: { state: "ok" } }, { observation: { state: "timeout", reserved: 0 } },
      { observation: { ...raw.observation, reserved: -1 } }, { observation: { ...raw.observation, answer: "ok" } }]) {
      expect(review(host, args, { ...raw, ...patch })).toBeNull();
    }
  });

  it("propagates cancellation before and during the read", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return {}; });
    await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    expect(get).not.toHaveBeenCalled();
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledOnce();
  });
});
