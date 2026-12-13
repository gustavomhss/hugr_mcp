// Upstream HTTP fixtures only. This file never imports an analyzer, output
// validator or expected findings; the root-authored oracles are separate.
export const PAGERDUTY_MOCK_TOKEN = "observation53_synthetic_private_token";
export const PAGERDUTY_MOCK_SCOPE = { id: "S1", name: "Checkout" };
const service = { path: "/services/S1", query: {}, body: {
  service: { id: "S1", name: "Checkout", description: PAGERDUTY_MOCK_TOKEN },
} };
const query = { "service_ids[]": "S1", total: "true", limit: "100" };
const single = { id: "T1", type: "time", services: [{ id: "S1" }], config: { timeout: 600 } };
const shared = { id: "T1", type: "time", services: [
  { id: "S2", name: "Unrelated member name" }, { id: "S1", name: "Checkout" },
], config: { timeout: 600 }, description: PAGERDUTY_MOCK_TOKEN };
const resolved = { id: "T1", type: "time", services: [{ id: "S1" }], config: { timeout: 0 } };
const list = body => ({ path: "/alert_grouping_settings", query, body });
const detail = body => ({ path: "/alert_grouping_settings/T1", query: {}, body });

function budgetSource(members) {
  // Long valid IDs amplify retained association evidence without arbitrary
  // metadata. Both API responses contain the same complete membership set.
  const services = [{ id: "S1" }, ...Array.from({ length: members - 1 }, (_, i) => ({
    id: "M" + String(i + 1).padStart(63, "0"), name: "Discarded member metadata",
  }))];
  const setting = { id: "T1", type: "time", services: services.reverse(), config: { timeout: 600 } };
  return [service, list({ alert_grouping_settings: [setting], total: 1 }),
    detail({ alert_grouping_setting: setting })];
}

export const PAGERDUTY_GROUPING_SOURCES = [
  { scenario: "configured", reads: [service,
    list({ alert_grouping_settings: [shared], total: 1, after: null, before: null }),
    detail({ alert_grouping_setting: shared }),
  ] },
  { scenario: "until_resolved", reads: [service,
    list({ alert_grouping_settings: [resolved], total: 1, after: null, before: null }),
    detail({ alert_grouping_setting: resolved }),
  ] },
  { scenario: "strategy_only", reads: [service,
    list({ alert_grouping_settings: [{ id: "T1", type: "content_based",
      services: [{ id: "S2" }, { id: "S1" }] }], total: 1 }),
    detail({ alert_grouping_setting: { id: "T1", type: "content_based",
      services: [{ id: "S1" }, { id: "S2" }], config: {} } }),
  ] },
  { scenario: "absent", reads: [service,
    list({ alert_grouping_settings: [], total: 0, after: null, before: null }),
  ] },
  { scenario: "missing_total", reads: [service,
    list({ alert_grouping_settings: [single], after: null, before: null }),
  ] },
  { scenario: "null_total", reads: [service,
    list({ alert_grouping_settings: [single], total: null, after: null, before: null }),
  ] },
  { scenario: "late_page_failure", reads: [service,
    list({ alert_grouping_settings: [single], total: 2, after: "cursor-A", before: null }),
    { path: "/alert_grouping_settings", query: { ...query, after: "cursor-A" },
      status: 403, body: { error: PAGERDUTY_MOCK_TOKEN } },
  ] },
  { scenario: "detail_mismatch", reads: [service,
    list({ alert_grouping_settings: [shared], total: 1, after: null, before: null }),
    detail({ alert_grouping_setting: { id: "T2", type: "time",
      services: [{ id: "S1" }], config: { timeout: 600 } } }),
  ] },
  { scenario: "service_malformed", reads: [{ path: "/services/S1", query: {},
    body: { service: { id: "S1", name: 42, description: PAGERDUTY_MOCK_TOKEN } },
  }] },
  { scenario: "service_mismatch", reads: [{ path: "/services/S1", query: {},
    body: { service: { id: "S2", name: "Checkout" } },
  }] },
  { scenario: "multiple_settings", reads: [service,
    list({ alert_grouping_settings: [single, { id: "T2", type: "intelligent",
      services: [{ id: "S1" }] }], total: 2, after: null, before: null }),
  ] },
  { scenario: "budget_accepted", reads: budgetSource(100) },
  { scenario: "budget_exceeded", reads: budgetSource(200) },
  { scenario: "not_configured", reads: [] },
];
