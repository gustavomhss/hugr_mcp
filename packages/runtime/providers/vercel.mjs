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
const fullSha = z.string().regex(/^[0-9a-f]{40}$|^[0-9a-f]{64}$/i);
// Same commit alias for verified full SHAs across approved event readers.
export function revisionAlias(sha) {
  return mask("r_", fullSha.parse(sha).toLowerCase());
}
function requireEvidence(ok) {
  if (!ok) throw new Error("Vercel evidence incomplete or out of scope");
}
async function read(io, o, path, schema, query = {}) {
  // getTeamMembers takes the team ID only in the path.
  const params = path === `/v3/teams/${o.teamId}/members` ? query : { teamId: o.teamId, ...query };
  const { body, headers } = await io.get(path, params);
  requireEvidence(!headers?.link && !headers?.get?.("link"));
  const result = schema.safeParse(body);
  requireEvidence(result.success);
  return result.data;
}
const identity = o => ({ ownerId: z.literal(o.teamId), projectId: z.literal(o.projectId) });
const production = { target: z.literal("production"), customEnvironment: z.null().optional() };
const unpaged = { pagination: z.never().optional() };

const hostname = z.string().max(253).regex(/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/);
const buildPair = {
  ...projectScope, baselineId: deploymentId.optional(), revisedId: deploymentId.optional(),
  baselineHost: hostname.optional(), revisedHost: hostname.optional(),
  laterId: deploymentId.optional(), laterHost: hostname.optional(),
};
const variable = z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]{0,255}$/);
const buildEnv = {
  config: z.union([
    z.strictObject({ ...buildPair, from: time, through: time,
      rules: z.array(z.strictObject({ name: variable, key: alias, required: z.boolean() })).min(1).max(24),
    }).refine(o => o.from <= o.through && unique(o.rules, "name") && unique(o.rules, "key")),
    z.strictObject({ ...buildPair, requiredAtBoth: z.array(variable).min(1).max(24) })
      .refine(o => new Set(o.requiredAtBoth).size === o.requiredAtBoth.length),
  ]).refine(o => Boolean(o.baselineId) !== Boolean(o.baselineHost) &&
    Boolean(o.revisedId) !== Boolean(o.revisedHost) && !(o.laterId && o.laterHost) &&
    new Set([o.baselineId ?? o.baselineHost, o.revisedId ?? o.revisedHost, o.laterId ?? o.laterHost]).size === 3),
  scope: o => ({ project: o.project, baseline: "baseline", revised: "revised" }),
  async collect(o, io) {
    const deployments = [], manifests = [];
    const target = "production";
    const policy = o.rules ?? o.requiredAtBoth.map((name, i) => ({ name, key: "key" + (i + 1), required: true }));
    const ids = new Set();
    let later = null;
    for (const deployment of ["baseline", "revised", "later"]) {
      const host = o[deployment + "Host"];
      const remote = host ?? o[deployment + "Id"];
      if (!remote) continue;
      const d = await read(io, o, `/v13/deployments/${remote}`, z.object({
        ...identity(o), ...production, ...(host ? { id: deploymentId, url: z.literal(host) } : { id: z.literal(remote) }),
        buildingAt: millis, buildSkipped: z.literal(false),
        build: z.object({ env: z.array(z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/)).max(4096) }),
      }));
      requireEvidence(!ids.has(d.id));
      ids.add(d.id);
      const buildAt = seconds(d.buildingAt);
      requireEvidence(buildAt <= io.now);
      const capture = { target, at: buildAt, coverage: "complete",
        keys: policy.filter(r => d.build.env.includes(r.name)).map(r => r.key) };
      if (deployment === "later") {
        requireEvidence(deployments[0].buildAt < deployments[1].buildAt && deployments[1].buildAt < buildAt &&
          (o.from === undefined || (o.from <= deployments[0].buildAt && buildAt <= o.through)));
        later = { ...capture, build: true };
      } else {
        deployments.push({ id: deployment, target, buildAt });
        manifests.push({ deployment, ...capture });
      }
    }
    const rules = policy.map(({ key, required }) => ({ key, required }));
    return { project: o.project, deployments, manifests, later,
      policy: { target, from: o.from ?? deployments[0].buildAt, through: o.through ?? later?.at ?? deployments[1].buildAt,
        coverage: "complete", rules } };
  },
};

const outcomeStart = (o, now) => o.from ?? now - o.lookbackSeconds;
const retries = {
  config: z.union([
    z.strictObject({ ...projectScope, from: time }),
    z.strictObject({ teamId, project: alias, projectName: id, from: time }),
    z.strictObject({ ...projectScope, lookbackSeconds: time.min(1) }),
    z.strictObject({ teamId, project: alias, projectName: id, lookbackSeconds: time.min(1) }),
  ]),
  scope: (o, now) => ({ project: o.project, start: outcomeStart(o, now), end: now }),
  async collect(o, io) {
    const from = outcomeStart(o, io.now);
    requireEvidence(from >= 0 && from <= io.now);
    if (o.projectName) {
      const project = await read(io, o, `/v9/projects/${o.projectName}`, z.object({
        accountId: z.literal(o.teamId), name: z.literal(o.projectName), id: projectScope.projectId,
      }));
      o = { ...o, projectId: project.id };
    }
    const schema = z.object({
      deployments: z.array(z.object({
        ...identity(o), ...production, id: deploymentId, createdAt: millis,
        readyState: z.enum(["READY", "ERROR", "BUILDING", "INITIALIZING", "QUEUED", "CANCELED", "BLOCKED", "DELETED"]),
        ready: millis.nullish(), gitSource: z.object({ sha: fullSha.optional() }).optional(),
      })).max(48),
      pagination: z.object({ count: z.int(), next: millis.nullable() }),
    });
    // Creation windows cannot prove outcome windows. Walk the retained production history.
    // Keep room for detail reads within the transport's 32-call ceiling.
    let remaining = o.projectName ? 31 : 32;
    let until, pages = 0;
    const rows = [], attempts = [], seen = new Set();
    do {
      const page = await read(io, o, "/v7/deployments", schema, {
        projectId: o.projectId, target: "production", limit: "48", ...(until ? { until: String(until) } : {}),
      });
      const { count, next } = page.pagination;
      requireEvidence(count === page.deployments.length && (!next || (count && (!until || next < until))));
      for (const d of page.deployments) {
        requireEvidence(!seen.has(d.id));
        seen.add(d.id);
        rows.push(d);
      }
      pages++;
      remaining--;
      until = next;
    } while (until && pages < 8);
    let complete = !until;
    for (const d of rows) {
      const created = seconds(d.createdAt);
      requireEvidence(created <= io.now);
      if (d.readyState === "CANCELED") continue;
      if (d.readyState === "DELETED") { complete = false; continue; }
      const outcome = d.readyState === "READY" ? "succeeded" : d.readyState === "ERROR" ? "failed"
        : d.readyState === "BLOCKED" ? "unknown" : "pending";
      let failure;
      if (outcome === "failed") {
        if (!remaining) { complete = false; continue; }
        remaining--;
        const detail = await read(io, o, `/v13/deployments/${d.id}`, z.object({
          ...identity(o), ...production, id: z.literal(d.id), readyState: z.literal("ERROR"),
          buildErrorAt: millis.nullish(),
        }));
        if (detail.buildErrorAt) failure = seconds(detail.buildErrorAt);
      }
      const at = outcome === "failed" ? failure
        : outcome === "succeeded" ? (d.ready ? seconds(d.ready) : undefined) : io.now;
      if (at === undefined) { complete = false; continue; }
      requireEvidence(at >= created && at <= io.now);
      if (at < from) continue;
      if (!d.gitSource?.sha || attempts.length === 48) { complete = false; continue; }
      attempts.push({ at, outcome, target: "production",
        id: mask("d_", d.id), revision: revisionAlias(d.gitSource.sha) });
    }
    return { project: o.project, from, through: io.now, coverage: complete ? "complete" : "partial", attempts };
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
const activeStage = { ...projectScope, stage: alias, index: z.int().nonnegative() };
const stageScope = { ...activeStage, historyWindows };
const canary = {
  evidenceFields: [...Object.keys(trafficWindow.shape), "trafficByDeployment"],
  historyKey: historyKey([...Object.keys(projectScope), "stage", "index", "canaryId", "stableId", "discoverPair"]),
  config: z.union([
    z.strictObject({ ...activeStage, mode: z.literal("checks_only") }),
    trafficWindow.safeExtend({ ...stageScope, canaryId: deploymentId, stableId: deploymentId })
      .refine(o => o.canaryId !== o.stableId),
    z.strictObject({
      ...stageScope, discoverPair: z.literal(true), start: time, end: time, trafficComplete: z.boolean(),
      trafficByDeployment: z.array(bucket.safeExtend({ deploymentId })).length(2),
    }).refine(o => o.start < o.end && unique(o.trafficByDeployment, "deploymentId")),
  ]),
  scope: o => ({ project: o.project, stage: o.stage }),
  async collect(o, io) {
    const { project, stage, start, end } = o;
    const { rollingRelease } = await read(io, o, `/v1/projects/${o.projectId}/rolling-release`, z.object({
      rollingRelease: z.object({ state: z.literal("ACTIVE"), startedAt: millis, activeStage: z.object({ index: z.literal(o.index) }),
        canaryDeployment: z.object({ id: deploymentId }), currentDeployment: z.object({ id: deploymentId }) }),
    }));
    const checksOnly = o.mode === "checks_only";
    requireEvidence(checksOnly ? seconds(rollingRelease.startedAt) <= io.now :
      rollingRelease.startedAt <= start * 1000 && end <= io.now);
    const canaryId = rollingRelease.canaryDeployment.id, stableId = rollingRelease.currentDeployment.id;
    requireEvidence(canaryId !== stableId);
    let stamp = rollingRelease.startedAt;
    if (o.discoverPair) {
      const counts = key => {
        const row = o.trafficByDeployment.find(r => r.deploymentId === key);
        requireEvidence(row);
        return { requests: row.requests, errors: row.errors };
      };
      o = { ...o, canaryId, stableId, canary: counts(canaryId), stable: counts(stableId) };
      stamp = mask("pair_", JSON.stringify([stamp, canaryId, stableId]));
    } else if (!checksOnly) requireEvidence(o.canaryId === canaryId && o.stableId === stableId);
    const { runs } = await read(io, o, `/v2/deployments/${canaryId}/check-runs`, z.object({
      ...unpaged, runs: z.array(z.object({
        ownerId: z.literal(o.teamId), projectId: z.literal(o.projectId).optional(), deploymentId: z.literal(canaryId),
        id, status: z.enum(["completed", "queued", "running"]),
        conclusion: z.enum(["canceled", "failed", "neutral", "skipped", "succeeded", "timeout"]).optional(),
      })).max(40),
    }));
    requireEvidence(unique(runs, "id"));
    const checks = runs.map(r => ({ project, stage, deployment: "canary", check: mask("c_", r.id),
      state: r.status !== "completed" ? "pending" : r.conclusion === "succeeded" ? "passed"
        : r.conclusion === "failed" || r.conclusion === "skipped" ? r.conclusion : "unknown" }));
    if (checksOnly) return { mode: o.mode, project, stage, checks };
    const roles = ["canary", "stable"];
    const { windows } = accumulate(io, o, trafficWindow, w => [w.start, w.end], stamp);
    requireEvidence(rollingRelease.startedAt <= windows[0].start * 1000);
    return {
      releasesComplete: true, trafficComplete: windows.every(w => w.trafficComplete), checksComplete: true,
      releases: roles.map(role => ({ project, stage, role, deployment: role, start: windows[0].start, end })),
      traffic: windows.flatMap(w => roles.map(role => ({
        project, deployment: role, start: w.start, end: w.end, ...w[role],
      }))),
      checks,
    };
  },
};

const event = z.strictObject({ event: alias, at: time });
const drainWindow = z.strictObject({
  from: time, through: time, emissions: z.array(event).max(40), receipts: z.array(event.extend({ id: alias })).max(80),
  originCoverage: coverage, destinationCoverage: coverage,
}).refine(o => o.from <= o.through && [...o.emissions, ...o.receipts].every(r => r.at >= o.from && r.at <= o.through));
const sinkScope = { ...projectScope, drain: alias, drainId: id.optional(), drainName: z.string().min(1).max(128).optional() };
const drain = {
  evidenceFields: Object.keys(drainWindow.shape),
  historyKey: historyKey([...Object.keys(projectScope), "drain", "drainId", "drainName"]),
  config: z.union([
    drainWindow.safeExtend({ ...sinkScope, historyWindows }),
    z.strictObject({ ...sinkScope, mode: z.literal("probe_only") }),
  ]).refine(o => Boolean(o.drainId) !== Boolean(o.drainName)),
  scope: (o, now) => ({ project: o.project, drain: o.drain,
    ...(o.mode === "probe_only" ? { start: now, end: now, graceSeconds: 0 } : {}) }),
  async collect(o, io) {
    if (o.mode === "probe_only") o = { ...o, from: io.now, through: io.now, emissions: [], receipts: [],
      originCoverage: "unavailable", destinationCoverage: "unavailable" };
    const { project, drain, through } = o;
    requireEvidence(through <= io.now);
    if (o.drainName) {
      const { drains } = await read(io, o, "/v1/drains", z.object({
        ...unpaged, drains: z.array(z.object({
          id, name: z.string(), ownerId: z.literal(o.teamId), teamId: z.literal(o.teamId).nullish(),
          projectIds: z.array(id).max(48).optional(),
        })).max(32),
      }), { projectId: o.projectId });
      const matches = drains.filter(d => d.name === o.drainName);
      requireEvidence(unique(drains, "id") && matches.length === 1 &&
        matches[0].projectIds?.length === 1 && matches[0].projectIds[0] === o.projectId);
      o = { ...o, drainId: matches[0].id };
    }
    const d = await read(io, o, `/v1/drains/${o.drainId}`, z.object({
      ...(o.drainName ? { name: z.literal(o.drainName) } : {}),
      id: z.literal(o.drainId), ownerId: z.literal(o.teamId), teamId: z.literal(o.teamId).nullish(),
      projectIds: z.array(z.literal(o.projectId)).length(1), schemas: z.object({ log: z.object({}) }),
      deliveryStats: z.object({ window: z.literal("24h"), state: z.enum(["healthy", "failing", "unknown"]) }).optional(),
    }), { includeDeliveryStats: "true" });
    const state = d.deliveryStats?.state;
    const { windows, gap } = accumulate(io, o, drainWindow, inclusive, o.drainName ? mask("sink_", d.id) : null);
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
const sessionScope = { teamId, sandbox: alias, sessionId: id.regex(/^sbx_/) };
const sandboxScope = { ...sessionScope, capturedAt: time };
const withAttempt = row => ({ ...row, attempt: row.attempt ?? mask("a_", row.id) });
const sandbox = {
  evidenceFields: ["capturedAt", "observations"],
  config: z.union([
    z.strictObject({ ...sessionScope, mode: z.literal("starts_only") }),
    z.strictObject({ ...sandboxScope, commands: z.array(commandRef.extend(commandObservation)).min(1).max(32) }),
    z.strictObject({
      ...sandboxScope, commands: z.array(commandRef).min(1).max(32),
      observations: z.array(z.strictObject({ attempt: alias, ...commandObservation })).min(1).max(32),
    }).refine(o => unique(o.observations, "attempt") && o.observations.length === o.commands.length &&
      o.commands.every(c => o.observations.some(v => v.attempt === c.attempt))),
    z.strictObject({
      ...sandboxScope, discoverCommands: z.literal(true),
      observations: z.array(commandRef.extend({ ...commandObservation, attempt: alias.optional() })).min(1).max(32),
    }),
  ]).refine(o => o.mode === "starts_only" || (unique(o.commands ?? o.observations, "id") &&
    unique(o.commands ?? o.observations.map(withAttempt), "attempt"))),
  scope: o => ({ sandbox: o.sandbox }),
  async collect(o, io) {
    const startsOnly = o.mode === "starts_only";
    requireEvidence(startsOnly || o.capturedAt <= io.now);
    const rows = [], starts = [];
    const record = z.object({ id: commandRef.shape.id, sessionId: z.literal(o.sessionId), startedAt: millis });
    let listed;
    if (o.discoverCommands || startsOnly) {
      const { commands } = await read(io, o, `/v2/sandboxes/sessions/${o.sessionId}/cmd`, z.object({
        ...unpaged, commands: z.array(startsOnly ? record.extend({ exitCode: z.int().nullable() }) : record).max(32),
      }));
      requireEvidence(unique(commands, "id"));
      if (startsOnly) {
        requireEvidence(commands.every(c => seconds(c.startedAt) <= io.now));
        return { mode: o.mode, sandbox: o.sandbox, capturedAt: io.now, starts: commands.map(c => ({
          attempt: mask("a_", c.id), startedAt: seconds(c.startedAt), exitRecorded: c.exitCode !== null,
        })) };
      }
      requireEvidence(commands.every(c => seconds(c.startedAt) <= o.capturedAt) &&
        commands.some(c => o.observations.some(v => v.id === c.id)));
      listed = new Map(commands.map(c => [c.id, c]));
    }
    for (const item of o.commands ?? o.observations.map(withAttempt)) {
      const { id, command, attempt } = item;
      const { createdAt, state } = listed ? item : o.observations?.find(v => v.attempt === attempt) ?? item;
      if (listed && !listed.has(id)) {
        requireEvidence(createdAt <= o.capturedAt);
        rows.push({ command, attempt, createdAt, state });
        continue;
      }
      const observed = listed ? listed.get(id) : (await read(io, o, `/v2/sandboxes/sessions/${o.sessionId}/cmd/${id}`,
        z.object({ command: record }))).command;
      requireEvidence(observed?.id === id);
      const startedAt = seconds(observed.startedAt);
      requireEvidence(createdAt <= startedAt && startedAt <= o.capturedAt);
      rows.push({ command, attempt, createdAt, state });
      starts.push({ command, attempt, startedAt });
    }
    const paired = starts.length;
    if (listed) {
      for (const c of listed.values()) {
        if (o.observations.some(v => v.id === c.id)) continue;
        starts.push({ command: mask("c_", c.id), attempt: mask("a_", c.id), startedAt: seconds(c.startedAt) });
      }
      requireEvidence(unique(starts, "attempt") && starts.slice(paired).every(s => !rows.some(r => r.attempt === s.attempt)));
    }
    return { sandbox: o.sandbox, capturedAt: o.capturedAt,
      commands: { coverage: paired === starts.length ? "complete" : "partial", rows },
      starts: { sandbox: o.sandbox, coverage: paired === rows.length ? "complete" : "partial", rows: starts } };
  },
};

const changeWindow = z.strictObject({
  from: time, through: time, changesCoverage: coverage,
  changes: z.array(z.strictObject({ id: alias, at: time, state: z.enum(["confirmed", "unconfirmed", "absent", "unknown"]) })).max(32),
}).refine(o => o.from <= o.through && o.changes.every(r => r.at >= o.from && r.at <= o.through));
const idpResults = z.array(z.strictObject({ teamId, userId: id, eventId: id, at: time,
  outcome: z.enum(["success", "failure"]) })).max(32);
const memberScope = { idpResults: idpResults.optional(), teamId, team: alias, userId: id.optional(), username: id.optional(), user: alias, at: time };
const sso = {
  evidenceFields: [...Object.keys(changeWindow.shape), "idpResults"],
  historyKey: historyKey(["teamId", "team", "userId", "user", "username"]),
  config: z.union([
    changeWindow.safeExtend({ ...memberScope, historyWindows })
      .refine(o => (o.historyWindows || o.from <= o.at) && o.at <= o.through),
    z.strictObject({ ...memberScope, mode: z.literal("events_only") }),
  ]).refine(o => Boolean(o.userId) !== Boolean(o.username)),
  scope: o => ({ team: o.team, user: o.user, at: o.at }),
  async collect(o, io) {
    if (o.mode === "events_only") o = { ...o, from: o.at, through: o.at, changes: [], changesCoverage: "unavailable" };
    const { team, user, through, at } = o;
    requireEvidence(through <= io.now && at < io.now);
    if (o.username) {
      const { members, pagination } = await read(io, o, `/v3/teams/${o.teamId}/members`, z.object({
        members: z.array(z.object({ uid: id, username: z.string() })).max(20),
        pagination: z.object({ count: z.int(), hasNext: z.literal(false), next: z.null() }),
      }), { search: o.username, limit: "20" });
      const matches = members.filter(m => m.username === o.username);
      requireEvidence(pagination.count === members.length && unique(members, "uid") && matches.length === 1);
      o = { ...o, userId: matches[0].uid };
    }
    const result = await read(io, o, "/v3/events", z.object({
      ...unpaged, events: z.array(z.object({
        id, principalId: z.literal(o.userId), userId: z.literal(o.userId), createdAt: millis,
        type: z.literal("sso-login"), viaIds: z.array(z.string()).max(0).optional(),
      })).max(19),
    }), { principalId: o.userId, types: "sso-login", limit: "20",
      since: new Date(at * 1000 - 1).toISOString(), until: new Date((at + 1) * 1000).toISOString() });
    requireEvidence(unique(result.events, "id") && result.events.every(e => e.createdAt >= at * 1000 - 1 && e.createdAt <= (at + 1) * 1000));
    const rows = result.events.filter(e => seconds(e.createdAt) === at)
      .map(e => {
        const matches = (o.idpResults ?? []).filter(r => r.eventId === e.id && r.teamId === o.teamId &&
          r.userId === o.userId && r.at === at);
        return { team, user, id: mask("e_", e.id), at, outcome: matches.length === 1 ? matches[0].outcome : "unknown" };
      });
    const { windows, gap } = accumulate(io, o, changeWindow, inclusive, o.username ? mask("user_", o.userId) : null);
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
