import { describe, expect, it, vi } from "vitest";
import { read, review } from "./review.js";

const host = { organizationId: "7", alertIds: ["12", "13"] };
const args = { belowMinutes: 60 };
const signal = new AbortController().signal;
const first = { id: "12", organizationId: "7", type: "alert", enabled: true, config: { frequency: 0 }, name: "private" };
const last = { ...first, id: "13", config: { frequency: 60 } };
const collect = (a: unknown = first, b: unknown = last) =>
  read({ get: vi.fn().mockResolvedValueOnce(a).mockResolvedValueOnce(b) }, host, args, signal);

describe("Sentry selected alert intervals", () => {
  it("reads each exact alert once and counts enabled intervals strictly below the limit, including zero", async () => {
    const get = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(last);
    const data = await read({ get }, host, args, signal);
    expect(get.mock.calls).toEqual(host.alertIds.map(id => [`/api/0/organizations/7/workflows/${id}/`, {}, signal]));
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)).toEqual({
      answer: "enabled_below_60m:1/2 ids:12 disabled:0 unknown:none config_only",
      compared: 2, below: ["12"], disabled: 0, unknown: [],
    });
  });

  it("keeps missing intervals and disabled alerts outside the denominator", async () => {
    const data = await collect({ ...first, config: {} }, { ...last, enabled: false });
    expect(review(host, args, data)?.answer)
      .toBe("enabled_below_60m:unavailable ids:none disabled:1 unknown:12=missing_frequency config_only");
  });

  it("rejects invalid configuration without discarding other valid observations", async () => {
    for (const patch of [{ type: "other" }, { enabled: 1 }, { config: { frequency: 12 } },
      { config: { frequency: "5" } }, { config: { frequency: -1 } }]) {
      expect(review(host, args, await collect({ ...first, ...patch })))
        .toMatchObject({ compared: 1, below: [], unknown: ["12=malformed"] });
    }
  });

  it("stops on a foreign alert or organization and withholds its values", async () => {
    for (const patch of [{ id: "13" }, { organizationId: "8" }]) {
      const get = vi.fn().mockResolvedValue({ ...first, ...patch });
      const data = await read({ get }, host, args, signal);
      expect(get).toHaveBeenCalledTimes(1);
      expect(data.rows).toEqual([{ id: "12", state: "scope_mismatch" }, { id: "13", state: "skipped" }]);
      expect(review(host, args, data)?.compared).toBe(0);
    }
  });

  it.each(["timeout", "unavailable", "not_found", "access_denied", "rate_limited"])("preserves %s without error text", async reason => {
    const get = vi.fn().mockRejectedValueOnce(Object.assign(new Error("private"), { reason })).mockResolvedValueOnce(last);
    const data = await read({ get }, host, args, signal);
    const stop = reason === "access_denied" || reason === "rate_limited";
    expect(get).toHaveBeenCalledTimes(stop ? 1 : 2);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)).toMatchObject({
      unknown: stop ? ["12=" + reason, "13=skipped"] : ["12=" + reason], compared: stop ? 0 : 1,
    });
  });

  it("validates all policy and request fields before the first read", async () => {
    const get = vi.fn();
    for (const patch of [{ organizationId: "../" }, { alertIds: [] }, { alertIds: ["12", "*"] },
      { alertIds: ["12", "12"] }, { alertIds: Array.from({ length: 9 }, (_, i) => String(i + 1)) }]) {
      await expect(read({ get }, { ...host, ...patch }, args, signal)).rejects.toThrow();
    }
    for (const input of [{}, { belowMinutes: 0 }, { belowMinutes: 1.5 }, { belowMinutes: 1441 }, { ...args, ...host }]) {
      await expect(read({ get }, host, input, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it("rejects forged scope, threshold, coverage, measurement, status and answer", async () => {
    const data = await collect();
    const [a, b] = data.rows;
    expect(review({ ...host, organizationId: "8" }, args, data)).toBeNull();
    expect(review({ ...host, alertIds: ["12"] }, args, data)).toBeNull();
    expect(review(host, { belowMinutes: 1 }, data)).toBeNull();
    expect(review(host, args, { ...data, answer: "ok" })).toBeNull();
    for (const rows of [[a], [b, a], [a, a], [{ ...a, minutes: 2 }, b], [{ ...a, organizationId: "8" }, b],
      [{ ...a, answer: "ok" }, b], [{ id: "12", state: "unknown" }, b], [{ id: "12", state: "scope_mismatch" }, b],
      [a, { id: "13", state: "skipped" }]]) {
      expect(review(host, args, { ...data, rows })).toBeNull();
    }
  });

  it("honors cancellation before and during observation", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return first; });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(1);
  });
});
