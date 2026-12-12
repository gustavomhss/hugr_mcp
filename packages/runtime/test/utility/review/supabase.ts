import { type Read, ReadFailure } from "../replay.js";

// https://supabase.com/docs/reference/api/v1-scrape-project-metrics
// https://raw.githubusercontent.com/supabase/supabase-grafana/main/metrics.md
// https://docs.postgrest.org/en/v16/references/observability.html#metrics
// The scoped reader projects all series for three PostgREST gauges from one
// synthetic scrape and stamps capture time and completeness. Max minus available
// is a utilization proxy, independent of waiting requests and client sessions.
export const host = { projectRef: "abcdefghijklmnopqrst", asOfMs: 1_800_000_000_000 };
const path = "/v1/projects/abcdefghijklmnopqrst/analytics/endpoints/metrics";
const args = { reviewAtPercent: 80 };
const labels = {
  supabase_project_ref: host.projectRef, supabase_identifier: host.projectRef, service_type: "postgrest",
};
const maximum = { ...labels, metric: "pgrst_db_pool_max", value: 24 };
const available = { ...labels, metric: "pgrst_db_pool_available", value: 3 };
const waiting = { ...labels, metric: "pgrst_db_pool_waiting", value: 2 };
const scrape = {
  capturedAtMs: 1_799_999_970_000, complete: true, samples: [available, waiting, maximum],
  unrelated: "private-fixture",
};
export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "postgrest-pool-with-waiters", args, reads: [{ path, result: scrape }],
    expected: "PostgREST one scrape: 21/24 connection slots unavailable (87.50% >= 80%), 2 waiting requests, client count unknown",
  },
  {
    name: "idle-pool", args, reads: [{ path, result: {
      ...scrape, samples: [maximum, { ...available, value: 24 }, { ...waiting, value: 0 }],
    } }],
    expected: "PostgREST one scrape: 0/24 connection slots unavailable (0.00% < 80%), 0 waiting requests, client count unknown",
  },
  {
    name: "threshold-without-queue-gauge", args: { reviewAtPercent: 75 },
    reads: [{ path, result: { ...scrape, samples: [maximum, { ...available, value: 6 }] } }],
    expected: "PostgREST one scrape: 18/24 connection slots unavailable (75.00% >= 75%), waiting requests unknown, client count unknown",
  },
  {
    name: "no-availability-gauge", args, reads: [{ path, result: { ...scrape, samples: [maximum, waiting] } }],
    expected: "PostgREST utilization unknown: incomplete",
  },
  {
    name: "expired-pool-sample", args, reads: [{ path, result: { ...scrape, capturedAtMs: 1_799_999_879_999 } }],
    expected: "PostgREST utilization unknown: stale",
  },
  {
    name: "pool-scrape-timeout", args, reads: [{ path, result: new ReadFailure("timeout") }],
    expected: "PostgREST utilization unknown: timeout",
  },
];
