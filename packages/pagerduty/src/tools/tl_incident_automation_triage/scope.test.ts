import { expect, it, vi } from "vitest";
import { z } from "zod";
import { read, request, review } from "./scope.js";

const args = { workflowId: "PWF0001" };
const triggerId = "00000000-0000-4000-8000-000000000002";
const otherId = "00000000-0000-4000-8000-000000000003";
const host = { ...args, triggerId, serviceIds: ["PSVC001", "PSVC002"] };
const signal = new AbortController().signal;
const service = { id: "PSVC002", type: "service" };
const trigger = {
  id: triggerId, type: "workflow_trigger", trigger_type: "conditional",
  workflow: { type: "workflow_reference", id: args.workflowId, name: "private-fixture" },
  is_subscribed_to_all_services: false, services: [service, { ...service, id: "POTHER" }],
};
const collect = (patch: object) => read({ get: async () => ({ trigger: { ...trigger, ...patch } }) }, host, args, signal);
const evaluate = async (patch: object) => review(host, args, await collect(patch));

it("binds the definition and compares only the authorized targets from one trigger detail", async () => {
  expect(z.toJSONSchema(request)).toMatchObject({ required: ["workflowId"], additionalProperties: false });
  const get = vi.fn().mockResolvedValue({ trigger });
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("/incident_workflows/triggers/" + triggerId, {}, signal);
  expect(data).toEqual({ scope: host, trigger: {
    triggerId, workflowId: args.workflowId, kind: "conditional", all: false, listed: [service.id],
  } });
  expect(review(host, args, data)).toMatchObject({
    associated: ["PSVC002"], missing: ["PSVC001"],
    answer: "conditional trigger lists 1/2 target services, missing PSVC001, execution unverified",
  });
});

it("distinguishes omitted, explicitly empty and all-service associations", async () => {
  const omitted = await evaluate({ services: undefined });
  expect(omitted?.answer).toBe("conditional trigger associations unknown (services omitted), execution unverified");
  expect(omitted).not.toHaveProperty("missing");
  expect(await evaluate({ services: [] })).toMatchObject({ associated: [], missing: host.serviceIds });
  expect(await evaluate({ is_subscribed_to_all_services: true, services: [],
    workflow_id: args.workflowId, workflow: { id: args.workflowId, type: "incident_workflow" },
  })).toMatchObject({ associated: host.serviceIds, missing: [],
    answer: "conditional trigger subscribes to all services (2/2 targets), execution unverified" });
  expect((await evaluate({ services: [service, { ...service, id: "PSVC001" }] }))?.answer)
    .toBe("conditional trigger lists 2/2 target services, missing none, execution unverified");
});

it.each([
  [host, { workflowId: "OTHER" }], [host, { ...args, triggerId }], [host, {}],
  [{ ...host, triggerId: "../" }, args], [{ ...host, extra: true }, args],
  [{ ...host, serviceIds: [] }, args], [{ ...host, serviceIds: ["A", "A"] }, args],
  [{ ...host, serviceIds: Array.from({ length: 9 }, (_, i) => "PSVC" + i) }, args],
  [{ ...host, workflowId: " " }, { workflowId: " " }],
])("rejects invalid scope before reading %#", async (p, q) => {
  const get = vi.fn();
  await expect(read({ get }, p, q, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  expect(review(p, q, { scope: host, reason: "timeout" })).toBeNull();
});

it.each([
  [{ id: otherId }, "scope_mismatch"], [{ workflow_id: "POTHER" }, "scope_mismatch"],
  [{ workflow: { ...trigger.workflow, id: "POTHER" } }, "scope_mismatch"],
  [{ type: "other" }, "malformed"], [{ trigger_type: "other" }, "malformed"],
  [{ workflow: undefined }, "malformed"], [{ workflow: { ...trigger.workflow, type: "other" } }, "malformed"],
  [{ is_subscribed_to_all_services: undefined }, "malformed"], [{ is_subscribed_to_all_services: true }, "malformed"],
  [{ services: null }, "malformed"], [{ services: [service, service] }, "malformed"],
  [{ services: [{ ...service, type: "other" }] }, "malformed"],
  [{ services: Array.from({ length: 33 }, (_, i) => ({ ...service, id: "PSVC" + i })) }, "malformed"],
])("rejects invalid trigger observations %#", async (patch, reason) => {
  const data = await collect(patch);
  expect(data).toEqual({ scope: host, reason });
  expect(review(host, args, data)?.answer).toBe(`trigger associations unavailable (${reason}), execution unverified`);
});

it("revalidates evidence against all scope keys and rejects supplied conclusions", async () => {
  const data = await collect({});
  if (!("trigger" in data)) throw Error("missing trigger");
  expect(review(host, args, { scope: host, reason: "unknown" })).toBeNull();
  expect(review(host, args, { ...data, answer: "ok" })).toBeNull();
  for (const patch of [{ workflowId: "OTHER" }, { triggerId: otherId }, { serviceIds: ["PSVC002"] },
    { serviceIds: ["PSVC001", "POTHER"] }, { extra: true }])
    expect(review(host, args, { ...data, scope: { ...host, ...patch } })).toBeNull();
  for (const patch of [{ workflowId: "OTHER" }, { triggerId: otherId }, { listed: ["POTHER"] },
    { listed: ["PSVC001", "PSVC001"] }, { all: true }, { kind: "unknown" }, { extra: true }])
    expect(review(host, args, { ...data, trigger: { ...data.trigger, ...patch } })).toBeNull();
});

it.each(["timeout", "access_denied", "rate_limited", "not_found", "unavailable"])("retains only %s", async reason => {
  const get = vi.fn().mockRejectedValue(Object.assign(Error("private-fixture"), { reason }));
  expect(await read({ get }, host, args, signal)).toEqual({ scope: host, reason });
});

it("propagates cancellation before and during a read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return { trigger }; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(get).toHaveBeenCalledTimes(1);
});
