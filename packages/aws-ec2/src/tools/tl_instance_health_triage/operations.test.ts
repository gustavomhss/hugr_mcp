import { describe, expect, it, vi } from "vitest";
import { read, review } from "./operations.js";

const instanceId = "i-abcdef01234567890";
const other = "i-98765432";
const host = { accountAlias: "example", region: "us-east-1", allowedInstanceId: instanceId };
const args = { instanceId };
const signal = new AbortController().signal;
const row = {
  instanceId, instanceState: { name: "running", code: 272 }, availabilityZone: "us-east-1a",
  instanceStatus: { status: "impaired" }, systemStatus: { status: "ok" },
};
const page = (changes: object = {}) => ({ instanceStatusSet: [{ ...row, ...changes }] });
const collect = (body: unknown) => read({ get: async () => body }, host, args, signal);
const evaluate = async (body: unknown) => review(host, args, await collect(body));

describe("EC2 host-selected status summaries", () => {
  it("reads exactly one ID and drops events and upstream metadata", async () => {
    const get = vi.fn(async () => page({ eventsSet: [{ description: "private-fixture" }] }));
    const raw = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("DescribeInstanceStatus",
      { "InstanceId.1": instanceId, IncludeAllInstances: "true" }, signal);
    expect(raw).toEqual({ ...host, source: "observed", lifecycle: "running", system: "ok", instance: "impaired" });
    expect(review(host, args, raw)).toEqual({
      answer: "INSTANCE_IMPAIRED", lifecycle: "running", system: "ok", instance: "impaired", complete: true,
    });
  });

  it("rejects invalid host policy, account overrides and unauthorized IDs before any read", async () => {
    const get = vi.fn(async () => page());
    for (const [scope, input] of [
      [{ ...host, accountAlias: "" }, args], [{ ...host, region: "bad" }, args],
      [{ ...host, override: true }, args], [host, { ...args, accountAlias: "different" }],
      [host, { instanceId: other }], [host, { instanceId: "*" }],
    ]) {
      await expect(read({ get }, scope, input, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it("rejects rebound, inconsistent and extra evidence on review", async () => {
    const raw = await collect(page());
    expect(review(host, { instanceId: other }, raw)).toBeNull();
    expect(review({ ...host, allowedInstanceId: other }, { instanceId: other }, raw)).toBeNull();
    expect(review({ ...host, region: "us-east-2" }, args, raw)).toBeNull();
    expect(review({ ...host, accountAlias: "another" }, args, raw)).toBeNull();
    for (const patch of [{ source: "empty" }, { answer: "BOTH_OK" }, { system: "good" }, { instance: undefined }]) {
      expect(review(host, args, { ...raw, ...patch })).toBeNull();
    }
  });

  it.each([
    [{ instanceStatusSet: [] }, "empty"],
    [{ ...page(), nextToken: "private-fixture" }, "paginated"],
    [{ instanceStatusSet: [row, row] }, "malformed"],
    [page({ instanceId: other }), "identity_mismatch"],
    [page({ availabilityZone: "us-east-11a" }), "identity_mismatch"],
    [page({ instanceState: { name: "running", code: 80 } }), "malformed"],
    [page({ instanceStatus: { status: "passed" } }), "malformed"],
  ] as const)("rejects incomplete or conflicting data %#", async (body, source) => {
    const raw = await collect(body);
    expect(raw).toEqual({ ...host, source });
    expect(review(host, args, raw)).toEqual({ answer: "UNKNOWN/" + source, source });
  });

  it.each([
    ["impaired", "impaired", "BOTH_IMPAIRED", true],
    ["impaired", undefined, "SYSTEM_IMPAIRED", false],
    ["initializing", "impaired", "INSTANCE_IMPAIRED", false],
    ["ok", "ok", "BOTH_OK", true],
    ["ok", "insufficient-data", "INCOMPLETE", false],
    ["not-applicable", "ok", "INCOMPLETE", false],
    [undefined, "ok", "INCOMPLETE", false],
  ] as const)("keeps system %s separate from instance %s", async (system, instance, answer, complete) => {
    const body = page({ systemStatus: { status: system }, instanceStatus: { status: instance } });
    expect(await evaluate(body)).toEqual({
      answer, lifecycle: "running", system: system ?? null, instance: instance ?? null, complete,
    });
  });

  it("needs a running state before assessing checks", async () => {
    expect(await evaluate(page({ instanceState: undefined }))).toMatchObject({ answer: "UNKNOWN/state", complete: false });
    expect(await evaluate(page({ instanceState: { name: "stopped" } }))).toMatchObject({ answer: "NOT_RUNNING", complete: false });
  });

  it.each(["timeout", "rate_limited", "access_denied", "not_found", "other"])("sanitizes %s", async reason => {
    const get = async () => { throw Object.assign(new Error("private-fixture"), { reason }); };
    const raw = await read({ get }, host, args, signal);
    expect(raw).toEqual({ ...host, source: reason === "other" ? "unavailable" : reason });
  });

  it("propagates cancellation before and during a read", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return page(); });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(1);
  });
});
