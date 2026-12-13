import { createHash } from "node:crypto";
import { z } from "zod";

const alias = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/);
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
const teamId = id.regex(/^team_/);
const deploymentId = id.regex(/^dpl_/);
const projectScope = { teamId, projectId: id.regex(/^prj_/), project: alias };
const time = z.int().min(0).max(4102444799);
const millis = z.int().min(1_000_000_000_000).max(4102444799999);
const seconds = ms => Math.floor(ms / 1000);
const coverage = z.enum(["complete", "partial", "unavailable"]);
const unique = (rows, key) => new Set(rows.map(row => row[key])).size === rows.length;
const mask = (prefix, value) => prefix + createHash("sha256").update(value).digest("hex").slice(0, 24);
function requireEvidence(ok) {
  if (!ok) throw new Error("Vercel evidence incomplete or out of scope");
}
async function read(io, o, path, schema, query = {}) {
  const { body } = await io.get(path, { teamId: o.teamId, ...query });
  const result = schema.safeParse(body);
  requireEvidence(result.success);
  return result.data;
}
const identity = o => ({ ownerId: z.literal(o.teamId), projectId: z.literal(o.projectId) });
const production = { target: z.literal("production"), customEnvironment: z.null().optional() };
const unpaged = { pagination: z.never().optional() };

const buildEnv = {
  config: z.strictObject({
    ...projectScope, baselineId: deploymentId, revisedId: deploymentId,
    from: time, through: time,
    rules: z.array(z.strictObject({
      name: z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]{0,255}$/), key: alias, required: z.boolean(),
    })).min(1).max(24),
  }).refine(o => o.baselineId !== o.revisedId && o.from <= o.through && unique(o.rules, "name") && unique(o.rules, "key")),
  scope: o => ({ project: o.project, baseline: "baseline", revised: "revised" }),
  async collect(o, io) {
    const deployments = [], manifests = [];
    const target = "production";
    for (const [deployment, remote] of [["baseline", o.baselineId], ["revised", o.revisedId]]) {
      const d = await read(io, o, `/v13/deployments/${remote}`, z.object({
        ...identity(o), ...production, id: z.literal(remote), buildingAt: millis, buildSkipped: z.literal(false),
        build: z.object({ env: z.array(z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/)).max(4096) }),
      }));
      const buildAt = seconds(d.buildingAt);
      requireEvidence(buildAt <= io.now);
      deployments.push({ id: deployment, target, buildAt });
      manifests.push({ deployment, target, at: buildAt, coverage: "complete",
        keys: o.rules.filter(r => d.build.env.includes(r.name)).map(r => r.key) });
    }
    const rules = o.rules.map(({ key, required }) => ({ key, required }));
    return { project: o.project, deployments, manifests, later: null,
      policy: { target, from: o.from, through: o.through, coverage: "complete", rules } };
  },
};

const retries = {
  config: z.strictObject({ ...projectScope, from: time }),
  scope: (o, now) => ({ project: o.project, start: o.from, end: now }),
  async collect(o, io) {
    requireEvidence(o.from <= io.now);
    const schema = z.object({
      deployments: z.array(z.object({
        ...identity(o), ...production, id: deploymentId, createdAt: millis,
        readyState: z.enum(["READY", "ERROR", "BUILDING", "INITIALIZING", "QUEUED", "CANCELED", "BLOCKED"]),
        ready: millis.nullish(), gitSource: z.object({ sha: z.string().regex(/^[0-9a-f]{40}$|^[0-9a-f]{64}$/i) }).optional(),
      })).max(48),
      pagination: z.object({ count: z.int(), next: millis.nullable() }),
    });
    // Creation windows cannot prove outcome windows. Walk the retained production history.
    let until;
    const rows = [], attempts = [];
    do {
      const page = await read(io, o, "/v7/deployments", schema, {
        projectId: o.projectId, target: "production", limit: "48", ...(until ? { until: String(until) } : {}),
      });
      const { count, next } = page.pagination;
      requireEvidence(count === page.deployments.length && (!next || (count && (!until || next < until))));
      rows.push(...page.deployments);
      requireEvidence(rows.length <= 48 && unique(rows, "id"));
      until = next;
    } while (until);
    let complete = true;
    for (const d of rows) {
      const created = seconds(d.createdAt);
      requireEvidence(created <= io.now);
      if (d.readyState === "CANCELED") continue;
      const outcome = d.readyState === "READY" ? "succeeded" : d.readyState === "ERROR" ? "failed"
        : d.readyState === "BLOCKED" ? "unknown" : "pending";
      let failure;
      if (outcome === "failed") {
        const detail = await read(io, o, `/v13/deployments/${d.id}`, z.object({
          ...identity(o), ...production, id: z.literal(d.id), readyState: z.literal("ERROR"),
          buildErrorAt: millis.nullish(),
        }));
        if (detail.buildErrorAt) failure = seconds(detail.buildErrorAt);
      }
      const at = outcome === "failed" ? failure
        : outcome === "succeeded" ? (d.ready ? seconds(d.ready) : undefined) : io.now;
      if (at === undefined || !d.gitSource) { complete = false; continue; }
      requireEvidence(at >= created && at <= io.now);
      if (at >= o.from) attempts.push({ at, outcome, target: "production",
        id: mask("d_", d.id), revision: mask("r_", d.gitSource.sha.toLowerCase()) });
    }
    return { project: o.project, from: o.from, through: io.now, coverage: complete ? "complete" : "partial", attempts };
  },
};

// Each window is an independent measurement. Never fill gaps by extrapolating
// across collection times. Normalize inclusive journals to half-open bounds here.
const historyWindows = z.int().min(2).max(16).optional();
const pick = (o, fields) => Object.fromEntries(fields.map(k => [k, o[k]]));
const historyKey = fields => o => o.historyWindows ? pick(o, [...fields, "historyWindows"]) : null;
function accumulate(io, o, schema, interval, stamp = null) {
  const current = schema.parse(pick(o, Object.keys(schema.shape)));
  if (!o.historyWindows) return { windows: [current], gap: false };
  requireEvidence(io.history);
  const { previous } = io.history;
  const saved = z.strictObject({ stamp: z.literal(stamp), windows: z.array(schema).min(1).max(o.historyWindows) });
  const windows = previous ? saved.parse(previous.value).windows : [];
  for (let i = 0; i < windows.length; i++) {
    const [start, end] = interval(windows[i]);
    requireEvidence(end <= previous.at + 1 && (!i || start >= interval(windows[i - 1])[1]));
  }
  const last = windows.at(-1);
  if (!last || interval(current)[0] >= interval(last)[1]) windows.push(current);
  else requireEvidence(JSON.stringify(current) === JSON.stringify(last));
  if (windows.length > o.historyWindows) windows.shift();
  const gap = windows.some((w, i) => i && interval(w)[0] !== interval(windows[i - 1])[1]);
  io.history.save({ stamp, windows });
  return { windows, gap };
}
const inclusive = w => [w.from, w.through + 1];
const combined = (windows, gap, field) => gap || windows.some(w => w[field] !== "complete") ? "partial" : "complete";

const bucket = z.strictObject({ requests: z.int().min(0).max(1e6), errors: z.int().min(0).max(1e6) })
  .refine(b => b.errors <= b.requests);
const trafficWindow = z.strictObject({
  start: time, end: time, canary: bucket, stable: bucket, trafficComplete: z.boolean(),
}).refine(w => w.start < w.end);
const canary = {
  evidenceFields: Object.keys(trafficWindow.shape),
  historyKey: historyKey([...Object.keys(projectScope), "stage", "index", "canaryId", "stableId"]),
  config: trafficWindow.safeExtend({
    ...projectScope, stage: alias, index: z.int().nonnegative(), canaryId: deploymentId, stableId: deploymentId, historyWindows,
  }).refine(o => o.canaryId !== o.stableId),
  scope: o => ({ project: o.project, stage: o.stage }),
  async collect(o, io) {
    const { project, stage, start, end } = o;
    const { rollingRelease } = await read(io, o, `/v1/projects/${o.projectId}/rolling-release`, z.object({
      rollingRelease: z.object({ state: z.literal("ACTIVE"), startedAt: millis, activeStage: z.object({ index: z.literal(o.index) }),
        canaryDeployment: z.object({ id: z.literal(o.canaryId) }), currentDeployment: z.object({ id: z.literal(o.stableId) }) }),
    }));
    requireEvidence(rollingRelease.startedAt <= start * 1000 && end <= io.now);
    const { runs } = await read(io, o, `/v2/deployments/${o.canaryId}/check-runs`, z.object({
      ...unpaged, runs: z.array(z.object({
        ownerId: z.literal(o.teamId), projectId: z.literal(o.projectId).optional(), deploymentId: z.literal(o.canaryId),
        id, status: z.enum(["completed", "queued", "running"]),
        conclusion: z.enum(["canceled", "failed", "neutral", "skipped", "succeeded", "timeout"]).optional(),
      })).max(40),
    }));
    requireEvidence(unique(runs, "id"));
    const roles = ["canary", "stable"];
    const { windows } = accumulate(io, o, trafficWindow, w => [w.start, w.end], rollingRelease.startedAt);
    requireEvidence(rollingRelease.startedAt <= windows[0].start * 1000);
    return {
      releasesComplete: true, trafficComplete: windows.every(w => w.trafficComplete), checksComplete: true,
      releases: roles.map(role => ({ project, stage, role, deployment: role, start: windows[0].start, end })),
      traffic: windows.flatMap(w => roles.map(role => ({
        project, deployment: role, start: w.start, end: w.end, ...w[role],
      }))),
      checks: runs.map(r => ({ project, stage, deployment: "canary", check: mask("c_", r.id),
        state: r.status !== "completed" ? "pending" : r.conclusion === "succeeded" ? "passed"
          : r.conclusion === "failed" || r.conclusion === "skipped" ? r.conclusion : "unknown" })),
    };
  },
};

const event = z.strictObject({ event: alias, at: time });
const drainWindow = z.strictObject({
  from: time, through: time, emissions: z.array(event).max(40), receipts: z.array(event.extend({ id: alias })).max(80),
  originCoverage: coverage, destinationCoverage: coverage,
}).refine(o => o.from <= o.through && [...o.emissions, ...o.receipts].every(r => r.at >= o.from && r.at <= o.through));
const drain = {
  evidenceFields: Object.keys(drainWindow.shape),
  historyKey: historyKey([...Object.keys(projectScope), "drain", "drainId"]),
  config: drainWindow.safeExtend({ ...projectScope, drain: alias, drainId: id, historyWindows }),
  scope: o => ({ project: o.project, drain: o.drain }),
  async collect(o, io) {
    const { project, drain, through } = o;
    requireEvidence(through <= io.now);
    const d = await read(io, o, `/v1/drains/${o.drainId}`, z.object({
      id: z.literal(o.drainId), ownerId: z.literal(o.teamId), teamId: z.literal(o.teamId).optional(),
      projectIds: z.array(z.literal(o.projectId)).length(1), schemas: z.object({ log: z.object({}) }),
      deliveryStats: z.object({ window: z.literal("24h"), state: z.enum(["healthy", "failing", "unknown"]) }).optional(),
    }), { includeDeliveryStats: "true" });
    const state = d.deliveryStats?.state;
    const { windows, gap } = accumulate(io, o, drainWindow, inclusive);
    const emissions = windows.flatMap(w => w.emissions), receipts = windows.flatMap(w => w.receipts);
    requireEvidence(emissions.length <= 40 && receipts.length <= 80);
    return { project, drain, from: windows[0].from, through, emissions, receipts,
      originCoverage: o.historyWindows ? combined(windows, gap, "originCoverage") : o.originCoverage,
      destinationCoverage: o.historyWindows ? combined(windows, gap, "destinationCoverage") : o.destinationCoverage,
      probe: state === "healthy" ? "positive" : state === "failing" ? "negative" : "unknown" };
  },
};

const commandRef = z.strictObject({ id: id.regex(/^cmd_/), command: alias, attempt: alias });
const commandObservation = { createdAt: time, state: z.enum(["running", "finished", "unknown"]) };
const sandboxScope = { teamId, sandbox: alias, sessionId: id.regex(/^sbx_/), capturedAt: time };
const sandbox = {
  evidenceFields: ["capturedAt", "observations"],
  config: z.union([
    z.strictObject({ ...sandboxScope, commands: z.array(commandRef.extend(commandObservation)).min(1).max(32) }),
    z.strictObject({
      ...sandboxScope, commands: z.array(commandRef).min(1).max(32),
      observations: z.array(z.strictObject({ attempt: alias, ...commandObservation })).min(1).max(32),
    }).refine(o => unique(o.observations, "attempt") && o.observations.length === o.commands.length &&
      o.commands.every(c => o.observations.some(v => v.attempt === c.attempt))),
  ]).refine(o => unique(o.commands, "id") && unique(o.commands, "attempt")),
  scope: o => ({ sandbox: o.sandbox }),
  async collect(o, io) {
    requireEvidence(o.capturedAt <= io.now);
    const rows = [], starts = [];
    for (const item of o.commands) {
      const { id, command, attempt } = item;
      const { createdAt, state } = o.observations?.find(v => v.attempt === attempt) ?? item;
      const data = await read(io, o, `/v2/sandboxes/sessions/${o.sessionId}/cmd/${id}`, z.object({
        command: z.object({ id: z.literal(id), sessionId: z.literal(o.sessionId), startedAt: millis }),
      }));
      const startedAt = seconds(data.command.startedAt);
      requireEvidence(createdAt <= startedAt && startedAt <= o.capturedAt);
      rows.push({ command, attempt, createdAt, state });
      starts.push({ command, attempt, startedAt });
    }
    return { sandbox: o.sandbox, capturedAt: o.capturedAt, commands: { coverage: "complete", rows },
      starts: { sandbox: o.sandbox, coverage: "complete", rows: starts } };
  },
};

const changeWindow = z.strictObject({
  from: time, through: time, changesCoverage: coverage,
  changes: z.array(z.strictObject({ id: alias, at: time, state: z.enum(["confirmed", "unconfirmed", "absent", "unknown"]) })).max(32),
}).refine(o => o.from <= o.through && o.changes.every(r => r.at >= o.from && r.at <= o.through));
const sso = {
  evidenceFields: Object.keys(changeWindow.shape),
  historyKey: historyKey(["teamId", "team", "userId", "user"]),
  config: changeWindow.safeExtend({ teamId, team: alias, userId: id, user: alias, at: time, historyWindows })
    .refine(o => (o.historyWindows || o.from <= o.at) && o.at <= o.through),
  scope: o => ({ team: o.team, user: o.user, at: o.at }),
  async collect(o, io) {
    const { team, user, through, at } = o;
    requireEvidence(through <= io.now && at < io.now);
    const result = await read(io, o, "/v3/events", z.object({
      ...unpaged, events: z.array(z.object({
        id, principalId: z.literal(o.userId), userId: z.literal(o.userId), createdAt: millis,
        type: z.literal("sso-login"), viaIds: z.array(z.string()).max(0).optional(),
      })).max(19),
    }), { principalId: o.userId, types: "sso-login", limit: "20",
      since: new Date(at * 1000 - 1).toISOString(), until: new Date((at + 1) * 1000).toISOString() });
    requireEvidence(unique(result.events, "id") && result.events.every(e => e.createdAt >= at * 1000 - 1 && e.createdAt <= (at + 1) * 1000));
    const rows = result.events.filter(e => seconds(e.createdAt) === at)
      .map(e => ({ team, user, id: mask("e_", e.id), at, outcome: "unknown" }));
    const { windows, gap } = accumulate(io, o, changeWindow, inclusive);
    const changes = windows.flatMap(w => w.changes.map(c => ({ ...c, team, user })));
    requireEvidence(changes.length <= 32);
    const from = windows[0].from;
    return { team, from, through, attempts: { coverage: rows.length ? "complete" : "partial", rows: at < from ? [] : rows },
      changes: { coverage: o.historyWindows ? combined(windows, gap, "changesCoverage") : o.changesCoverage, rows: changes } };
  },
};

export const collectors = {
  "vercel/broken_env_recovery_check": buildEnv,
  "vercel/deployment_failure_triage": retries,
  "vercel/canary_health_snapshot": canary,
  "vercel/log_drain_health_check": drain,
  "vercel/sandbox_incident_inspector": sandbox,
  "vercel/sso_lockout_diagnosis": sso,
};
