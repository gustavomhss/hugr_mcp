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

it("checks for homonyms beyond the first page before consulting settings", async () => {
  const get = vi.fn().mockResolvedValueOnce({ services: [service], more: true, total: 2 })
    .mockResolvedValueOnce({ services: [{ ...service, id: "s2" }], offset: 1, more: false });
  expect(await inspectGrouping({ get }, input, signal())).toEqual({ state: "service_ambiguous" });
  expect(get.mock.calls.map(c => c.slice(0, 2))).toEqual([
    ["/services", { query: "Checkout" }], ["/services", { query: "Checkout", offset: "1" }],
  ]);
});

it.each([
  [{ offset: 1, more: false, alert_grouping_settings: [{ ...ref, id: "t2" }] }, "multiple_settings"],
  [{ offset: 1, more: false, alert_grouping_settings: [ref] }, "list_incomplete"],
  [{ offset: 0, more: false, alert_grouping_settings: [] }, "list_incomplete"],
  [{ offset: 1, more: false, total: 1, alert_grouping_settings: [] }, "list_incomplete"],
  [{ offset: 1, more: false, alert_grouping_settings: [{ ...ref, service: { id: "other" } }] }, "reference_mismatch"],
] as const)("checks page continuity and scope %j", async (next, state) => {
  const get = vi.fn().mockResolvedValueOnce({ service }).mockResolvedValueOnce({ ...settings, more: true, total: 2 })
    .mockResolvedValueOnce(next);
  expect(await inspectGrouping({ get }, { serviceId: "s1" }, signal())).toMatchObject({ state });
  expect(get).toHaveBeenCalledTimes(3);
  expect(get.mock.calls[2]![1]).toEqual({ "service_ids[]": "s1", offset: "1" });
});

it("stops after four settings pages and retains the known IDs", async () => {
  const get = vi.fn().mockResolvedValueOnce({ service });
  for (let offset = 0; offset < 4; offset++) get.mockResolvedValueOnce({
    offset, more: true, alert_grouping_settings: [{ ...ref, id: "id" + offset }],
  });
  expect(await inspectGrouping({ get }, { serviceId: "s1" }, signal())).toMatchObject({
    state: "list_incomplete", reason: "page_limit", settingIds: ["id0", "id1", "id2", "id3"],
  });
  expect(get).toHaveBeenCalledTimes(5);
});
