import { describe, expect, it, vi } from "vitest";
import { read, review } from "./operations.js";

const host = { serviceId: "PSVC", incidentIds: ["P123", "P456"] };
const args = { incidentId: "P123" };
const incident = {
  id: "P123", type: "incident", status: "acknowledged", urgency: "high", title: "private",
  service: { id: "PSVC", type: "service_reference", summary: "private" },
};
const service = { id: "PSVC", type: "service", status: "warning", name: "private" };
const signal = new AbortController().signal;
function source(first: unknown = { incident }, second: unknown = { service }) {
  return { get: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second) };
}
const binding = { ...args, serviceId: host.serviceId };
const verified = {
  ...binding, incident: { id: "P123", serviceId: "PSVC", status: "acknowledged", urgency: "high" },
  service: { id: "PSVC", status: "warning" },
};

describe("PagerDuty incident and service point observations", () => {
  it("bounds each lookup to the selected ID and strips all free text", async () => {
    const reader = source();
    const result = await read(reader, host, args, signal);
    expect(reader.get.mock.calls).toEqual([["/incidents/P123", {}, signal], ["/services/PSVC", {}, signal]]);
    expect(result).toEqual(verified);
    expect(review(host, args, result)?.answer).toBe("incident acknowledged, urgency high, service warning");
  });

  it.each([
    [host, { incidentId: "P999" }], [host, { ...args, serviceId: "PSVC" }],
    [{ ...host, serviceId: "../" }, args], [{ ...host, incidentIds: ["P123", "P123"] }, args],
    [{ ...host, incidentIds: ["123"] }, { incidentId: "123" }],
    [{ ...host, incidentIds: ["P123", "P".repeat(65)] }, args],
    [{ ...host, incidentIds: Array.from({ length: 101 }, (_, n) => "P" + (123 + n)) }, args],
  ])("refuses invalid scope or request before reads (%#)", async (policy, input) => {
    const reader = source();
    await expect(read(reader, policy, input, signal)).rejects.toThrow("Invalid or unauthorized");
    expect(reader.get).not.toHaveBeenCalled();
    expect(review(policy, input, verified)).toBeNull();
  });

  it.each([
    [{ ...incident, id: "P456" }, "incident_mismatch"],
    [{ ...incident, service: { ...incident.service, id: "POTHER" } }, "reference_mismatch"],
    [{ ...incident, service: { ...incident.service, type: "user_reference" } }, "malformed"],
    [{ ...incident, status: "private" }, "malformed"],
    [{ ...incident, urgency: 0 }, "malformed"],
    [null, "malformed"],
  ])("stops at unverified incident details (%#)", async (row, reason) => {
    const reader = source({ incident: row });
    const result = await read(reader, host, args, signal);
    expect(reader.get).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ...binding, incident: null, service: null, reason });
    expect(review(host, args, result)?.answer).toBe("incident unavailable (" + reason + ")");
  });

  it.each([
    [{ ...service, id: "POTHER" }, "service_mismatch"],
    [{ ...service, type: "user" }, "malformed"],
    [{ ...service, status: "private" }, "malformed"],
    [null, "malformed"],
  ])("keeps incident facts without importing unrelated service status (%#)", async (row, reason) => {
    const result = await read(source({ incident }, { service: row }), host, args, signal);
    expect(result).toEqual({ ...verified, service: { reason } });
    expect(review(host, args, result)?.answer).toBe("incident acknowledged, urgency high, service unavailable (" + reason + ")");
  });

  it("does not infer urgency from the incident or service state", async () => {
    const result = await read(source({ incident: { ...incident, urgency: null } }), host, args, signal);
    expect(review(host, args, result)?.answer).toBe("incident acknowledged, urgency unknown, service warning");
  });

  it.each(["access_denied", "rate_limited", "timeout", "not_found", "unavailable"])(
    "distinguishes typed %s without exposing the reason message", async reason => {
      const get = vi.fn().mockResolvedValueOnce({ incident })
        .mockRejectedValueOnce(Object.assign(Error("private"), { reason }));
      const result = await read({ get }, host, args, signal);
      expect(result).toEqual({ ...verified, service: { reason } });
    });

  it("does not classify absence from an exception message", async () => {
    const get = vi.fn().mockRejectedValueOnce(Error("not_found"));
    expect(await read({ get }, host, args, signal)).toEqual({ ...binding, incident: null, service: null, reason: "unavailable" });
  });

  it("rejects altered identity bindings and impossible combinations", () => {
    expect(review(host, { incidentId: "P456" }, verified)).toBeNull();
    expect(review({ ...host, serviceId: "POTHER" }, args, verified)).toBeNull();
    for (const patch of [
      { incidentId: "P456" }, { serviceId: "POTHER" }, { answer: "healthy" },
      { incident: { ...verified.incident, id: "P456" } }, { incident: { ...verified.incident, serviceId: "POTHER" } },
      { service: { ...verified.service, id: "POTHER" } }, { service: { ...verified.service, reason: "timeout" } },
      { incident: null, reason: "not_found" }, { incident: null, service: null, reason: "service_mismatch" },
    ]) expect(review(host, args, { ...verified, ...patch })).toBeNull();
  });

  it.each([0, 1, 2])("propagates cancellation after %i reads", async n => {
    const controller = new AbortController();
    if (!n) controller.abort();
    const get = vi.fn(async (path: string) => {
      const first = path.startsWith("/incidents/");
      if ((first ? 1 : 2) === n) controller.abort();
      return first ? { incident } : { service };
    });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(n);
  });
});
