import { describe, expect, it, vi } from "vitest";
import { read, review } from "./scope.js";

const args = { baselineAt: 100, currentAt: 200 };
const binding = { scopeAlias: "ui_b", target: "development" };
const host = { ...binding, ...args };
const signal = new AbortController().signal;
const p = "present", a = "confirmed_absent";
const before = { ...binding, at: 100, presence: { u1: p, u2: a, u3: a, u4: p }, label: "private-fixture" };
const after = { ...binding, at: 200, presence: { u1: a, u2: p, u3: a, u4: p } };
const collect = (baseline: unknown, current: unknown) =>
  read({ get: vi.fn().mockResolvedValueOnce(baseline).mockResolvedValueOnce(current) }, host, args, signal);

describe("local UI presence fixtures", () => {
  it("reads the precise ordered pair and partitions known transitions", async () => {
    const get = vi.fn().mockResolvedValueOnce(before).mockResolvedValueOnce(after);
    const result = await read({ get }, host, args, signal);
    expect(get.mock.calls).toEqual([
      ["fixture:ui-presence", { ...binding, at: "100" }, signal],
      ["fixture:ui-presence", { ...binding, at: "200" }, signal],
    ]);
    expect(JSON.stringify(result)).not.toContain("private-fixture");
    expect(review(host, args, result)).toMatchObject({
      answer: "UI fixtures only | paired=4/4 added=1 removed=1 current absent=2/4",
      counts: { newMismatch: 1, newMatch: 1, sustainedMatch: 1, persistentMismatch: 1 },
    });
  });

  it("keeps known one-sided absences outside the paired denominator", async () => {
    const result = await collect({ ...before, presence: { u1: "unknown", u2: a } },
      { ...after, presence: { u1: a, u2: p, u3: a } });
    expect(review(host, args, result)).toMatchObject({
      answer: "UI fixtures only | paired=1/4 added=1 removed=0 current absent=2/3",
      counts: { incomplete: 3, baselineComparable: 1, currentComparable: 3 },
    });
    expect(review(host, args, await collect(before, { ...after, presence: {} }))?.answer)
      .toBe("UI fixtures only | paired=0/4 changes unknown current absent=unknown");
  });

  it.each([
    [host, { ...args, target: "preview" }], [host, { ...args, baselineAt: 10 }],
    [{ ...host, scopeAlias: "other" }, args], [{ ...host, target: "other" }, args],
    ...[0, 1.5, 200, 201].map(baselineAt => [{ ...host, baselineAt }, { ...args, baselineAt }]),
    [{ ...host, currentAt: 4102444801 }, { ...args, currentAt: 4102444801 }],
  ])("rejects invalid bindings before reading", async (h, a) => {
    const get = vi.fn();
    await expect(read({ get }, h, a, signal)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });

  it.each([{ at: 200 }, { scopeAlias: "ui_a" }, { target: "preview" }])("isolates a wrong baseline %o", async patch => {
    const result = await collect({ ...before, ...patch }, after);
    expect(review(host, args, result)?.answer)
      .toBe("UI fixtures only | paired=0/4 changes unknown current absent=2/4 baseline=scope_mismatch");
  });

  it.each([
    { presence: { u5: p } }, { presence: { u1: "absent" } }, { presence: { u2: true } },
    { presence: null }, { extra: true }, { at: 0 },
  ])("rejects unsupported manifest fields %o", async patch => {
    const result = await collect(before, { ...after, ...patch });
    expect(result.current).toEqual({ state: "malformed" });
    expect(review(host, args, result)?.answer).toContain("current absent=unknown");
  });

  it("rechecks timestamps, scope and strict evidence structure", async () => {
    const result = await collect(before, after);
    expect(review({ ...host, target: "preview" }, args, result)).toBeNull();
    expect(review(host, { ...args, currentAt: 201 }, result)).toBeNull();
    expect(review(host, args, { ...result, answer: "ok" })).toBeNull();
    for (const current of [result.baseline, { state: "ok" }, { state: "timeout", value: after },
      { state: "observed", value: { ...after, label: "private" } },
      { state: "observed", value: { ...after, scopeAlias: "ui_a" } },
      { state: "observed", value: { ...after, presence: { u1: "missing" } } }]) {
      expect(review(host, args, { ...result, current })).toBeNull();
    }
  });

  it.each(["timeout", "not_found", "unavailable"])("retains %s without details", async reason => {
    const failure = Object.assign(new Error("private"), { reason });
    const get = vi.fn().mockResolvedValueOnce(before).mockRejectedValueOnce(failure);
    const result = await read({ get }, host, args, signal);
    expect(review(host, args, result)?.answer)
      .toBe("UI fixtures only | paired=0/4 changes unknown current absent=unknown current=" + reason);
    expect(JSON.stringify(result)).not.toContain("private");
  });

  it("propagates cancellation and suppresses subsequent reads", async () => {
    const c = new AbortController();
    const get = vi.fn(async () => { c.abort(); return before; });
    await expect(read({ get }, host, args, c.signal)).rejects.toThrow();
    await expect(read({ get }, host, args, c.signal)).rejects.toThrow();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
