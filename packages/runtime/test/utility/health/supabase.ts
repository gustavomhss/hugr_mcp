import { type Read, ReadFailure } from "../replay.js";

// https://supabase.com/docs/reference/api/v1-scrape-project-metrics
// https://raw.githubusercontent.com/supabase/supabase-grafana/main/metrics.md
// One synthetic analytics:read scrape. The scoped reader projects every sample
// of these two Prometheus gauges, stamps the scrape time and flags truncation.
// The host reserves a fixed margin on the primary. Additional backends are
// hypothetical. No pooler client counts or replica readiness are inferred.
export const host = {
  projectRef: "abcdefghijklmnopqrst", reserve: 12, asOfMs: 1_800_000_000_000,
};
const path = "/v1/projects/abcdefghijklmnopqrst/analytics/endpoints/metrics";
const args = { additional: 17 };
const labels = {
  supabase_project_ref: host.projectRef, supabase_identifier: host.projectRef,
  server: "localhost:5432", service_type: "postgresql",
};
const observed = { ...labels, metric: "pg_stat_database_num_backends", value: 67 };
const maximum = { ...labels, metric: "max_connections_connection_count", value: 100 };
const scrape = {
  capturedAtMs: 1_799_999_976_000, complete: true, samples: [observed, maximum],
  unrelated: "private-fixture",
};
export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "primary-with-reserve", args, reads: [{ path, result: scrape }],
    expected: "within_budget:projected=84:budget=88:remaining=4",
  },
  {
    name: "margin-crossed", args: { additional: 23 }, reads: [{ path, result: scrape }],
    expected: "exceeds_budget:projected=90:budget=88:remaining=-2",
  },
  {
    name: "exact-budget", args: { additional: 21 }, reads: [{ path, result: scrape }],
    expected: "within_budget:projected=88:budget=88:remaining=0",
  },
  {
    name: "missing-backends", args, reads: [{ path, result: { ...scrape, samples: [maximum] } }],
    expected: "unknown:incomplete",
  },
  {
    name: "expired-scrape", args, reads: [{ path, result: { ...scrape, capturedAtMs: 1_799_999_800_000 } }],
    expected: "unknown:stale",
  },
  {
    name: "metrics-timeout", args, reads: [{ path, result: new ReadFailure("timeout") }],
    expected: "unknown:timeout",
  },
];
