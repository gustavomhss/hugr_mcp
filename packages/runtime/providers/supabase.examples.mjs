const ref = "abcdefghijklmnopqrst", project = "app", now = 1700000000, at = 1699999800;
const scope = { project, ref };
const reply = body => ({ body, headers: new Headers() });
const mockRead = (suffix, body) => async ({ path }) => {
  if (path !== "/v1/projects/" + ref + suffix) throw Error("Unexpected Supabase path");
  return reply(body);
};
// Synthetic Management API records. Use inert placeholders for the connection fields.
export function poolerConfig() {
  return { identifier: ref, pool_mode: "transaction", default_pool_size: 15, max_client_conn: 100,
    database_type: "PRIMARY", is_using_scram_auth: true, db_user: "example", db_host: "pool.invalid",
    db_port: 6543, db_name: "postgres", connection_string: "redacted", connectionString: "redacted" };
}
export function edgeFunction(id, slug) {
  return { id, slug, name: slug, status: "ACTIVE", version: 8, created_at: (at - 600) * 1000, updated_at: at * 1000 };
}
const hash = { basis: "lf", sha256: "a".repeat(64) };
const period = { start: at - 60, end: at, currency: "USD", coverage: "complete" };

export const examples = {
  "supabase/schema_deploy_gate": {
    now, query: { revision: "r2", environment: project },
    options: { ref, environment: project, manifest: { revision: "r2", coverage: "complete",
      files: [{ id: "20260101000000", hash }] }, appliedHashes: [{ id: "20260101000000", hash }] },
    mock: mockRead("/database/migrations", [{ version: "20260101000000" }, { version: "20260102000000" }]),
  },
  "supabase/pitr_restore_readiness": {
    now, query: { project, incidentAt: at, toleranceSeconds: 60 }, options: scope,
    mock: mockRead("/database/backups", { pitr_enabled: true, walg_enabled: true, region: "us-east-1",
      backups: [], physical_backup_data: { earliest_physical_backup_date_unix: at - 3600,
        latest_physical_backup_date_unix: at - 20 } }),
  },
  "supabase/connection_pool_diagnostics": {
    now, query: { project, start: at, minutes: 2, reviewAtPercent: 90 },
    options: { ...scope, pool: "principal", identifier: ref, mode: "transaction", side: "client",
      capacityUnchangedSince: at, readings: [{ minute: at, connections: 91, waiting: 1 },
        { minute: at + 60, connections: 95, waiting: 3 }] },
    mock: mockRead("/config/database/pooler", [poolerConfig()]),
  },
  "supabase/fleet_cost_audit": {
    now, query: { account: "team" },
    options: { organization: "tsrqponmlkjihgfedcba", account: "team", projects: [scope],
      before: { ...period, start: at - 120, end: at - 60, rows: [{ ref, id: "a", category: "compute", minor: 12 }] },
      after: { ...period, rows: [{ ref, id: "b", category: "compute", minor: 25 }] },
      budgets: { ...period, rows: [{ ref, minor: 20 }] } },
    mock: mockRead("", { id: ref, ref, organization_id: "tsrqponmlkjihgfedcba", organization_slug: "tsrqponmlkjihgfedcba",
      name: project, region: "us-east-1", created_at: "2023-10-01T00:00:00Z", status: "ACTIVE_HEALTHY",
      database: { host: "db.invalid", version: "15.1.0.100", postgres_engine: "15", release_channel: "ga" } }),
  },
  "supabase/incident_triage": {
    now, query: { project, release: "r2" },
    options: { ...scope, release: "r2", at, minutesPerSide: 2, logCoverage: "complete",
      functions: [{ fn: "worker", slug: "my-worker" }] },
    async mock({ path, query }) {
      const before = query.iso_timestamp_end === new Date(at * 1000).toISOString();
      return mockRead("/analytics/endpoints/logs", { result: [
        { executions: "50", errors: before ? "1" : "4", invalid: "0", versions: "1", observed: before ? "7" : "8" },
      ] })({ path });
    },
  },
};
