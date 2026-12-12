import { it, expect, vi } from "vitest";
import { inspectGrouping } from "./collect.js";

const input = { serviceName: "Checkout" };
const service = { id: "s1", name: "Checkout" };
const ref = { id: "t1", type: "time", service: { id: "s1" } };
const settings = { alert_grouping_settings: [ref], more: false };
const signal = () => new AbortController().signal;

it.each([
  [[service, { ...service, id: "s2" }], "service_ambiguous"],
  [[{ ...service, name: "Checkout v2" }], "no_exact_service"],
] as const)("requires one exact match for %j", async (services, state) => {
  const get = vi.fn(async () => ({ services, total: services.length }));
  expect(await inspectGrouping({ get }, input, signal())).toEqual({ state });
  expect(get).toHaveBeenCalledTimes(1);
});

it.each([
  [{ alert_grouping_settings: [] }, "list_incomplete"],
  [{ alert_grouping_settings: [], more: true }, "list_incomplete"],
  [{ alert_grouping_settings: [], more: false, total: 1 }, "list_incomplete"],
  [{ alert_grouping_settings: [], more: false, offset: 1 }, "list_incomplete"],
  [{ alert_grouping_settings: [{ ...ref, service: { id: "other" } }] }, "reference_mismatch"],
  [{ alert_grouping_settings: [ref, { ...ref, id: "t2" }], more: false }, "multiple_settings"],
  [{ alert_grouping_settings: null }, "list_unavailable"],
] as const)("keeps partial or conflicting settings distinct / %j", async (list, state) => {
  const get = vi.fn().mockResolvedValueOnce({ service }).mockResolvedValueOnce(list);
  const result = await inspectGrouping({ get }, { serviceId: "s1" }, signal());
  expect(result).toMatchObject({ state, serviceId: "s1" });
  expect(get).toHaveBeenCalledTimes(2);
});

it("does not attribute mismatched details or expose provider payloads", async () => {
  const get = vi.fn().mockResolvedValueOnce({ service }).mockResolvedValueOnce(settings)
    .mockResolvedValueOnce({ alert_grouping_setting: { ...ref, id: "t2", config: {}, text: "private" } });
  expect(await inspectGrouping({ get }, { serviceId: "s1" }, signal()))
    .toEqual({ state: "detail_mismatch", serviceId: "s1", settingId: "t1" });
});

it("stops after cancellation during a read and rejects invalid input before collection", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return { service }; });
  await expect(inspectGrouping({ get }, { ...input, serviceId: "s1" }, signal())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  await expect(inspectGrouping({ get }, { serviceId: "s1" }, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
