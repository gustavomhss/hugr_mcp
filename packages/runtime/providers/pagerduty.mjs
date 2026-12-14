import { z } from "zod";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const alias = id.max(24);
const time = z.int().min(0).max(4102444799);
const minute = z.int().min(0).max(100000000);
const ref = z.object({ id });
const distinct = rows => new Set(rows).size === rows.length;
const ids = n => z.array(id).max(n).refine(distinct);
const iso = seconds => new Date(seconds * 1000).toISOString();
function check(ok) {
  if (!ok) throw Error("pagerduty_inconsistent_or_incomplete");
}
function seconds(value) {
  const t = Date.parse(z.iso.datetime({ offset: true }).parse(value)) / 1000;
  return time.parse(t);
}
function aliases(prefix) {
  const names = new Map();
  return key => {
    if (!names.has(key)) names.set(key, prefix + (names.size + 1));
    return names.get(key);
  };
}

// Require contiguous offsets and terminal more=false, including on empty lists.
async function list(io, path, query, field, row, max) {
  const page = z.object({
    offset: z.int().nonnegative(), limit: z.int().positive().max(100), more: z.boolean(),
    total: z.int().nonnegative().nullish(), [field]: z.array(row).max(100),
  });
  const rows = [];
  let total;
  for (;;) {
    const offset = rows.length;
    const p = page.parse((await io.get(path, { ...query, offset: String(offset), limit: "25" })).body);
    const values = p[field];
    check(p.offset === offset && values.length <= p.limit && (!offset || values.length > 0));
    total ??= p.total;
    check(p.total == null || total === p.total);
    rows.push(...values);
    check(rows.length <= max && distinct(rows.map(r => r.id)));
    if (!p.more) {
      check(total == null || rows.length === total);
      return rows;
    }
    check(values.length === p.limit && rows.length < max && (total == null || rows.length < total));
  }
}

// Incident creation history is distinct from the point-in-time impact snapshot.
export async function incidentOpenings(io, serviceId, start, end, max) {
  const service = z.object({ id: z.literal(id.parse(serviceId)) });
  return list(io, "/incidents", {
    "service_ids[]": [serviceId], since: iso(start), until: iso(end),
  }, "incidents", z.object({ id, service, created_at: z.iso.datetime({ offset: true }) }), max);
}

const incidentOptions = {
  incidentId: alias, incident: id,
  serviceId: z.union([id, z.strictObject({ fromIncident: z.literal(true) })]),
};
const incidentScope = ({ incidentId }) => ({ incidentId });
const incidentKey = ({ incidentId, incident, serviceId }) => ({ incidentId, incident, serviceId });
// Keep the evidence fields discoverable on the host schema. Only the named
// snapshot mode may omit them, and it cannot absorb records intended for history.
function snapshotOptions(scope, mode, historical) {
  const evidence = z.strictObject(historical);
  return z.strictObject({ ...scope, mode: z.literal(mode).optional(), ...evidence.partial().shape })
    .refine(o => o.mode ? Object.keys(historical).every(k => !(k in o))
      : Object.keys(historical).every(k => historical[k].isOptional() || o[k] !== undefined));
}
const impactArchive = z.strictObject({ openedAt: time, services: ids(8) });
async function readIncident(o, io) {
  const { body } = await io.get('/incidents/' + o.incident);
  const incident = z.object({
    id: z.literal(o.incident), service: ref, created_at: z.string(),
  }).parse(body.incident);
  const openedAt = seconds(incident.created_at);
  check(openedAt <= io.now);
  const serviceId = incident.service.id;
  if (typeof o.serviceId === "string") check(serviceId === o.serviceId);
  if (o.mode === "current_context") {
    const { escalation_policy, teams } = z.object({
      escalation_policy: ref.nullish(), teams: z.array(ref).max(8).nullish(),
    }).parse(body.incident);
    const teamIds = teams?.map(t => t.id) ?? null;
    check(!teamIds || distinct(teamIds));
    return { openedAt, serviceId, observed: { policy: escalation_policy?.id ?? null, teams: teamIds } };
  }
  return { openedAt, serviceId };
}

// Discovery keys are known before collection, but the service is not. Bind
// saved observations to that service and reject reassignment before reuse.
function serviceHistory(o, serviceId, history) {
  if (!history || typeof o.serviceId === "string") return history;
  const { previous } = history;
  const record = z.strictObject({ serviceId: z.literal(serviceId), data: z.unknown() });
  return {
    previous: previous && { at: previous.at, value: record.parse(previous.value).data },
    save(data) { history.save({ serviceId, data }); },
  };
}

const recovery = {
  evidenceFields: ["cutoff", "historicalServiceIds", "servicesComplete", "historyComplete", "intervals"],
  historyKey: o => o.rememberImpacts ? incidentKey(o) : null,
  config: snapshotOptions(incidentOptions, "current_impacts", {
    rememberImpacts: z.boolean().optional(), cutoff: time,
    servicesComplete: z.boolean(), historyComplete: z.boolean(),
    historicalServiceIds: ids(8),
    intervals: z.array(z.strictObject({
      serviceId: id, start: time, end: time, state: z.enum(["operational", "impacted", "unknown"]),
    })).max(32),
  }),
  scope: incidentScope,
  async collect(o, io) {
    if (o.rememberImpacts) check(io.history);
    const { openedAt, serviceId } = await readIncident(o, io);
    const history = serviceHistory(o, serviceId, io.history);
    if (!o.mode) check(openedAt < o.cutoff && o.cutoff <= io.now);
    const { body } = await io.get('/incidents/' + o.incident + '/business_services/impacts');
    // This endpoint documents no continuation parameter. Never accept a truncated list.
    const page = z.object({
      limit: z.int().positive(), next_cursor: z.null(), more: z.literal(false).optional(),
      services: z.array(z.object({
        id, type: z.literal("business_service"), status: z.enum(["impacted", "not_impacted"]),
      })).max(8),
    }).parse(body);
    check(page.services.length <= page.limit && distinct(page.services.map(s => s.id)));
    const current = page.services.filter(s => s.status === "impacted").map(s => s.id);
    if (o.mode === "current_impacts") {
      return { mode: o.mode, incidentId: o.incidentId, openedAt, observedAt: io.now,
        impacted: current.sort().map(aliases("business")) };
    }
    const prior = o.rememberImpacts && history.previous
      ? impactArchive.parse(history.previous.value) : null;
    if (prior) check(prior.openedAt === openedAt && openedAt <= history.previous.at && history.previous.at < io.now);
    const all = [...new Set([...o.historicalServiceIds, ...current, ...(prior?.services ?? [])])].sort();
    check(all.length <= 8);
    const service = aliases("business");
    const services = all.map(key => ({ serviceId: service(key) }));
    const intervals = o.intervals.map(r => {
      check(all.includes(r.serviceId) && r.start < r.end && r.end <= o.cutoff);
      return { ...r, serviceId: service(r.serviceId) };
    });
    const rows = page.services.filter(s => all.includes(s.id))
      .map(s => ({ serviceId: service(s.id), status: s.status }))
      .sort((a, b) => a.serviceId.localeCompare(b.serviceId));
    if (o.rememberImpacts) history.save({ openedAt, services: all });
    return { incidentId: o.incidentId, openedAt, cutoff: o.cutoff, services, intervals, current: { observedAt: io.now, rows },
      servicesComplete: o.servicesComplete, historyComplete: o.historyComplete };
  },
};

const context = { policy: id.nullable(), teams: ids(8).nullable() };
const closedVersion = z.strictObject({ start: time, end: time, ...context });
const policyArchive = z.strictObject({
  openedAt: time, previous: z.array(closedVersion.extend({ checkpoint: z.literal(true).optional() })).max(31),
  observed: z.strictObject({ policy: id, teams: ids(8), start: time.nullable() }),
});
const sameTeams = (a, b) => a === b || (a && b && a.length === b.length && a.every(t => b.includes(t)));

// Only independent version records justify spans. An attested current version
// covers through its own capture, never the gap to the next observation.
function retainedVersions(o, now, history, openedAt, observed) {
  const last = history.previous;
  const prior = last ? policyArchive.parse(last.value) : null;
  const rows = [];
  const matches = (a, b) => a.policy === b.policy && sameTeams(a.teams, b.teams);
  function add(v, through) {
    check(v.start < v.end && v.end <= through);
    const match = rows.find(r => r.start === v.start);
    if (match) {
      check(matches(v, match));
      if (match.checkpoint && !v.checkpoint && v.end > match.end) {
        // A later authoritative record can close a previously open version.
        match.end = v.end;
        delete match.checkpoint;
      } else check(match.end === v.end && match.checkpoint === v.checkpoint);
    } else rows.push({ ...v });
  }
  if (prior) {
    check(prior.openedAt === openedAt && openedAt <= last.at && last.at < now);
    for (const row of prior.previous) add(row, last.at);
  }
  for (const row of o.previous) add(row, now);
  if (prior) {
    const point = prior.observed;
    const active = rows.find(v => v.start <= last.at && last.at < v.end)
      ?? (o.current && o.current.start <= last.at ? o.current : null);
    if (active) {
      check((active.policy === null || active.policy === point.policy) &&
        (active.teams === null || sameTeams(active.teams, point.teams)));
      if (point.start !== null) check(active.start === point.start && matches(active, point));
    } else if (point.start !== null && point.start < last.at) {
      add({ ...point, end: last.at, checkpoint: true }, last.at);
    }
  }
  rows.sort((a, b) => a.start - b.start);
  const tail = rows.at(-1);
  if (o.current && tail?.checkpoint && tail.start === o.current.start && matches(tail, o.current)) rows.pop();
  check(rows.every((v, i) => (i === 0 || rows[i - 1].end <= v.start) &&
    (!o.current || v.end <= o.current.start)));
  const value = policyArchive.parse({ openedAt, previous: rows, observed });
  history.save(value);
  return rows;
}

const policyHistory = {
  evidenceFields: ["opening", "historyComplete", "current", "previous"],
  historyKey: o => o.rememberPolicies ? { ...incidentKey(o), account: o.account } : null,
  config: snapshotOptions(incidentOptions, "current_context", {
    account: alias, rememberPolicies: z.boolean().optional(),
    opening: z.strictObject(context), historyComplete: z.boolean(),
    current: z.strictObject({ start: time, policy: id, teams: ids(8) }).nullable(),
    previous: z.array(closedVersion).max(31),
  }),
  scope: incidentScope,
  async collect(o, io) {
    if (o.rememberPolicies) check(io.history);
    const { openedAt, serviceId, observed } = await readIncident(o, io);
    const history = serviceHistory(o, serviceId, io.history);
    const { body } = await io.get('/services/' + serviceId);
    const service = z.object({
      id: z.literal(serviceId), escalation_policy: ref, teams: z.array(ref).max(8),
    }).parse(body.service);
    const teams = service.teams.map(t => t.id);
    check(distinct(teams));
    if (o.current) {
      check(o.current.start <= io.now && o.current.policy === service.escalation_policy.id &&
        o.current.teams.length === teams.length && teams.every(t => o.current.teams.includes(t)));
    }
    const team = aliases("team"), policy = aliases("policy");
    const refs = r => ({ policy: r.policy && policy(r.policy), teams: r.teams?.map(team) ?? null });
    if (o.mode === "current_context") {
      return { mode: o.mode, incidentId: o.incidentId, openedAt, capturedAt: io.now,
        incident: refs(observed), service: refs({ policy: service.escalation_policy.id, teams }) };
    }
    const project = r => ({ serviceId: "service", ...refs(r) });
    const incident = { incidentId: o.incidentId, openedAt, ...project(o.opening) };
    const previous = o.rememberPolicies ? retainedVersions(o, io.now, history, openedAt, {
      start: o.current?.start ?? null, policy: service.escalation_policy.id, teams,
    }) : o.previous;
    const versions = previous.map((r, i) => {
      check(r.start < r.end && r.end <= io.now);
      return { versionId: "v" + i, start: r.start, end: r.end, ...project(r) };
    });
    versions.push({ versionId: "current", start: o.current?.start ?? io.now, end: null,
      ...project({ policy: service.escalation_policy.id, teams }) });
    return { account: o.account, capturedAt: io.now, incident, versions,
      historyComplete: o.historyComplete && o.current !== null };
  },
};

const grouping = {
  evidenceFields: ["versionsComplete", "reviewsComplete", "cohortComplete", "versions", "reviews"],
  config: snapshotOptions({
    service: alias, since: time.optional(), start: time, end: time,
    serviceId: z.union([id, z.strictObject({ fromIncident: id })]),
  }, "observed_groups", {
    account: alias,
    versionsComplete: z.boolean(), reviewsComplete: z.boolean(), cohortComplete: z.boolean(),
    versions: z.array(z.strictObject({ version: alias, start: time, end: time })).max(12),
    reviews: z.array(z.strictObject({ alertId: id, problem: alias })).max(64),
  }).refine(o => (o.mode || o.since !== undefined) && (o.since ?? o.start) <= o.start &&
    o.start < o.end && o.end - (o.since ?? o.start) <= 90 * 86400),
  scope: ({ service, start, end }) => ({ service, start, end }),
  async collect(o, io) {
    check(o.end <= io.now);
    const since = o.since ?? o.start;
    const serviceId = typeof o.serviceId === "string" ? o.serviceId :
      (await readIncident({ incident: o.serviceId.fromIncident }, io)).serviceId;
    const service = z.object({ id: z.literal(serviceId) });
    const incidents = await list(io, "/incidents", {
      "service_ids[]": [serviceId], since: iso(since), until: iso(o.end),
    }, "incidents", z.object({ id, service, created_at: z.string() }), 26);
    const alerts = [], reviews = [], seen = new Set();
    const group = aliases("group"), alert = aliases("alert");
    for (const incident of incidents) {
      const opened = seconds(incident.created_at);
      check(opened >= since && opened <= o.end);
      const rows = await list(io, '/incidents/' + incident.id + '/alerts', {}, "alerts", z.object({
        id, service, created_at: z.string(), incident: z.object({ id: z.literal(incident.id) }),
      }), 100);
      for (const row of rows) {
        const at = seconds(row.created_at);
        check(!seen.has(row.id));
        seen.add(row.id);
        if (at < o.start || at >= o.end) continue;
        check(alerts.length < 48);
        alerts.push({ alert: alert(row.id), at, group: group(incident.id) });
        if (o.mode) continue;
        for (const review of o.reviews.filter(r => r.alertId === row.id))
          reviews.push({ alert: alert(row.id), problem: review.problem });
      }
    }
    if (o.mode === "observed_groups") {
      return { mode: o.mode, service: o.service, since, start: o.start, end: o.end, alerts };
    }
    return { account: o.account, service: o.service, start: o.start, end: o.end,
      versions: o.versions, versionsComplete: o.versionsComplete, reviewsComplete: o.reviewsComplete,
      alertsComplete: o.cohortComplete, alerts, reviews };
  },
};

function oncallScope(o, now) {
  if (o.trailingMinutes === undefined) return { team: o.team, start: o.start, end: o.end };
  const end = minute.parse(Math.floor(now / 60));
  return { team: o.team, start: minute.parse(end - o.trailingMinutes), end };
}
const oncall = {
  config: z.strictObject({
    team: alias, teamId: id,
    scheduleIds: z.union([ids(12).refine(rows => rows.length > 0), z.literal("for_team")]),
    start: minute.optional(), end: minute.optional(), trailingMinutes: z.int().min(1).max(31 * 1440).optional(),
  }).refine(o => o.trailingMinutes === undefined ? o.start < o.end && o.end - o.start <= 31 * 1440
    : o.start === undefined && o.end === undefined),
  scope: oncallScope,
  async collect(o, io) {
    o = { ...o, ...oncallScope(o, io.now) };
    const users = await list(io, '/teams/' + o.teamId + '/members', {}, "members",
      z.object({ user: ref }).transform(r => r.user), 32);
    const member = aliases("member");
    const members = users.map(r => r.id).sort().map(key => ({ member: member(key), shiftsComplete: true }));
    const shifts = [];
    let scheduleIds = o.scheduleIds;
    if (scheduleIds === "for_team") {
      const schedules = await list(io, "/schedules", { "team_ids[]": [o.teamId] }, "schedules",
        z.object({ id, teams: z.array(ref).max(100).optional() }), 12);
      // List responses can omit teams. Always verify membership on the detail.
      check(schedules.length && schedules.every(s => !s.teams || s.teams.some(t => t.id === o.teamId)));
      scheduleIds = schedules.map(s => s.id).sort();
    }
    for (const scheduleId of scheduleIds) {
      const { body } = await io.get('/schedules/' + scheduleId, {
        since: iso(o.start * 60), until: iso(o.end * 60), overflow: "false",
      });
      const schedule = z.object({
        id: z.literal(scheduleId), teams: z.array(ref).max(100),
        final_schedule: z.object({ rendered_schedule_entries: z.array(z.object({
          start: z.string(), end: z.string(), user: ref,
        })).max(96) }),
      }).parse(body.schedule);
      check(schedule.teams.some(t => t.id === o.teamId));
      let last = o.start;
      for (const entry of schedule.final_schedule.rendered_schedule_entries) {
        const start = minute.parse(seconds(entry.start) / 60), end = minute.parse(seconds(entry.end) / 60);
        check(start >= last && start < end && end <= o.end && shifts.length < 96);
        check(users.some(u => u.id === entry.user.id));
        shifts.push({ shift: "shift" + shifts.length, member: member(entry.user.id), start, end });
        last = end;
      }
    }
    // Rendered final entries already incorporate overrides.
    return { team: o.team, start: o.start, end: o.end, rosterComplete: true, substitutionsComplete: true,
      members, shifts, substitutions: [] };
  },
};

export const collectors = {
  "pagerduty/incident_health_snapshot": recovery,
  "pagerduty/incident_context": policyHistory,
  "pagerduty/alert_grouping_diagnosis": grouping,
  "pagerduty/oncall_program_health_audit": oncall,
};
