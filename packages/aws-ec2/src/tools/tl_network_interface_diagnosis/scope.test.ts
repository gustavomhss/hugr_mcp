import { describe, expect, it, vi } from "vitest";
import { read, review } from "./scope.js";

const host = { book: "toy-sample", revision: 7 };
const args = { book: host.book };
const signal = new AbortController().signal;
const ledger = (flags: object) => ({ ...host, flags });
const declared = ledger({ red: true, blue: true, gold: false });
const recorded = ledger({ red: true, blue: false, gold: true });
const pair = { declared, recorded };
const collect = (body: unknown) => read({ get: async () => body }, host, args, signal);

describe("local membership ledgers", () => {
  it("retains only flags and scope and counts opposing differences separately", async () => {
    const get = vi.fn(async () => ({ ...pair, recorded: { ...recorded, note: "private-fixture" } }));
    const raw = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("fixture:ledger-pair", {}, signal);
    expect(raw).toEqual({ ...host, source: "observed", declared: declared.flags, recorded: recorded.flags });
    expect(review(host, args, raw)).toEqual({
      source: "observed", counts: { both: 1, declaredOnly: 1, recordedOnly: 1, neither: 0, unknown: 0 },
      answer: "1 in both, 1 declared only, 1 recorded only, 0 in neither, 0 unknown. Toy ledgers only.",
    });
  });

  it("rejects unauthorized books, revisions and overrides before reading", async () => {
    const get = vi.fn(async () => pair);
    for (const [scope, input] of [
      [{ ...host, revision: 0 }, args], [{ ...host, revision: 10000 }, args],
      [{ ...host, other: true }, args], [host, { book: "toy-other" }], [host, host], [host, {}],
    ]) await expect(read({ get }, scope, input, signal)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });

  it("keeps explicit false distinct from missing or null on either side", async () => {
    const raw = await collect({ declared: ledger({ red: false, blue: true }), recorded: ledger({ red: false, blue: null, gold: true }) });
    expect(review(host, args, raw)?.counts).toEqual({
      both: 0, declaredOnly: 0, recordedOnly: 0, neither: 1, unknown: 2,
    });
    const empty = await collect({ declared, recorded: ledger({}) });
    expect(review(host, args, empty)?.counts?.unknown).toBe(3);
  });

  it.each([
    [{ declared: { ...declared, book: "toy-other" }, recorded }, "scope_mismatch"],
    [{ declared, recorded: { ...recorded, revision: 6 } }, "scope_mismatch"],
    [{ declared, recorded: ledger({ green: false }) }, "malformed"],
    [{ declared: ledger({ blue: 0 }), recorded }, "malformed"],
    [{ declared }, "malformed"], [{ ...pair, partial: true }, "malformed"],
  ] as const)("withholds counts on invalid fixture %#", async (body, source) => {
    const raw = await collect(body);
    expect(raw).toEqual({ ...host, source });
    expect(review(host, args, raw)).toEqual({
      source, answer: `Comparison unavailable (${source}). Toy ledgers only.`,
    });
  });

  it("revalidates each binding and refuses unsupported or forged fields", async () => {
    const raw = await collect(pair);
    for (const patch of [
      { revision: 9 }, { book: "toy-other" }, { source: "unknown" }, { source: "timeout" },
      { counts: {} }, { answer: "forged" }, { recorded: { ...recorded.flags, extra: false } },
      { declared: { red: true } }, { recorded: { ...recorded.flags, red: 1 } },
    ]) expect(review(host, args, { ...raw, ...patch })).toBeNull();
    expect(review(host, { book: "toy-other" }, raw)).toBeNull();
    expect(review({ ...host, extra: true }, args, raw)).toBeNull();
    expect(review(host, host, raw)).toBeNull();
  });

  it.each(["timeout", "not_found", "rate_limited", "other"])("sanitizes %s", async reason => {
    const get = async () => { throw Object.assign(new Error("private-fixture"), { reason }); };
    const raw = await read({ get }, host, args, signal);
    expect(raw).toEqual({ ...host, source: reason === "other" ? "unavailable" : reason });
  });

  it("honors cancellation before and during a fixture read", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return pair; });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(1);
  });
});
