import { ReadFailure, type Read } from "./replay.js";

export const groupingCases = [
  // Scenario, legacy projection, independent operator answer.
  ["configured", "time:300", "time:300"],
  ["empty", "absent", "absent"],
  ["timeout", "absent", "list_unavailable"],
  ["detail_failure", "absent", "detail_unavailable"],
] as const;

export type GroupingScenario = typeof groupingCases[number][0];

export function groupingReads(scenario: GroupingScenario): Read[] {
  const service = {
    id: "s1", name: "Checkout", status: "active", alert_creation: "create_alerts_and_incidents",
    teams: [], escalation_policy: { id: "p", name: "team" }, created_at: "2026-01-01T00:00:00Z",
    incident_urgency_rule: { type: "constant" }, alert_grouping_parameters: null,
  };
  const ref = { id: "t1", name: "A", type: "time", service: { id: "s1" } };
  const detail = {
    ...ref, service: { id: "s1", type: "service_reference" },
    config: { time_window: 300, fields: [], aggregate: null },
  };
  return [
    { path: "/services", query: { query: "Checkout" }, result: { services: [service], total: 1 } },
    { path: "/services/s1", result: { service } },
    {
      path: "/alert_grouping_settings", query: { "service_ids[]": "s1" },
      result: scenario === "timeout" ? new ReadFailure("timeout") : {
        alert_grouping_settings: scenario === "empty" ? [] : [ref], more: false,
      },
    },
    ...(["configured", "detail_failure"].includes(scenario) ? [{
      path: "/alert_grouping_settings/t1",
      result: scenario === "detail_failure" ? new ReadFailure("unavailable")
        : { alert_grouping_setting: detail },
    }] : []),
  ];
}
