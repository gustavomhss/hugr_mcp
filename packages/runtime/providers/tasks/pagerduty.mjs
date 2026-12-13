import { z } from "zod";

const obj = z.strictObject;
const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const alias = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/);
const epoch = z.int().min(0).max(4102444799);
const coverage = z.enum(["complete", "partial"]);
const list = (schema, max, min = 0) => z.array(schema).min(min).max(max);
const distinct = (values) => new Set(values).size === values.length;
const unique = (schema, key, max, min) => list(schema, max, min).refine((rows) => distinct(rows.map(key)));
const ids = (max, min) => list(id, max, min).refine(distinct);
const cmp = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
const by = (key) => (a, b) => cmp(key(a), key(b));
const check = (ok) => {
  if (!ok) throw Error("inconsistent_pagerduty_evidence");
};
const incidentFields = { incident: id, service: id, openedAt: epoch };
async function readIncident(incident, io) {
  const { body } = await io.get("/incidents/" + incident);
  const row = z
    .object({ id: z.literal(incident), service: z.object({ id }), created_at: z.iso.datetime({ offset: true }) })
    .parse(body.incident);
  const openedAt = epoch.parse(Date.parse(row.created_at) / 1000);
  check(openedAt <= io.now);
  return { incident, service: row.service.id, openedAt };
}

const ref = z.object({ type: z.enum(["technical_service_reference", "business_service_reference"]), id });
const terminal = { more: z.literal(false).optional(), next_cursor: z.null().optional() };
async function dependencies(service, io) {
  const { body } = await io.get("/service_dependencies/technical_services/" + service);
  const { relationships } = z
    .object({
      ...terminal,
      relationships: list(
        z.object({
          supporting_service: ref,
          dependent_service: ref,
        }),
        256,
      ),
    })
    .parse(body);
  const isSelf = (r) => r.type === "technical_service_reference" && r.id === service;
  const targets = new Set();
  let excludedBusiness = 0;
  for (const { supporting_service: target, dependent_service: source } of relationships) {
    check(isSelf(source) || isSelf(target));
    if (!isSelf(source)) continue;
    if (target.type === "technical_service_reference") targets.add(target.id);
    else excludedBusiness++;
  }
  return { targets: [...targets].sort(), excludedBusiness };
}

const change = obj({ change: alias, service: id, environment: alias, at: epoch });
const deployment = {
  name: "pd_incident_deployment_candidates",
  kind: "hybrid",
  description:
    "Which supplied deployments preceded incident creation on the affected service or a current direct technical dependency? Timing cannot establish cause.",
  evidenceFields: ["deployments"],
  config: obj({
    incident: id,
    environment: alias,
    lookbackMinutes: z.int().min(1).max(10080),
    deployments: obj({ coverage, records: unique(change, (r) => r.change, 48) }),
  }),
  answer: obj({
    ...incidentFields,
    environment: alias,
    since: epoch,
    deploymentCoverage: coverage,
    excludedBusiness: z.int().nonnegative(),
    candidates: list(change.extend({ beforeSeconds: epoch, link: z.enum(["affected", "direct_dependency"]) }), 48),
    excluded: list(
      change.extend({ reason: z.enum(["environment", "not_prior", "before_window", "outside_direct_scope"]) }),
      48,
    ),
  }),
  async collect(o, io) {
    const incident = await readIncident(o.incident, io);
    const { targets, excludedBusiness } = await dependencies(incident.service, io);
    const since = Math.max(0, incident.openedAt - o.lookbackMinutes * 60);
    const candidates = [],
      excluded = [];
    for (const row of [...o.deployments.records].sort((a, b) => b.at - a.at || cmp(a.change, b.change))) {
      const affected = row.service === incident.service;
      const reason =
        row.environment !== o.environment
          ? "environment"
          : row.at >= incident.openedAt
            ? "not_prior"
            : row.at < since
              ? "before_window"
              : !affected && !targets.includes(row.service)
                ? "outside_direct_scope"
                : null;
      if (reason) excluded.push({ ...row, reason });
      else
        candidates.push({
          ...row,
          beforeSeconds: incident.openedAt - row.at,
          link: affected ? "affected" : "direct_dependency",
        });
    }
    return {
      ...incident,
      environment: o.environment,
      since,
      deploymentCoverage: o.deployments.coverage,
      excludedBusiness,
      candidates,
      excluded,
    };
  },
};

// Work only inside the selected induced graph. A shortest witness is relative to that graph.
function shortest(start, focus, graph) {
  const queue = [[start]],
    seen = new Set([start]);
  for (const path of queue) {
    for (const next of graph.get(path.at(-1)).dependsOn) {
      if (seen.has(next)) continue;
      seen.add(next);
      if (focus.includes(next)) return [...path, next];
      queue.push([...path, next]);
    }
  }
  return null;
}
const topology = {
  name: "pd_dependency_paths",
  kind: "direct",
  description:
    "Which selected technical services depend on a focus? Shortest observed path per non-focus service, with scope gaps and cycle edges.",
  config: obj({ services: ids(12, 1), focus: ids(4, 1) }).refine((o) => o.focus.every((s) => o.services.includes(s))),
  answer: obj({
    focus: ids(4),
    graph: list(obj({ service: id, dependsOn: ids(12), outsideSelection: z.int().nonnegative() }), 12),
    paths: list(obj({ service: id, path: ids(12), partialLists: ids(12) }), 12),
    noObservedPath: ids(12),
  }),
  async collect(o, io) {
    const graph = new Map();
    for (const service of [...o.services].sort()) {
      const { targets, excludedBusiness } = await dependencies(service, io);
      const dependsOn = targets.filter((t) => o.services.includes(t));
      graph.set(service, {
        service,
        dependsOn,
        outsideSelection: targets.length - dependsOn.length + excludedBusiness,
      });
    }
    const paths = [],
      noObservedPath = [];
    for (const service of graph.keys()) {
      if (o.focus.includes(service)) continue;
      const path = shortest(service, o.focus, graph);
      if (!path) noObservedPath.push(service);
      else paths.push({ service, path, partialLists: path.filter((s) => graph.get(s).outsideSelection > 0) });
    }
    return { focus: [...o.focus].sort(), graph: [...graph.values()], paths, noObservedPath };
  },
};

const shiftEvent = obj({ transfer: alias, type: z.enum(["request", "ack"]), at: epoch });
const handoff = {
  name: "pd_shift_ack_deadlines",
  kind: "local",
  description: "Which handoff requests still lack acknowledgment after the shift deadline? Uses supplied events only.",
  evidenceFields: ["log"],
  config: obj({
    shift: alias,
    start: epoch,
    end: epoch,
    deadlineMinutes: z.int().min(1).max(1440),
    log: obj({ shift: alias, coverage, cutoff: epoch, events: list(shiftEvent, 48) }),
  }).refine((o) => o.shift === o.log.shift && o.start < o.end && o.log.cutoff >= o.start),
  answer: obj({
    shift: alias,
    cutoff: epoch,
    deadlineMinutes: z.int(),
    coverage,
    transfers: list(
      obj({
        transfer: alias,
        requestedAt: epoch.nullable(),
        acknowledgedAt: epoch.nullable(),
        ageSeconds: epoch.nullable(),
        state: z.enum(["overdue", "pending", "acknowledged", "unknown", "invalid_order", "unpaired_ack"]),
      }),
      48,
    ),
  }),
  async collect(o, io) {
    const { cutoff, coverage, events } = o.log;
    check(cutoff <= io.now);
    const pairs = new Map();
    for (const { transfer, type, at } of events) {
      check(at >= o.start && (type !== "request" || at < o.end));
      if (at > cutoff) continue;
      const pair = pairs.get(transfer) ?? {};
      check(pair[type] === undefined);
      pair[type] = at;
      pairs.set(transfer, pair);
    }
    const transfers = [...pairs]
      .map(([transfer, { request = null, ack = null }]) => {
        const ageSeconds = request === null ? null : cutoff - request;
        const state =
          request === null
            ? "unpaired_ack"
            : ack !== null
              ? ack < request
                ? "invalid_order"
                : "acknowledged"
              : coverage !== "complete"
                ? "unknown"
                : ageSeconds > o.deadlineMinutes * 60
                  ? "overdue"
                  : "pending";
        return { transfer, requestedAt: request, acknowledgedAt: ack, ageSeconds, state };
      })
      .sort((a, b) => (b.ageSeconds ?? -1) - (a.ageSeconds ?? -1) || cmp(a.transfer, b.transfer));
    return { shift: o.shift, cutoff, deadlineMinutes: o.deadlineMinutes, coverage, transfers };
  },
};

const decision = z.enum(["confirmed", "dismissed"]);
const pairIds = { a: id, b: id };
const pairKey = (row) => [row.a, row.b].sort().join("/");
const related = {
  name: "pd_incident_pair_review_queue",
  kind: "local",
  description:
    "Which supplied incident pairs need review? Deduplicates reverse pairs and returns conflicts to the queue, oldest first.",
  evidenceFields: ["queue"],
  config: obj({
    queue: obj({
      cutoff: epoch,
      coverage,
      nominations: list(obj({ ...pairIds, group: alias, at: epoch }), 40),
      decisions: list(obj({ ...pairIds, decision, at: epoch }), 60),
    }),
  }).refine(({ queue }) => [...queue.nominations, ...queue.decisions].every((r) => r.a !== r.b)),
  answer: obj({
    cutoff: epoch,
    coverage,
    unmatchedDecisions: z.int().nonnegative(),
    pending: list(
      obj({
        ...pairIds,
        groups: list(alias, 40),
        since: epoch,
        ageSeconds: epoch,
        reason: z.enum(["awaiting_review", "conflict", "incomplete_history"]),
        decisions: list(decision, 2),
      }),
      40,
    ),
    reviewed: list(obj({ ...pairIds, decision }), 40),
  }),
  async collect({ queue }, io) {
    const { cutoff, coverage } = queue;
    check(cutoff <= io.now);
    const pairs = new Map();
    for (const row of queue.nominations) {
      if (row.at > cutoff) continue;
      const key = pairKey(row);
      const entry = pairs.get(key) ?? { groups: new Set(), since: row.at, decisions: new Set() };
      entry.groups.add(row.group);
      entry.since = Math.min(entry.since, row.at);
      pairs.set(key, entry);
    }
    let unmatchedDecisions = 0;
    for (const row of queue.decisions) {
      if (row.at > cutoff) continue;
      const entry = pairs.get(pairKey(row));
      if (!entry || row.at < entry.since) unmatchedDecisions++;
      else entry.decisions.add(row.decision);
    }
    const pending = [],
      reviewed = [];
    for (const [key, { groups, since, decisions }] of [...pairs].sort(by(([key]) => key))) {
      const [a, b] = key.split("/");
      if (decisions.size === 1 && coverage === "complete") reviewed.push({ a, b, decision: [...decisions][0] });
      else
        pending.push({
          a,
          b,
          groups: [...groups].sort(),
          since,
          ageSeconds: cutoff - since,
          decisions: [...decisions].sort(),
          reason: decisions.size > 1 ? "conflict" : coverage === "partial" ? "incomplete_history" : "awaiting_review",
        });
    }
    return { cutoff, coverage, unmatchedDecisions, pending: pending.sort(by((r) => r.since)), reviewed };
  },
};

const step = obj({
  step: alias,
  criterion: alias,
  version: alias,
  parameters: unique(obj({ key: alias, value: z.union([z.number(), z.boolean(), alias]) }), (p) => p.key, 5),
  result: z.enum(["pass", "fail", "unknown"]),
});
const report = obj({ workflow: alias, at: epoch, steps: unique(step, (r) => r.step, 32) });
const workflow = {
  name: "pd_rehearsal_regressions",
  kind: "local",
  description:
    "Which supplied rehearsal steps changed from pass to fail under identical criteria and parameters? Separates unpaired and incomparable steps.",
  evidenceFields: ["before", "after"],
  config: obj({ before: report, after: report }).refine(
    (o) => o.before.workflow === o.after.workflow && o.before.at < o.after.at,
  ),
  answer: obj({
    workflow: alias,
    beforeAt: epoch,
    afterAt: epoch,
    regressions: list(alias, 32),
    comparison: list(
      obj({
        step: alias,
        before: step.shape.result.nullable(),
        after: step.shape.result.nullable(),
        changedParameters: list(alias, 10),
        criterionChanged: z.boolean().nullable(),
        state: z.enum(["regressed", "improved", "unchanged", "criterion_changed", "unknown", "added", "removed"]),
      }),
      64,
    ),
  }),
  async collect({ before, after }, io) {
    check(after.at <= io.now);
    const keys = (rows) => rows.map((r) => r.step);
    const comparison = [...new Set([...keys(before.steps), ...keys(after.steps)])].sort().map((step) => {
      const a = before.steps.find((r) => r.step === step),
        b = after.steps.find((r) => r.step === step);
      const criterionChanged = a && b ? a.criterion !== b.criterion || a.version !== b.version : null;
      const params = (row) => new Map(row?.parameters.map((p) => [p.key, p.value]));
      const left = params(a),
        right = params(b);
      const changedParameters =
        !a || !b
          ? []
          : [...new Set([...left.keys(), ...right.keys()])].sort().filter((k) => left.get(k) !== right.get(k));
      const state = !a
        ? "added"
        : !b
          ? "removed"
          : criterionChanged || changedParameters.length
            ? "criterion_changed"
            : [a.result, b.result].includes("unknown")
              ? "unknown"
              : a.result === b.result
                ? "unchanged"
                : a.result === "pass"
                  ? "regressed"
                  : "improved";
      return { step, before: a?.result ?? null, after: b?.result ?? null, changedParameters, criterionChanged, state };
    });
    return {
      workflow: before.workflow,
      beforeAt: before.at,
      afterAt: after.at,
      regressions: keys(comparison.filter((c) => c.state === "regressed")),
      comparison,
    };
  },
};

const invocationState = z.enum([
  "prepared",
  "created",
  "sent",
  "queued",
  "running",
  "aborted",
  "completed",
  "error",
  "unknown",
]);
const dateTime = z.iso.datetime({ offset: true });
const transition = z
  .object({
    timestamp: dateTime.optional(),
    creation_timestamp: dateTime.optional(),
    state: invocationState,
  })
  .refine(
    (t) =>
      Boolean(t.timestamp || t.creation_timestamp) &&
      (!t.timestamp || !t.creation_timestamp || t.timestamp === t.creation_timestamp),
  );
const invocation = obj({ invocation: id, action: id, state: invocationState, createdAt: epoch.nullable() });
const automation = {
  name: "pd_incident_action_records",
  kind: "hybrid",
  description:
    "Which service action versions have recorded invocation states for this incident? Uses host version bindings and at most 25 recent invocations. Never starts an action.",
  evidenceFields: ["catalog"],
  config: obj({
    incident: id,
    catalog: obj({
      service: id,
      coverage,
      definitions: unique(
        obj({ action: id, version: alias, invocationIds: ids(25) }),
        (r) => r.action + "/" + r.version,
        24,
      ),
    }).refine((c) => distinct(c.definitions.flatMap((r) => r.invocationIds))),
  }),
  answer: obj({
    ...incidentFields,
    catalogCoverage: coverage,
    atLimit: z.boolean(),
    otherIncidentCount: z.int().nonnegative(),
    actions: list(
      obj({
        action: id,
        version: alias,
        records: list(invocation, 25),
        evidence: z.enum(["recorded", "association_only", "incomplete_history"]),
      }),
      24,
    ),
    unbound: list(invocation, 25),
  }),
  async collect(o, io) {
    const incident = await readIncident(o.incident, io);
    check(incident.service === o.catalog.service);
    const { body } = await io.get("/automation_actions/invocations", { incident_id: o.incident });
    const { invocations } = z
      .object({
        ...terminal,
        invocations: unique(
          z.object({
            id,
            action_id: id,
            state: invocationState,
            timing: list(transition, 32).optional(),
            metadata: z.object({ incident: z.object({ id }) }),
          }),
          (r) => r.id,
          25,
        ),
      })
      .parse(body);
    const atLimit = invocations.length === 25;
    const current = invocations
      .filter((r) => r.metadata.incident.id === o.incident)
      .map((r) => {
        const created = r.timing?.filter((t) => t.state === "created") ?? [];
        check(created.length <= 1);
        const createdAt = created.length
          ? Math.floor(Date.parse(created[0].timestamp ?? created[0].creation_timestamp) / 1000)
          : null;
        check(createdAt === null || (createdAt >= incident.openedAt && createdAt <= io.now));
        return { invocation: r.id, action: r.action_id, state: r.state, createdAt };
      })
      .sort((a, b) => (a.createdAt ?? Infinity) - (b.createdAt ?? Infinity) || cmp(a.invocation, b.invocation));
    const otherIncidentCount = invocations.length - current.length;
    const bound = new Set();
    const actions = [...o.catalog.definitions]
      .sort(by((r) => r.action + "/" + r.version))
      .map(({ action, version, invocationIds }) => {
        const records = current.filter((r) => r.action === action && invocationIds.includes(r.invocation));
        for (const r of records) bound.add(r.invocation);
        const uncertain = current.some(
          (r) =>
            r.action === action &&
            !o.catalog.definitions.some((d) => d.action === action && d.invocationIds.includes(r.invocation)),
        );
        return {
          action,
          version,
          records,
          evidence: records.length
            ? "recorded"
            : uncertain || atLimit || o.catalog.coverage === "partial"
              ? "incomplete_history"
              : "association_only",
        };
      });
    return {
      ...incident,
      catalogCoverage: o.catalog.coverage,
      atLimit,
      otherIncidentCount,
      actions,
      unbound: current.filter((r) => !bound.has(r.invocation)),
    };
  },
};

const channelKey = (r) => r.commitment + "/" + r.channel;
const commitment = obj({ commitment: alias, channel: alias, due: epoch });
const communication = {
  name: "pd_incident_update_deadlines",
  kind: "hybrid",
  description:
    "Which scheduled incident updates are overdue by channel, and which are due next? Requires channel publication records, never sends updates.",
  evidenceFields: ["schedule", "publications"],
  config: obj({
    incident: id,
    schedule: obj({ incident: id, commitments: unique(commitment, channelKey, 40) }),
    publications: obj({
      incident: id,
      cutoff: epoch,
      channels: unique(obj({ channel: alias, coverage }), (r) => r.channel, 40),
      records: list(obj({ incident: id, commitment: alias, channel: alias, at: epoch }), 120),
    }),
  }).refine((o) => o.incident === o.schedule.incident && o.incident === o.publications.incident),
  answer: obj({
    ...incidentFields,
    cutoff: epoch,
    nextDue: epoch.nullable(),
    uncovered: list(alias, 40),
    unusedRecords: z.int().nonnegative(),
    updates: list(
      commitment.extend({
        firstPublished: epoch.nullable(),
        state: z.enum(["on_time", "late", "overdue", "upcoming", "unknown"]),
      }),
      40,
    ),
  }),
  async collect(o, io) {
    const incident = await readIncident(o.incident, io);
    const { cutoff, channels, records } = o.publications;
    check(incident.openedAt <= cutoff && cutoff <= io.now);
    const uncovered = new Set();
    let used = 0;
    const updates = [...o.schedule.commitments]
      .sort((a, b) => a.due - b.due || cmp(channelKey(a), channelKey(b)))
      .map((row) => {
        check(row.due >= incident.openedAt);
        const observed = records.filter(
          (r) =>
            r.incident === o.incident &&
            channelKey(r) === channelKey(row) &&
            r.at >= incident.openedAt &&
            r.at <= cutoff,
        );
        used += observed.length;
        const firstPublished = observed.length ? Math.min(...observed.map((r) => r.at)) : null;
        const complete = channels.some((r) => r.channel === row.channel && r.coverage === "complete");
        if (!complete) uncovered.add(row.channel);
        const state =
          firstPublished !== null && firstPublished <= row.due
            ? "on_time"
            : !complete
              ? "unknown"
              : firstPublished !== null
                ? "late"
                : row.due < cutoff
                  ? "overdue"
                  : "upcoming";
        return { ...row, firstPublished, state };
      });
    const nextDue = updates.find((u) => u.due >= cutoff && u.firstPublished === null)?.due ?? null;
    return {
      ...incident,
      cutoff,
      nextDue,
      uncovered: [...uncovered].sort(),
      unusedRecords: records.length - used,
      updates,
    };
  },
};

const fieldValue = z.union([z.string(), z.boolean(), z.number(), list(z.string(), 100)]).nullable();
const rule = obj({ rule: alias, class: alias, field: id });
const required = {
  name: "pd_team_field_backlog",
  kind: "hybrid",
  description:
    "Which required custom fields need attention per team under the selected service classes and rule version? Returns presence only.",
  evidenceFields: ["policy", "services"],
  config: obj({
    services: unique(obj({ service: id, class: alias }), (r) => r.service, 12, 1),
    policy: obj({ version: alias, rules: unique(rule, (r) => r.rule, 12, 1) }),
  }).refine(
    (o) =>
      distinct(o.policy.rules.map((r) => r.class + "/" + r.field)) &&
      o.services.reduce((n, s) => n + o.policy.rules.filter((r) => r.class === s.class).length, 0) <= 24,
  ),
  answer: obj({
    version: alias,
    notApplicable: ids(12),
    presentCount: z.int().nonnegative(),
    backlog: list(rule.extend({ service: id, teams: ids(8).nullable(), state: z.enum(["missing", "unknown"]) }), 24),
    byTeam: list(obj({ team: id.nullable(), items: list(z.int().nonnegative(), 24) }), 97),
  }),
  async collect(o, io) {
    const backlog = [],
      notApplicable = [],
      groups = new Map();
    let presentCount = 0;
    for (const row of [...o.services].sort(by((r) => r.service))) {
      const { service } = row;
      const rules = o.policy.rules.filter((r) => r.class === row.class).sort(by((r) => r.rule));
      if (!rules.length) {
        notApplicable.push(service);
        continue;
      }
      const path = "/services/" + service;
      const detail = z
        .object({ id: z.literal(service), teams: unique(z.object({ id }), (t) => t.id, 8).nullish() })
        .parse((await io.get(path)).body.service);
      const teams = detail.teams?.map((t) => t.id).sort() ?? null;
      const { custom_fields } = z
        .object({
          ...terminal,
          custom_fields: unique(z.object({ id, value: fieldValue.optional() }), (r) => r.id, 256),
        })
        .parse((await io.get(path + "/custom_fields/values")).body);
      for (const rule of rules) {
        const value = custom_fields.find((f) => f.id === rule.field)?.value;
        const missing =
          value === null ||
          (typeof value === "string" && !value.trim()) ||
          (Array.isArray(value) && value.every((v) => !v.trim()));
        if (!missing && value !== undefined) {
          presentCount++;
          continue;
        }
        const index = backlog.push({ ...rule, service, teams, state: missing ? "missing" : "unknown" }) - 1;
        for (const team of teams?.length ? teams : [null]) {
          if (!groups.has(team)) groups.set(team, []);
          groups.get(team).push(index);
        }
      }
    }
    const byTeam = [...groups].map(([team, items]) => ({ team, items })).sort(by((g) => g.team ?? ""));
    return { version: o.policy.version, notApplicable, presentCount, backlog, byTeam };
  },
};

export const collectors = {
  "pagerduty/deployment_rca": deployment,
  "pagerduty/escalation_resolver": handoff,
  "pagerduty/incident_automation_triage": automation,
  "pagerduty/related_incident_audit": related,
  "pagerduty/required_field_audit": required,
  "pagerduty/service_topology_snapshot": topology,
  "pagerduty/status_post_ready": communication,
  "pagerduty/workflow_finder": workflow,
};
