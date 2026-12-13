import { describe, expect, it, vi } from "vitest";
import { read, review } from "./scope.js";

const host = { organizationId: "12", workflowId: "91", capturedAt: 2000, incidentAliases: ["a", "b"] };
const args = { incidentAlias: "a" };
const signal = new AbortController().signal;
const incident = { organizationId: "12", incidentAlias: "a", capturedAt: 2000, startedAt: 1900,
  detectedAt: 2000, workflowRef: "91", note: "private" };
const alert = { organizationId: "12", id: "91", type: "alert", enabled: false, name: "private" };
const source = (first: unknown = incident, second: unknown = alert) =>
  ({ get: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second) });

describe("selected incident and explicit Sentry workflow association", () => {
  it("binds both observations and excludes irrelevant fields", async () => {
    const reader = source();
    const data = await read(reader, host, args, signal);
    expect(reader.get.mock.calls).toEqual([
      ["fixture:incident", { organizationId: "12", incidentAlias: "a", capturedAt: "2000" }, signal],
      ["/api/0/organizations/12/workflows/91/", {}, signal],
    ]);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)).toEqual({
      answer: "rule:matched enabled:false start_offset_s:-100 detected_offset_s:0 association_only",
      startOffset: -100, detectedOffset: 0, enabled: false, warnings: [],
    });
  });

  it("warns independently on inverted and future times while preserving the relationship and signed offsets", async () => {
    for (const [startedAt, detectedAt, warning] of [
      [1900, 1901, ""], [2000, 2000, ""], [1900, 1899, "start_after_detection"],
      [2001, null, "start_after_capture"], [1999, 2001, "detection_after_capture"],
      [2001, 1900, "start_after_capture,start_after_detection"],
    ] as const) {
      const data = await read(source({ ...incident, startedAt, detectedAt }), host, args, signal);
      const detail = warning ? " chronology_warning:" + warning : "";
      expect(review(host, args, data)?.answer).toBe(`rule:matched enabled:false start_offset_s:${startedAt - 2000}` +
        ` detected_offset_s:${detectedAt === null ? "unknown" : detectedAt - 2000}${detail} association_only`);
    }
  });

  it("rejects invalid scope, selectors and extra keys before reading", async () => {
    const reader = source();
    for (const patch of [{ organizationId: "*" }, { workflowId: "../" }, { incidentAliases: [] },
      { incidentAliases: ["a", "a"] }, { capturedAt: 0 }, { capturedAt: 4102444801 }]) {
      await expect(read(reader, { ...host, ...patch }, args, signal)).rejects.toThrow();
    }
    for (const input of [{}, { incidentAlias: "c" }, { ...args, workflowId: "92" }]) {
      await expect(read(reader, host, input, signal)).rejects.toThrow();
    }
    expect(reader.get).not.toHaveBeenCalled();
  });

  it("stops on invalid local identity, malformed times or a different capture", async () => {
    for (const [patch, reason] of [
      [{ organizationId: "9" }, "scope_mismatch"], [{ incidentAlias: "b" }, "scope_mismatch"],
      [{ capturedAt: 1999 }, "capture_mismatch"], [{ startedAt: -1 }, "malformed"],
      [{ detectedAt: 0.5 }, "malformed"], [{ workflowRef: null }, "malformed"],
    ] as const) {
      const reader = source({ ...incident, ...patch });
      expect(review(host, args, await read(reader, host, args, signal))?.reason).toBe(reason);
      expect(reader.get).toHaveBeenCalledTimes(1);
    }
  });

  it("never follows absent, unknown or unapproved references", async () => {
    for (const [workflowRef, rule] of [["none", "none"], ["unknown", "unknown(missing_reference)"],
      ["555", "unknown(out_of_scope)"]]) {
      const reader = source({ ...incident, startedAt: null, workflowRef });
      const data = await read(reader, host, args, signal);
      expect(reader.get).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(data)).not.toContain("555");
      expect(review(host, args, data)?.answer)
        .toBe(`rule:${rule} start_offset_s:unknown detected_offset_s:0 association_only`);
    }
  });

  it("withholds alert matches on wrong scope, identity, type or enabled state", async () => {
    for (const [patch, reason] of [[{ id: "99" }, "scope_mismatch"], [{ organizationId: "10" }, "scope_mismatch"],
      [{ type: "other" }, "malformed"], [{ enabled: 1 }, "malformed"]] as const) {
      const data = await read(source(incident, { ...alert, ...patch }), host, args, signal);
      expect(review(host, args, data)?.answer).toBe(`rule:unknown(${reason}) start_offset_s:-100 detected_offset_s:0 association_only`);
    }
  });

  it.each(["timeout", "access_denied", "not_found", "rate_limited", "unavailable"])("retains %s as uncertainty", async reason => {
    const error = Object.assign(new Error("private"), { reason });
    const get = vi.fn().mockRejectedValue(error);
    const first = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledTimes(1);
    expect(review(host, args, first)?.reason).toBe(reason);
    get.mockResolvedValueOnce(incident);
    const second = await read({ get }, host, args, signal);
    expect(review(host, args, second)?.answer).toContain(`rule:unknown(${reason})`);
    expect(JSON.stringify([first, second])).not.toContain("private");
  });

  it("rejects forged bindings, status, impossible chains and supplied conclusions", async () => {
    const data = await read(source(), host, args, signal);
    const { result } = data;
    if (result.state !== "observed" || result.workflow?.state !== "observed") throw Error("Missing workflow");
    expect(review({ ...host, workflowId: "92" }, args, data)).toBeNull();
    expect(review(host, { incidentAlias: "b" }, data)).toBeNull();
    expect(review(host, args, { ...data, answer: "ok" })).toBeNull();
    for (const patch of [{ workflowRef: "none" }, { workflowRef: "99" }, { incidentAlias: "b" },
      { capturedAt: 1999 }, { organizationId: "99" }, { offset: 0 }]) {
      expect(review(host, args, { ...data, result: { ...result, value: { ...result.value, ...patch } } })).toBeNull();
    }
    for (const workflow of [null, { state: "ok" }, { state: "capture_mismatch" },
      { ...result.workflow, value: { ...result.workflow.value, id: "99" } },
      { ...result.workflow, value: { ...result.workflow.value, organizationId: "99" } }]) {
      expect(review(host, args, { ...data, result: { ...result, workflow } })).toBeNull();
    }
  });

  it("propagates cancellation and prevents the dependent read", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return incident; });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(1);
  });
});
