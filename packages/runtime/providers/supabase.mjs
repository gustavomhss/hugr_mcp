import { createHash } from "node:crypto";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";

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

const masked = (kind, value) => kind + "_" + createHash("sha256").update(value).digest("hex").slice(0, 24);

// Project GETs have no documented pagination. Organization inventory checks totals separately.
async function read(io, ref, suffix, schema, query) {
  return checkedResponse(await io.get('/v1/projects/' + ref + suffix, query), schema);
}

export function checkedResponse({ body, headers }, schema) {
  requireEvidence(!["link", "content-range", "x-next-page", "x-next-cursor"].some(h => headers.has(h)));
  requireEvidence(!body?.has_more && !body?.next_cursor && !body?.next && !body?.truncated && !body?.error);
  const parsed = schema.safeParse(body);
  requireEvidence(parsed.success);
  return parsed.data;
}

const backups = z.object({
  pitr_enabled: z.boolean(),
  physical_backup_data: z.object({
    earliest_physical_backup_date_unix: time.nullish(),
    latest_physical_backup_date_unix: time.nullish(),
  }).nullish(),
});
const recoveryProject = ({ ref, project }) => project ?? masked("p", ref);
const recovery = {
  config: z.strictObject({ ref, project: alias.optional() }),
  scope: o => ({ project: recoveryProject(o) }),
  async collect(o, io) {
    const report = await read(io, o.ref, '/database/backups', backups);
    const { earliest_physical_backup_date_unix: start, latest_physical_backup_date_unix: end } = report.physical_backup_data ?? {};
    const base = { project: recoveryProject(o), capturedAt: io.now, through: io.now };
    if (!report.pitr_enabled || !start || !end)
      return { ...base, coverage: "unavailable", intervals: [] };
    requireEvidence(start <= end && end <= io.now);
    return { ...base, coverage: "complete", intervals: [{ id: "pitr", start, end }] };
  },
};

const version = z.string().regex(/^[0-9]{1,40}$/);
const hash = z.strictObject({ basis: z.enum(["lf", "bytes"]), sha256: z.string().regex(/^[a-f0-9]{64}$/) });
const migrations = {
  evidenceFields: ["manifest", "appliedHashes", "negativeReceipt"],
  config: z.strictObject({
    ref, environment: alias,
    manifest: z.union([
      z.strictObject({ revision: alias, coverage,
        files: z.array(z.strictObject({ id: version, hash: hash.nullable() })).max(24) }),
      z.strictObject({ revision: alias, coverage: coverage.default("partial"), versions: z.array(version).max(24) }),
    ]),
    negativeReceipt: z.strictObject({
      ref, environment: alias, capturedAt: time.min(1),
      versions: z.array(version).min(1).max(24).refine(unique),
    }).optional(),
    appliedHashes: z.array(z.strictObject({ id: version, hash })).max(24).default([]),
  }).refine(o => unique(o.appliedHashes.map(r => r.id))),
  scope: ({ environment, manifest }) => ({ environment, revision: manifest.revision }),
  async collect({ ref, environment, manifest, appliedHashes, negativeReceipt }, io) {
    if (negativeReceipt) {
      const planned = new Set(manifest.versions ?? manifest.files.map(f => f.id));
      requireEvidence(negativeReceipt.ref === ref && negativeReceipt.environment === environment &&
        negativeReceipt.capturedAt === io.now && negativeReceipt.versions.every(id => planned.has(id)));
    }
    const rows = await read(io, ref, '/database/migrations', z.array(z.object({ version })).max(24));
    const hashes = new Map(appliedHashes.map(r => [r.id, r.hash]));
    requireEvidence(appliedHashes.every(r => rows.some(x => x.version === r.id)));
    const records = rows.map(({ version: id }) => ({ id, state: "applied", hash: hashes.get(id) ?? null }));
    const plan = manifest.files ? manifest : { revision: manifest.revision, coverage: manifest.coverage,
      files: manifest.versions.map(id => ({ id, hash: null })) };
    return { manifest: plan, history: { environment, coverage: "complete", capturedAt: io.now, records,
      ...(negativeReceipt && { confirmedAbsent: negativeReceipt.versions }) } };
  },
};

const sample = z.strictObject({ minute, connections: count.nullable(), waiting: count.nullable() });
const consecutive = z.strictObject({
  start: minute.max(4_102_444_200),
  samples: z.array(z.tuple([count.nullable(), count.nullable()]).describe("[connections, waiting] per minute")).min(1).max(10),
});
const poolHistory = z.strictObject({ readings: z.array(sample.extend({ capacity: count })).max(40) });
const identifiedHistory = poolHistory.extend({ identity: alias });
const poolIdentifier = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
function rollingReadings(io, current, identity) {
  requireEvidence(io.history);
  const { previous } = io.history;
  const schema = identity ? identifiedHistory : poolHistory;
  const saved = previous && schema.parse(previous.value);
  requireEvidence(!saved || saved.identity === identity);
  const prior = saved?.readings ?? [];
  requireEvidence(prior.every(row => row.minute + 60 <= previous.at));
  const cutoff = Math.floor(io.now / 60) * 60 - 600;
  requireEvidence(current.every(row => row.minute >= cutoff));
  // Deduplicate only exact repeats. Conflicts must reach the decision analyzer.
  const readings = [];
  for (const row of [...prior, ...current]) {
    if (row.minute >= cutoff && !readings.some(r => isDeepStrictEqual(r, row))) readings.push(row);
  }
  io.history.save(schema.parse(identity ? { readings, identity } : { readings }));
  return readings;
}

const pool = {
  evidenceFields: ["readings", "capacityUnchangedSince"],
  historyKey: ({ rolling, ref, project, pool, identifier, mode, side }) =>
    rolling ? { ref, project, pool, identifier, mode, side } : null,
  config: z.strictObject({
    ...projectScope, pool: alias.max(24), identifier: z.union([poolIdentifier, z.strictObject({ uniqueByMode: z.literal(true) })]),
    mode: z.enum(["transaction", "session"]), side: z.enum(["client", "server"]),
    capacityUnchangedSince: minute,
    rolling: z.literal(true).optional(),
    readings: z.union([z.array(sample).min(1).max(10), consecutive]),
  }),
  scope: ({ project, readings, rolling }) => rolling || Array.isArray(readings) ? { project }
    : { project, start: readings.start, minutes: readings.samples.length },
  async collect(o, io) {
    const readings = Array.isArray(o.readings) ? o.readings : o.readings.samples.map(([connections, waiting], i) =>
      ({ minute: o.readings.start + i * 60, connections, waiting }));
    requireEvidence(readings.every(r => r.minute >= o.capacityUnchangedSince && r.minute + 60 <= io.now));
    const rows = await read(io, o.ref, '/config/database/pooler', z.array(z.object({
      identifier: z.string(), pool_mode: z.enum(["transaction", "session"]),
      default_pool_size: count.nullable(), max_client_conn: count.nullable(),
    })).max(100));
    const discover = typeof o.identifier !== "string";
    const matches = rows.filter(r => (discover || r.identifier === o.identifier) && r.pool_mode === o.mode);
    requireEvidence(matches.length === 1);
    if (discover) requireEvidence(poolIdentifier.safeParse(matches[0].identifier).success);
    const identity = discover ? masked("pool", matches[0].identifier) : undefined;
    const capacity = o.side === "client" ? matches[0].max_client_conn : matches[0].default_pool_size;
    requireEvidence(capacity !== null);
    const series = { pool: o.pool, side: o.side };
    const utilization = [], queues = [];
    const current = readings.map(row => ({ ...row, capacity }));
    for (const { minute, connections, waiting, capacity } of o.rolling ? rollingReadings(io, current, identity) : current) {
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
const savedStatement = z.strictObject({ ...period, rows: z.array(z.strictObject({
  id: alias, category: alias, project: alias.nullable(), minor,
})).max(24) }).refine(s => s.start < s.end && (s.coverage !== "unavailable" || !s.rows.length));
const fleetHistory = z.strictObject({ before: savedStatement, after: savedStatement });

function adjacent(before, after) {
  return before.end === after.start && before.end - before.start === after.end - after.start &&
    before.currency === after.currency;
}

const missingBaseline = after => ({
  start: after.start - (after.end - after.start), end: after.start,
  currency: after.currency, coverage: "unavailable", rows: [],
});

function previousStatement(io, aliases, after, budgets) {
  requireEvidence(io.history &&
    budgets.start === after.start && budgets.end === after.end && budgets.currency === after.currency);
  const { previous } = io.history;
  const old = previous && fleetHistory.parse(previous.value);
  if (old) {
    const allowed = new Set(aliases.values());
    requireEvidence(adjacent(old.before, old.after) && old.after.end <= previous.at &&
      [...old.before.rows, ...old.after.rows].every(r => r.project === null || allowed.has(r.project)));
    if (old.after.start === after.start) {
      requireEvidence(isDeepStrictEqual(old.after, after));
      return old.before;
    }
    requireEvidence(after.start >= old.after.end);
  }
  // Only an immediately preceding statement supports a comparison. A missing
  // baseline still lets the analyzer report current charges and budget excess.
  const before = old && adjacent(old.after, after) ? old.after : missingBaseline(after);
  io.history.save(fleetHistory.parse({ before, after }));
  return before;
}

const referencedProjects = o => new Set([...(o.before?.rows ?? []), ...o.after.rows, ...(o.budgets?.rows ?? [])]
  .map(r => r.ref).filter(Boolean));

async function organizationProjects(o, io) {
  // Never turn refs from evidence files into HTTP requests.
  const page = checkedResponse(await io.get("/v1/organizations/" + o.organization + "/projects",
    { offset: "0", limit: "24" }), z.object({
    projects: z.array(z.object({ ref })).min(1).max(24),
    pagination: z.strictObject({ count: z.int().min(1).max(24), limit: z.literal(24), offset: z.literal(0) }),
  }));
  const aliases = new Map(page.projects.map(({ ref }) => [ref, masked("p", ref)]));
  requireEvidence(page.projects.length === page.pagination.count && aliases.size === page.projects.length &&
    unique([...aliases.values()]) && [...referencedProjects(o)].every(ref => aliases.has(ref)));
  return aliases;
}

const fleet = {
  evidenceFields: ["before", "after", "budgets"],
  historyKey: ({ rolling, organization, account, projects }) => rolling ?
    { organization, account, projects: !Array.isArray(projects) ? projects : [...projects].sort((a, b) => a.ref.localeCompare(b.ref)) } : null,
  config: z.strictObject({
    account: alias, organization: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    projects: z.union([z.array(z.strictObject(projectScope)).min(1).max(24), z.literal("organization")]),
    rolling: z.literal(true).optional(), before: z.union([statement, z.literal("unavailable")]).optional(), after: statement,
    budgets: z.strictObject({ ...period, rows: z.array(z.strictObject({ ref, minor })).max(24) }).optional(),
  }).refine(o => {
    if (Boolean(o.rolling) !== !o.before) return false;
    if (o.before === "unavailable" && (o.after.start >= o.after.end || missingBaseline(o.after).start < 0)) return false;
    const referenced = referencedProjects(o);
    if (o.projects === "organization") return referenced.size <= 24 && (o.rolling || referenced.size > 0);
    const refs = o.projects.map(p => p.ref);
    return unique(refs) && unique(o.projects.map(p => p.project)) &&
      (o.rolling || refs.length === referenced.size) && [...referenced].every(r => refs.includes(r));
  }),
  scope: ({ account }) => ({ account }),
  async collect(o, io) {
    for (const period of [o.before, o.after, o.budgets]) {
      if (period && period !== "unavailable") requireEvidence(period.start < period.end && period.end <= io.now);
    }
    const aliases = o.projects === "organization" ? await organizationProjects(o, io) : new Map();
    if (Array.isArray(o.projects)) for (const { ref, project } of o.projects) {
      await read(io, ref, '', z.object({ ref: z.literal(ref), organization_slug: z.literal(o.organization) }));
      aliases.set(ref, project);
    }
    const bind = p => ({ ...p, rows: p.rows.map(({ ref, ...line }) =>
      ({ ...line, project: ref === null ? null : aliases.get(ref) })) });
    const after = bind(o.after);
    const budgets = o.budgets ? bind(o.budgets) : { ...after, coverage: "unavailable", rows: [] };
    const before = o.rolling ? previousStatement(io, aliases, after, budgets)
      : o.before === "unavailable" ? missingBaseline(after) : bind(o.before);
    return { account: o.account, before, after, budgets };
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
const slug = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
async function projectFunctions(io, ref) {
  const rows = await read(io, ref, "/functions", z.array(z.object({ slug })).min(1).max(12));
  const functions = rows.map(r => r.slug).sort().map(slug => ({ slug, fn: masked("fn", slug) }));
  requireEvidence(unique(functions.map(f => f.fn)));
  return functions;
}

const incident = {
  config: z.strictObject({
    ...projectScope, release: alias, at: minute, minutesPerSide: z.int().min(1).max(720),
    logCoverage: coverage.default("partial"),
    functions: z.union([z.literal("project"), z.strictObject({ slug }), z.array(z.strictObject({ fn: alias, slug })).min(1).max(12)
      .refine(rows => unique(rows.map(f => f.fn)) && unique(rows.map(f => f.slug)))]),
  }),
  scope: ({ project, release }) => ({ project, release }),
  async collect(o, io) {
    const { at, project } = o;
    const start = at - o.minutesPerSide * 60, end = at + o.minutesPerSide * 60;
    requireEvidence(start >= 0 && end <= io.now);
    const buckets = [], gaps = [];
    const functions = o.functions === "project" ? await projectFunctions(io, o.ref)
      : Array.isArray(o.functions) ? o.functions : [{ slug: o.functions.slug, fn: masked("fn", o.functions.slug) }];
    for (const { fn, slug } of functions) {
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
        const issue = !row.executions ? "no_traffic" : row.invalid ? "invalid_status"
          : row.versions > 1 ? "mixed_versions" : !row.versions || !/^[0-9]{1,32}$/.test(row.observed) ? "invalid_version" : null;
        if (issue) {
          gaps.push({ fn, start: a, end: b, issue });
          continue;
        }
        buckets.push({ fn, start: a, end: b, version: row.observed, executions: row.executions, errors: row.errors });
      }
    }
    // Host retention coverage is independent of function-specific quality gaps.
    return { project, releases: [{ id: o.release, at }], start, end,
      coverage: o.logCoverage === "complete" ? "complete" : "partial", buckets, ...(gaps.length && { gaps }) };
  },
};

export const collectors = {
  "supabase/schema_deploy_gate": migrations,
  "supabase/connection_pool_diagnostics": pool,
  "supabase/fleet_cost_audit": fleet,
  "supabase/incident_triage": incident,
  "supabase/pitr_restore_readiness": recovery,
};
