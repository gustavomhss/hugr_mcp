import { describe, expect, it, vi } from "vitest";
import { read, review } from "./review.js";

const host = { teamId: "team_one", hashes: ["artifactA", "artifactB", "artifactC"] };
const args = { largeThresholdBytes: 10 };
const signal = new AbortController().signal;
const item = { size: 11, taskDurationMs: 50, tag: "private" };
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);
const assess = async (value: unknown) => review(host, args, await collect(value));

describe("selected artifact metadata", () => {
  it("binds one query to the host, strips private fields and counts only sizes above the threshold", async () => {
    const get = vi.fn(async () => structuredClone({
      artifactB: { ...item, size: 10 }, artifactC: { ...item, size: 0 }, artifactA: item,
    }));
    const result = await read({ get }, host, args, signal);
    expect(get.mock.calls).toEqual([["artifactQuery", {
      teamId: host.teamId, hashes: '["artifactA","artifactB","artifactC"]',
    }, signal]]);
    expect(JSON.stringify(result)).not.toContain("private");
    expect(review(host, args, result)).toMatchObject({
      answer: "SAMPLE ONLY measured=3/3 bytes=21 above=1 null=0 errors=0 omitted=0",
      measured: 3, observedBytes: 21, above: 1,
    });
  });

  it("separates errors, null and missing values from measured zero", async () => {
    const result = await collect({ artifactC: null, artifactA: { error: { message: "private" } } });
    expect(JSON.stringify(result)).not.toContain("private");
    expect(review(host, args, result)).toMatchObject({
      observedBytes: null, above: null, measured: 0, nulls: 1, errors: 1, omitted: 1,
    });
    expect(await assess({})).toMatchObject({ observedBytes: null, omitted: 3 });
    expect(await assess({ artifactA: { ...item, size: 0 } })).toMatchObject({ observedBytes: 0, above: 0, omitted: 2 });
  });

  it.each([
    [host, { ...args, hashes: host.hashes }], [host, { largeThresholdBytes: 0 }],
    [host, { largeThresholdBytes: 1.5 }], [{ ...host, hashes: [] }, args],
    [{ ...host, hashes: ["artifactA", "artifactA"] }, args], [{ ...host, teamId: "other" }, args],
    [{ ...host, hashes: Array.from({ length: 51 }, (_, i) => "artifact" + i) }, args],
  ])("rejects invalid requests and policy before reads", async (h, a) => {
    const get = vi.fn();
    await expect(read({ get }, h, a, signal)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });

  it("bounds the total and rejects unrequested hash keys", async () => {
    const hashes = Array.from({ length: 50 }, (_, i) => "artifact" + i);
    const h = { ...host, hashes };
    const data = Object.fromEntries(hashes.map(id => [id, { ...item, size: 1_000_000_000_000 }]));
    const result = await read({ get: async () => data }, h, args, signal);
    expect(review(h, args, result)).toMatchObject({ measured: 50, observedBytes: 50_000_000_000_000 });
    expect(await assess({ ...data, artifactA: item })).toEqual({ answer: "UNKNOWN/malformed", reason: "malformed" });
    expect(await assess({ artifactA: item, artifactD: item })).toMatchObject({ reason: "scope_mismatch" });
  });

  it.each([
    null, [], { artifactA: { ...item, size: -1 } }, { artifactA: { ...item, size: 1.1 } },
    { artifactA: { ...item, size: 1_000_000_000_001 } }, { artifactA: { size: 5 } },
    { artifactA: { ...item, error: { message: "private" } } }, { artifactA: { error: {} } },
  ])("fails closed on malformed data %j", async data => {
    expect(await assess(data)).toMatchObject({ reason: "malformed" });
  });

  it("rejects extra keys, wrong scope, missing, duplicated or forged observations", async () => {
    const result = await collect({ artifactA: item });
    expect(review(host, args, { ...result, answer: "approved" })).toBeNull();
    expect(review(host, { largeThresholdBytes: 3 }, result)).toBeNull();
    expect(review({ ...host, teamId: "team_two" }, args, result)).toBeNull();
    expect(review({ ...host, hashes: [...host.hashes].reverse() }, args, result)).toBeNull();
    if (result.sample.state !== "observed") throw Error("Missing sample");
    const [first, ...others] = result.sample.rows;
    for (const rows of [others, [first, first, first], [{ ...first, state: "ok" }, ...others],
      [{ ...first, raw: "private" }, ...others], [{ ...first, size: -1 }, ...others]]) {
      expect(review(host, args, { ...result, sample: { state: "observed", rows } })).toBeNull();
    }
  });

  it.each(["timeout", "access_denied", "rate_limited", "not_found", "unavailable"])("keeps %s separate", async reason => {
    const get = async () => { throw Object.assign(new Error("private"), { reason }); };
    const result = await read({ get }, host, args, signal);
    expect(review(host, args, result)).toEqual({ answer: "UNKNOWN/" + reason, reason });
    expect(JSON.stringify(result)).not.toContain("private");
  });

  it("propagates cancellation before and during the query", async () => {
    const c = new AbortController();
    const get = vi.fn(async () => { c.abort(); return {}; });
    await expect(read({ get }, host, args, c.signal)).rejects.toThrow();
    await expect(read({ get }, host, args, c.signal)).rejects.toThrow();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
