// Only synthetic GET replies. No network client, account configuration or model.
import { restGroupingPilot } from "./delivery.js";
import { callPilot } from "./operator.js";
import { operatorView } from "./operator-view.js";
import { replay, type Read } from "./replay.js";

const scope = { id: "S1", name: "Checkout" };
const service = { path: "/services/S1", result: { service: scope } };
const path = "/alert_grouping_settings";
const query = { "service_ids[]": "S1", limit: "100", total: "true" };
const time = { id: "T1", type: "time", services: [scope], name: "private" };
const shared = { ...time, type: "content_based", services: [{ id: "private", name: "private" }, scope],
  config: { aggregate: "all", fields: ["private"], time_window: 86400 } };

function single<T extends typeof time>(row: T, detail: T = row): Read[] {
  return [service, { path, query, result: { alert_grouping_settings: [row], total: 1 } },
    { path: path + "/T1", result: { alert_grouping_setting: detail } }];
}

export const scenarios: Record<string, Read[]> = {
  fixed: single({ ...time, config: { timeout: 600 } }),
  resolution: single({ ...time, config: { timeout: 0 } }),
  shared: single(shared, { ...shared, services: [...shared.services].reverse() }),
  empty: [service, { path, query, result: { alert_grouping_settings: [], total: 0 } }],
  unknown: [service, { path, query, result: { alert_grouping_settings: [], total: null } }],
  paged: [service, { path, query, result: { alert_grouping_settings: [time], total: 2, after: "next+/=" } },
    { path, query: { ...query, after: "next+/=" },
      result: { alert_grouping_settings: [{ ...time, id: "T2" }], before: "previous", total: 2 } }],
};

export async function runScenario(reads: Read[]) {
  const source = replay(reads);
  const tool = restGroupingPilot(source, scope);
  const args = { serviceName: scope.name };
  const view = operatorView({ name: "inspect_grouping", args });
  const result = await callPilot(tool, args);
  view.capture(result, tool.descriptor.name, args);
  return { result, reads: source.verify(), display: view.current() };
}
