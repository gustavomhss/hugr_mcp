import { z } from "zod";

const ref = z.string().regex(/^[a-z]{20}$/);
const alias = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
const projectScope = { ref, project: alias };
const time = z.int().min(0).max(4102444799);
const minute = time.multipleOf(60);
const count = z.int().min(0).max(1_000_000_000);
const coverage = z.enum(["complete", "partial"]);
const unique = values => new Set(values).size === values.length;
const requireEvidence = ok => {
  if (!ok) throw Error("Supabase evidence incomplete or inconsistent");
};

// These GETs have no documented pagination. Reject unexpected continuations.
async function read(io, ref, suffix, schema, query) {
  const { body, headers } = await io.get('/v1/projects/' + ref + suffix, query);
  requireEvidence(!headers.has('link') && !headers.has('content-range') &&
    !headers.has('x-next-page') && !body?.has_more && !body?.next_cursor);
  const parsed = schema.safeParse(body);
  requireEvidence(parsed.success);
  return parsed.data;
}

const backups = z.object({
  pitr_enabled: z.boolean(),
  physical_backup_data: z.object({
    earliest_physical_backup_date_unix: time.optional(),
    latest_physical_backup_date_unix: time.optional(),
  }),
});
const recovery = {
  config: z.strictObject(projectScope),
  scope: ({ project }) => ({ project }),
  async collect({ project, ref }, io) {
    const report = await read(io, ref, '/database/backups', backups);
    const { earliest_physical_backup_date_unix: start, latest_physical_backup_date_unix: end } = report.physical_backup_data;
    const base = { project, capturedAt: io.now, through: io.now };
    if (!report.pitr_enabled || !start || !end)
      return { ...base, coverage: "unavailable", intervals: [] };
    requireEvidence(start <= end && end <= io.now);
    return { ...base, coverage: "complete", intervals: [{ id: "pitr", start, end }] };
  },
};

const version = z.string().regex(/^[0-9]{1,40}$/);
const hash = z.strictObject({ basis: z.enum(["lf", "bytes"]), sha256: z.string().regex(/^[a-f0-9]{64}$/) });
const migrations = {
  config: z.strictObject({
    ref, environment: alias,
    manifest: z.strictObject({ revision: alias, coverage,
      files: z.array(z.strictObject({ id: version, hash: hash.nullable() })).max(24) }),
    appliedHashes: z.array(z.strictObject({ id: version, hash })).max(24).default([]),
  }).refine(o => unique(o.appliedHashes.map(r => r.id))),
  scope: ({ environment, manifest }) => ({ environment, revision: manifest.revision }),
  async collect({ ref, environment, manifest, appliedHashes }, io) {
    const rows = await read(io, ref, '/database/migrations', z.array(z.object({ version })).max(24));
    const hashes = new Map(appliedHashes.map(r => [r.id, r.hash]));
    requireEvidence(appliedHashes.every(r => rows.some(x => x.version === r.id)));
    const records = rows.map(({ version: id }) => ({ id, state: "applied", hash: hashes.get(id) ?? null }));
    return { manifest, history: { environment, coverage: "complete", capturedAt: io.now, records } };
  },
};

const pool = {
  config: z.strictObject({
    ...projectScope, pool: alias.max(24), identifier: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    mode: z.enum(["transaction", "session"]), side: z.enum(["client", "server"]),
    capacityUnchangedSince: minute,
    readings: z.array(z.strictObject({ minute, connections: count.nullable(), waiting: count.nullable() })).min(1).max(10),
  }),
  scope: ({ project }) => ({ project }),
  async collect(o, io) {
    const rows = await read(io, o.ref, '/config/database/pooler', z.array(z.object({
      identifier: z.string(), pool_mode: z.enum(["transaction", "session"]),
      default_pool_size: count.nullable(), max_client_conn: count.nullable(),
    })).max(100));
    const matches = rows.filter(r => r.identifier === o.identifier && r.pool_mode === o.mode);
    requireEvidence(matches.length === 1 && o.readings.every(r =>
      r.minute >= o.capacityUnchangedSince && r.minute + 60 <= io.now));
    const capacity = o.side === "client" ? matches[0].max_client_conn : matches[0].default_pool_size;
    requireEvidence(capacity !== null);
    const series = { pool: o.pool, side: o.side };
    const utilization = [], queues = [];
    for (const { minute, connections, waiting } of o.readings) {
      if (connections !== null) utilization.push({ ...series, minute, connections, capacity });
      if (waiting !== null) queues.push({ ...series, minute, waiting });
    }
    return { project: o.project, series: [series],
      utilization: { coverage: "complete", rows: utilization }, queues: { coverage: "complete", rows: queues } };
  },
};

const minor = z.int().min(0).max(1_000_000_000_000);
const period = { start: time, end: time, currency: z.string().regex(/^[A-Z]{3}$/),
  coverage: z.enum(["complete", "partial", "unavailable"]) };
const statement = z.strictObject({ ...period, rows: z.array(z.strictObject({
  id: alias, category: alias, ref: ref.nullable(), minor,
})).max(24) });
const fleet = {
  config: z.strictObject({
    account: alias, organization: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    projects: z.array(z.strictObject(projectScope)).min(1).max(24),
    before: statement, after: statement,
    budgets: z.strictObject({ ...period, rows: z.array(z.strictObject({ ref, minor })).max(24) }),
  }).refine(o => {
    const refs = o.projects.map(p => p.ref);
    const referenced = new Set([...o.before.rows, ...o.after.rows, ...o.budgets.rows].map(r => r.ref).filter(Boolean));
    return unique(refs) && unique(o.projects.map(p => p.project)) &&
      refs.length === referenced.size && refs.every(r => referenced.has(r));
  }),
  scope: ({ account }) => ({ account }),
  async collect(o, io) {
    const aliases = new Map();
    for (const { ref, project } of o.projects) {
      await read(io, ref, '', z.object({ ref: z.literal(ref), organization_slug: z.literal(o.organization) }));
      aliases.set(ref, project);
    }
    const bind = p => ({ ...p, rows: p.rows.map(({ ref, ...line }) =>
      ({ ...line, project: ref === null ? null : aliases.get(ref) })) });
    return { account: o.account, before: bind(o.before), after: bind(o.after), budgets: bind(o.budgets) };
  },
};

// Fixed ClickHouse aggregate, one row per exact route and half-window.
// Bounds also appear in SQL to exclude the end instant regardless of API rounding.
const aggregateCount = z.union([z.int(), z.string().regex(/^[0-9]{1,7}$/).transform(Number)])
  .pipe(z.int().min(0).max(1_000_000));
const aggregate = z.object({
  error: z.null().optional(),
  result: z.array(z.object({ executions: aggregateCount, errors: aggregateCount, invalid: aggregateCount,
    versions: aggregateCount, observed: z.string() })).length(1),
});
const iso = seconds => new Date(seconds * 1000).toISOString();
const incident = {
  config: z.strictObject({
    ...projectScope, release: alias, at: minute, minutesPerSide: z.int().min(1).max(720),
    logCoverage: coverage,
    functions: z.array(z.strictObject({ fn: alias, slug: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) })).min(1).max(12),
  }).refine(o => unique(o.functions.map(f => f.fn)) && unique(o.functions.map(f => f.slug))),
  scope: ({ project, release }) => ({ project, release }),
  async collect(o, io) {
    const { at, project } = o;
    const start = at - o.minutesPerSide * 60, end = at + o.minutesPerSide * 60;
    requireEvidence(start >= 0 && end <= io.now);
    const buckets = [];
    let complete = o.logCoverage === "complete";
    for (const { fn, slug } of o.functions) {
      for (const [a, b] of [[start, at], [at, end]]) {
        const sql = `SELECT count() AS executions,
 countIf(toInt32OrZero(log_attributes['response.status_code']) BETWEEN 500 AND 599) AS errors,
 countIf(toInt32OrZero(log_attributes['response.status_code']) NOT BETWEEN 100 AND 599) AS invalid,
 uniqExact(log_attributes['version']) AS versions, min(log_attributes['version']) AS observed
FROM logs WHERE source = 'function_edge_logs'
 AND log_attributes['request.pathname'] = '/functions/v1/${slug}'
 AND timestamp >= toDateTime(${a}) AND timestamp < toDateTime(${b})`;
        const { result: [row] } = await read(io, o.ref, '/analytics/endpoints/logs', aggregate,
          { sql, iso_timestamp_start: iso(a), iso_timestamp_end: iso(b) });
        requireEvidence(row.errors + row.invalid <= row.executions && row.versions <= row.executions);
        if (!row.executions || row.invalid || row.versions !== 1 || !/^[0-9]{1,32}$/.test(row.observed)) {
          complete = false;
          continue;
        }
        buckets.push({ fn, start: a, end: b, version: row.observed, executions: row.executions, errors: row.errors });
      }
    }
    return { project, releases: [{ id: o.release, at }], start, end, coverage: complete ? "complete" : "partial", buckets };
  },
};

export const collectors = {
  "supabase/schema_deploy_gate": migrations,
  "supabase/connection_pool_diagnostics": pool,
  "supabase/fleet_cost_audit": fleet,
  "supabase/incident_triage": incident,
  "supabase/pitr_restore_readiness": recovery,
};
