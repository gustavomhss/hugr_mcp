import { it, expect, vi } from "vitest";
import { restGroupingInspector } from "./collect.js";

const scope = { id: "S1", name: "Checkout" };
const input = { serviceName: scope.name };
const signal = new AbortController().signal;
const row = { id: "T1", type: "time", services: [scope], description: "private" };
const list = { total: 1, alert_grouping_settings: [row] };

function script(...responses: unknown[]) {
  const get = vi.fn(async () => {
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  return { get, inspect: restGroupingInspector({ get }, scope) };
}

it("pins the service before reading and refuses caller-supplied IDs", async () => {
  const get = vi.fn();
  const policy = { ...scope };
  const inspect = restGroupingInspector({ get }, policy);
  policy.name = "Other";
  expect(await inspect({ serviceName: "Other" }, signal)).toEqual({ state: "outside_scope" });
  await expect(inspect({ ...input, serviceId: "S2" }, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  get.mockResolvedValueOnce({ service: { ...scope, id: "S2" } });
  expect(await inspect(input, signal)).toEqual({ state: "service_mismatch" });
  expect(get.mock.calls).toEqual([["/services/S1", {}, signal]]);
});

it.each([0, 60, 86400])("interprets time grouping timeout %i", async timeout => {
  const { inspect } = script({ service: scope }, list, {
    alert_grouping_setting: { ...row, config: { timeout, time_window: 100 } },
  });
  const result = await inspect(input, signal);
  expect(result).toEqual({ serviceId: "S1", settingId: "T1", strategy: "time",
    ...(timeout === 0 ? { state: "until_resolved" } : { state: "configured", windowSeconds: timeout }) });
});

it.each([{}, { time_window: 600 }, { timeout: 59 }, { timeout: 86401 }, { timeout: "60" }, { timeout: 60.5 }])(
  "never infers seconds from malformed time config %j", async config => {
    const { inspect } = script({ service: scope }, list, { alert_grouping_setting: { ...row, config } });
    expect(await inspect(input, signal)).toMatchObject({ state: "detail_unavailable", reason: "malformed" });
  });

it.each([
  { id: "T2" }, { type: "intelligent" }, { services: [{ id: "S2" }] },
  { services: [scope, { id: "S2" }] }, { config: { timeout: 120 } },
])("rejects a changed detail %j", async change => {
  const initial = { ...row, config: { timeout: 60 } };
  const { inspect } = script({ service: scope }, { ...list, alert_grouping_settings: [initial] },
    { alert_grouping_setting: { ...initial, ...change } });
  expect(await inspect(input, signal)).toEqual({ state: "detail_mismatch", serviceId: "S1", settingId: "T1" });
});

it.each([
  [{ alert_grouping_settings: [] }, "list_incomplete"],
  [{ alert_grouping_settings: [], total: null, after: null }, "list_incomplete"],
  [{ alert_grouping_settings: [], total: 0, before: "prior" }, "list_incomplete"],
  [{ alert_grouping_settings: [], total: 0 }, "absent"],
  [{ ...list, after: "next" }, "list_incomplete"],
  [{ ...list, more: false }, "list_unavailable"],
  [{ ...list, alert_grouping_settings: [{ ...row, services: [scope, scope] }] }, "list_unavailable"],
  [{ ...list, alert_grouping_settings: [{ ...row, services: [{ id: "S2" }] }] }, "reference_mismatch"],
] as const)("stops before detail on %j", async (page, state) => {
  const { get, inspect } = script({ service: scope }, page);
  expect(await inspect(input, signal)).toMatchObject({ state });
  expect(get).toHaveBeenCalledTimes(2);
});

it.each([
  [Object.assign(new Error("private"), { reason: "rate_limited" }), "rate_limited"],
  [{ ...list, total: 3, after: "same", alert_grouping_settings: [{ ...row, id: "T2" }] }, "pagination_mismatch"],
  [{ ...list, total: 3 }, "duplicate"],
  [{ ...list, total: 2 }, "pagination_mismatch"],
] as const)("keeps the partial result on page two (%#)", async (second, reason) => {
  const { inspect, get } = script({ service: scope }, { ...list, total: 3, after: "same" }, second);
  const result = await inspect(input, signal);
  expect(result).toMatchObject({ state: "list_incomplete", reason, settingIds: expect.arrayContaining(["T1"]) });
  expect(JSON.stringify(result)).not.toContain("private");
  expect(get).toHaveBeenCalledTimes(3);
});

it("bounds cursor reads and keeps cursors local to one inspection", async () => {
  const pages = Array.from({ length: 4 }, (_, i) => ({
    after: "page" + i, alert_grouping_settings: [{ ...row, id: "T" + i }],
  }));
  const { get, inspect } = script({ service: scope }, ...pages, { service: scope }, ...pages);
  for (let i = 0; i < 2; i++) {
    expect(await inspect(input, signal)).toMatchObject({ state: "list_incomplete", reason: "page_limit" });
  }
  expect(get).toHaveBeenCalledTimes(10);
});

it("propagates cancellation before reading the next cursor", async () => {
  const control = new AbortController();
  const get = vi.fn().mockResolvedValueOnce({ service: scope }).mockImplementationOnce(async () => {
    control.abort();
    return { ...list, total: 2, after: "next" };
  });
  await expect(restGroupingInspector({ get }, scope)(input, control.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(2);
});

it("does not confirm a single rule if the advertised next page disappears", async () => {
  const { inspect, get } = script({ service: scope }, { ...list, total: null, after: "next" },
    { total: 1, alert_grouping_settings: [] });
  expect(await inspect(input, signal)).toMatchObject({
    state: "list_incomplete", reason: "pagination_mismatch", settingIds: ["T1"],
  });
  expect(get).toHaveBeenCalledTimes(3);
});
