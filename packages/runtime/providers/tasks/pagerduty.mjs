import { createHash } from "node:crypto";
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
const second = 1_000_000_000n;
// Date.parse handles the UTC offset, but would truncate the fractional second.
function instant(timestamp) {
  const fraction = /\.(\d+)/.exec(timestamp)?.[1] ?? "";
  check(fraction.length <= 9);
  const seconds = Date.parse(timestamp.replace(/\.\d+/, "")) / 1000;
  return BigInt(seconds) * second + BigInt(fraction.padEnd(9, "0"));
}
const incidentFields = { incident: id, service: id, openedAt: epoch };
async function readIncident(incident, io) {
  const { body } = await io.get("/incidents/" + incident);
  const row = z
    .object({ id: z.literal(incident), service: z.object({ id }), created_at: z.iso.datetime({ offset: true }) })
    .parse(body.incident);
  const opened = instant(row.created_at);
  check(opened % second === 0n);
  const openedAt = epoch.parse(Number(opened / second));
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
  const targets = new Set(), dependents = new Set();
  let excludedBusiness = 0;
  for (const { supporting_service: target, dependent_service: source } of relationships) {
    check(isSelf(source) || isSelf(target));
    if (isSelf(target) && source.type === "technical_service_reference") dependents.add(source.id);
    if (!isSelf(source)) continue;
    if (target.type === "technical_service_reference") targets.add(target.id);
    else excludedBusiness++;
  }
  return { targets: [...targets].sort(), dependents, excludedBusiness };
}

const change = obj({ change: alias, service: id, environment: alias, at: epoch });
const observedChange = change.extend({
  subsecondNanoseconds: z.int().min(1).max(999_999_999).optional().describe("Fraction added to Unix second at, omitted when zero"),
});
const changeTime = row => BigInt(row.at) * second + BigInt(row.subsecondNanoseconds ?? 0);
const deploymentScope = {
  incident: id,
  environment: alias,
  lookbackMinutes: z.int().min(1).max(10080),
  openingDependencies: obj({ ...incidentFields, coverage, targets: ids(48) }).optional(),
};
const deployments = obj({ coverage, records: unique(change, (r) => r.change, 48) });
const utc = (t) => new Date(t * 1000).toISOString().replace(".000Z", "Z");

// The host attests that each selected integration records only deployments
// to this environment. A generic change event cannot establish either fact.
async function deploymentEvents(streams, incident, targets, since, io) {
  check(streams.every((s) => s.service === incident.service || targets.includes(s.service)));
  const records = [];
  for (const { service, integration, environment } of streams) {
    const { body } = await io.get("/services/" + service + "/change_events", {
      "integration_ids[]": integration, since: utc(since), until: utc(incident.openedAt), limit: "48",
    });
    const page = z.object({
      ...terminal,
      offset: z.literal(0).nullish(),
      total: z.int().nonnegative().nullish(),
      change_events: list(z.object({
        id: alias, type: z.literal("change_event"), timestamp: z.iso.datetime({ offset: true }),
        services: z.tuple([z.object({ id: z.literal(service) })]),
        integration: z.object({ id: z.literal(integration) }),
      }), 48 - records.length),
    }).parse(body);
    check(page.total == null || page.total === page.change_events.length);
    for (const row of page.change_events) {
      const timestamp = instant(row.timestamp);
      check(timestamp >= BigInt(since) * second && timestamp <= BigInt(incident.openedAt) * second);
      const fraction = Number(timestamp % second);
      records.push({ change: row.id, service, environment, at: Number(timestamp / second),
        ...(fraction && { subsecondNanoseconds: fraction }) });
    }
  }
  return deployments.extend({ records: unique(observedChange, r => r.change, 48) }).parse({ coverage: "partial", records });
}
// The service's membership at opening applies to all its changes. A newer
// change for that same service always outranks an older one, even if the
// service itself might be out of scope.
function openingRecency(candidates, excluded, opening, coverage) {
  const definite = candidates.filter(r => r.link === "affected" || opening);
  const latest = definite.length ? changeTime(definite[0]) : null;
  const uncertain = opening ? excluded.filter(r => r.reason === "opening_unknown") : [
    ...candidates.filter(r => r.link === "direct_dependency"),
    ...excluded.filter(r => r.reason === "outside_direct_scope"),
  ];
  const contenders = uncertain.filter(r =>
    (latest === null || changeTime(r) >= latest) &&
    !uncertain.some(s => s.service === r.service && changeTime(s) > changeTime(r)));
  const changes = rows => rows.map(r => r.change).sort();
  return {
    latestConfirmedInScope: changes(definite.filter(r => changeTime(r) === latest)),
    couldTie: changes(contenders.filter(r => changeTime(r) === latest)),
    couldLead: changes(contenders.filter(r => latest === null || changeTime(r) > latest)),
    conclusion: coverage === "partial" ? "partial_records" : contenders.length ? "needs_opening_links"
      : latest === null ? "none_in_window" : "settled",
  };
}

const deployment = {
  name: "pd_incident_deployment_candidates",
  kind: "hybrid",
  description:
    "Which supplied deployments preceded incident creation on the affected service or a direct technical dependency at opening (current graph if omitted)? Shows which opening links could change the latest set. Timing cannot establish cause.",
  evidenceFields: ["deployments"],
  config: z.union([
    obj({ ...deploymentScope, deployments }),
    obj({
      ...deploymentScope,
      deploymentStreams: unique(obj({ service: id, integration: id, environment: alias }), (s) => s.integration, 12, 1),
    }),
  ]),
  answer: obj({
    ...incidentFields,
    environment: alias,
    since: epoch,
    dependencyBasis: z.enum(["current_only", "opening_complete", "opening_partial"]).optional(),
    openingOnly: ids(48).optional(),
    stillLinked: ids(48).optional(),
    currentOnly: ids(48).optional(),
    omittedCurrentOnly: z.int().nonnegative().optional(),
    deploymentCoverage: coverage,
    recency: obj({
      latestConfirmedInScope: list(alias, 48), couldTie: list(alias, 48), couldLead: list(alias, 48),
      conclusion: z.enum(["partial_records", "needs_opening_links", "none_in_window", "settled"]),
    }).optional(),
    excludedBusiness: z.int().nonnegative(),
    candidates: list(observedChange.extend({ beforeSeconds: epoch, link: z.enum(["affected", "direct_dependency"]) }), 48),
    excluded: list(
      observedChange.extend({ reason: z.enum(["environment", "not_prior", "before_window", "outside_direct_scope", "linked_later", "opening_unknown"]) }),
      48,
    ),
  }),
  async collect(o, io) {
    const incident = await readIncident(o.incident, io);
    const { targets, excludedBusiness } = await dependencies(incident.service, io);
    const opening = o.openingDependencies;
    if (opening) check(opening.incident === incident.incident && opening.service === incident.service &&
      opening.openedAt === incident.openedAt && !opening.targets.includes(incident.service));
    const eligible = opening?.targets ?? targets;
    const currentOnly = targets.filter(t => !eligible.includes(t));
    const since = Math.max(0, incident.openedAt - o.lookbackMinutes * 60);
    const source = o.deployments ?? await deploymentEvents(o.deploymentStreams, incident, [...targets, ...eligible], since, io);
    const candidates = [],
      excluded = [];
    for (const row of [...source.records].sort((a, b) => cmp(changeTime(b), changeTime(a)) || cmp(a.change, b.change))) {
      const affected = row.service === incident.service;
      const reason =
        row.environment !== o.environment
          ? "environment"
          : row.at >= incident.openedAt
            ? "not_prior"
            : row.at < since
              ? "before_window"
              : !affected && !eligible.includes(row.service)
                ? opening?.coverage === "partial" ? "opening_unknown"
                  : targets.includes(row.service) ? "linked_later" : "outside_direct_scope"
                : null;
      if (reason) excluded.push({ ...row, reason });
      else
        candidates.push({
          ...row,
          beforeSeconds: Number((BigInt(incident.openedAt) * second - changeTime(row)) / second),
          link: affected ? "affected" : "direct_dependency",
        });
    }
    return {
      ...incident,
      environment: o.environment,
      since,
      dependencyBasis: opening ? "opening_" + opening.coverage : "current_only",
      ...(opening && {
        openingOnly: eligible.filter(t => !targets.includes(t)).sort(),
        stillLinked: eligible.filter(t => targets.includes(t)).sort(),
        currentOnly: currentOnly.slice(0, 48),
        omittedCurrentOnly: Math.max(0, currentOnly.length - 48),
      }),
      deploymentCoverage: source.coverage,
      recency: openingRecency(candidates, excluded, opening, source.coverage),
      excludedBusiness,
      candidates,
      excluded,
    };
  },
};

// Work only inside the selected induced graph. A shortest witness is relative to that graph.
function shortest(start, focus, graph, allow = () => true) {
  const paths = [];
  const queue = [[start]],
    seen = new Set([start]);
  for (const path of queue) {
    for (const next of graph.get(path.at(-1)).dependsOn) {
      if (seen.has(next) || !allow(path.at(-1), next)) continue;
      seen.add(next);
      if (focus.includes(next)) paths.push([...path, next]);
      queue.push([...path, next]);
    }
  }
  return paths;
}
// Check every alternative, including longer paths around a cycle. Any
// mandatory intermediate must occur on the shortest witness as well.
// Reference rows by index to avoid re-serializing each pair up to ten times.
function pathSensitivity(paths, graph, reads) {
  const uncorroborated = [], cuts = new Map();
  const bothEndpoints = (a, b) => reads.get(a).targets.includes(b) && reads.get(b).dependents.has(a);
  for (const [index, { service, focus, path }] of paths.entries()) {
    if (!shortest(service, [focus], graph, bothEndpoints).length) uncorroborated.push(index);
    for (const node of path.slice(1, -1)) {
      if (shortest(service, [focus], graph, (_, next) => next !== node).length) continue;
      if (!cuts.has(node)) cuts.set(node, []);
      cuts.get(node).push(index);
    }
  }
  const requiredIntermediates = [...cuts].map(([service, pathIndexes]) => ({ service, pathIndexes }))
    .sort((a, b) => b.pathIndexes.length - a.pathIndexes.length || cmp(a.service, b.service));
  return { requiredIntermediates, uncorroborated };
}

const pathIndexes = list(z.int().min(0).max(43), 44);
const topology = {
  name: "pd_dependency_paths",
  kind: "direct",
  description:
    "Which selected technical services depend on a focus? Tests which intermediates are on every observed path and which pairs rely on one-sided links. Selected graph only.",
  config: obj({ services: ids(12, 1), focus: ids(4, 1) }).refine((o) => o.focus.every((s) => o.services.includes(s))),
  answer: obj({
    focus: ids(4),
    graph: list(obj({ service: id, dependsOn: ids(12), outsideSelection: z.int().nonnegative() }), 12),
    paths: list(obj({ service: id, focus: id.optional(), path: ids(12), partialLists: ids(12) }), 44),
    noObservedPath: ids(12),
    sensitivity: obj({
      requiredIntermediates: list(obj({ service: id, pathIndexes }), 12),
      uncorroborated: pathIndexes,
    }).optional().describe("Zero-based paths indexes. Required intermediates break the selected pair when omitted from the observed graph. Uncorroborated pairs lose all paths if one-sided edges are omitted. Neither implies an outage."),
    oneSidedEdges: list(obj({
      dependent: id, supporting: id, observedAt: z.enum(["dependent", "supporting"]),
    }), 12 * 11, 1).optional(),
  }),
  async collect(o, io) {
    const reads = new Map(), graph = new Map();
    for (const service of [...o.services].sort()) reads.set(service, await dependencies(service, io));

    // Each selected pair can appear in either endpoint read. Preserve direction
    // and mark disagreements before searching the union of observed edges.
    const oneSidedEdges = [], partial = new Set();
    for (const [service, { targets, excludedBusiness }] of reads) {
      const dependsOn = [];
      const outsideSelection = targets.filter(t => !reads.has(t)).length + excludedBusiness;
      if (outsideSelection) partial.add(service);
      for (const [supporting, { dependents }] of reads) {
        const outgoing = targets.includes(supporting), incoming = dependents.has(service);
        if (outgoing || incoming) dependsOn.push(supporting);
        if (outgoing !== incoming) {
          oneSidedEdges.push({ dependent: service, supporting, observedAt: outgoing ? "dependent" : "supporting" });
          partial.add(service);
        }
      }
      graph.set(service, { service, dependsOn, outsideSelection });
    }
    const paths = [],
      noObservedPath = [];
    for (const service of graph.keys()) {
      const witnesses = shortest(service, o.focus, graph);
      if (!witnesses.length && !o.focus.includes(service)) noObservedPath.push(service);
      for (const path of witnesses) {
        paths.push({ service, focus: path.at(-1), path, partialLists: path.filter((s) => partial.has(s)) });
      }
    }
    return { focus: [...o.focus].sort(), graph: [...graph.values()], paths, noObservedPath,
      sensitivity: pathSensitivity(paths, graph, reads),
      ...(oneSidedEdges.length ? { oneSidedEdges } : {}) };
  },
};

const journal = obj({ account: alias, stream: alias });
// Start with a through-cutoff snapshot, then accept only adjacent (afterCutoff, cutoff] batches.
// Revalidate the complete accumulated record before advancing the checkpoint.
function appendBatch(io, batch, schema, fields) {
  check(io.history && batch.cutoff <= io.now);
  const { afterCutoff, ...combined } = batch;
  const prior = io.history.previous && schema.parse(io.history.previous.value);
  check((prior?.cutoff ?? null) === afterCutoff && (afterCutoff === null || afterCutoff < batch.cutoff));
  if (prior?.coverage === "partial") combined.coverage = "partial";
  for (const field of fields) {
    check(batch[field].every((r) => r.at <= batch.cutoff && (afterCutoff === null || r.at > afterCutoff)));
    combined[field] = [...(prior?.[field] ?? []), ...batch[field]];
  }
  return schema.parse(combined);
}

const shiftEvent = obj({ transfer: alias, type: z.enum(["request", "ack"]), at: epoch });
const shiftScope = { shift: alias, start: epoch, end: epoch, deadlineMinutes: z.int().min(1).max(1440) };
const shiftLog = obj({ shift: alias, coverage, cutoff: epoch, events: list(shiftEvent, 48) });
const transferIndexes = list(z.int().min(0).max(47), 48);
const overdueTime = obj({
  seconds: epoch, simultaneousSeconds: epoch,
  peak: obj({ start: epoch, end: epoch, transfers: transferIndexes }).nullable(),
});
// Sweep only positive-length intervals. Adjacent requests at a shared
// boundary never count as simultaneous. Peak ties retain the earliest slice.
function overdueTimeFor(transfers, cutoff, deadline, includeUnknown) {
  const intervals = [];
  for (const [index, row] of transfers.entries()) {
    if (row.state !== "acknowledged" && row.state !== "overdue" &&
        !(row.state === "unknown" && includeUnknown)) continue;
    const start = row.requestedAt + deadline, end = row.acknowledgedAt ?? cutoff;
    if (start < end) intervals.push({ index, start, end });
  }
  const bounds = [...new Set(intervals.flatMap(r => [r.start, r.end]))].sort(cmp);
  let seconds = 0, simultaneousSeconds = 0, peak = null;
  for (let i = 1; i < bounds.length; i++) {
    const start = bounds[i - 1], end = bounds[i];
    const active = intervals.filter(r => r.start <= start && start < r.end).map(r => r.index);
    if (active.length) seconds += end - start;
    if (active.length > 1) simultaneousSeconds += end - start;
    if (active.length > (peak?.transfers.length ?? 0)) peak = { start, end, transfers: active };
  }
  return { seconds, simultaneousSeconds, peak };
}

// Never collapse distinct events to a tied or earlier second.
const timestamp = z.iso.datetime({ offset: true }).refine(t => !/\.\d*[1-9]/.test(t));
function eventSecond(value, since, until) {
  const at = epoch.parse(Date.parse(value) / 1000);
  check(at >= since && at <= until);
  return at;
}

const assignmentHandoffs = unique(obj({ incident: id, assignee: id, transfer: alias }),
  r => r.incident, 24, 1).refine(rows => distinct(rows.map(r => r.transfer)));
const userReference = z.object({ type: z.literal("user_reference"), id });
const logRecord = z.object({
  id, created_at: timestamp, incident: z.object({ type: z.literal("incident_reference"), id }),
  agent: z.unknown().optional(), assignees: z.unknown().optional(),
  type: z.enum(["assign_log_entry", "acknowledge_log_entry", "acknowledgement_log_entry",
    "trigger_log_entry", "annotate_log_entry", "notify_log_entry", "resolve_log_entry"]),
});
const logPage = z.object({
  ...terminal, more: z.literal(false), offset: z.literal(0), limit: z.literal(100),
  total: z.int().nonnegative(), log_entries: list(logRecord, 100, 1),
});

// The host designates incidents where the sole assignment is the handoff.
// No escalation, reassignment or other responder's receipt can stand in for it.
async function assignmentLog(o, io) {
  const cutoff = o.cutoff ?? io.now;
  check(o.start < cutoff && cutoff <= io.now);
  const events = [], seen = new Set();
  for (const { incident, assignee, transfer } of o.assignmentHandoffs) {
    const { body } = await io.get("/incidents/" + incident + "/log_entries", {
      since: utc(o.start), until: utc(cutoff), is_overview: "false", offset: "0", limit: "100", total: "true",
    });
    const page = logPage.parse(body);
    check(page.total === page.log_entries.length);
    let request, ack;
    const triggers = [], resolutions = [];
    for (const row of page.log_entries) {
      check(row.incident.id === incident && !seen.has(row.id));
      seen.add(row.id);
      const at = eventSecond(row.created_at, o.start, cutoff);
      if (row.type === "assign_log_entry") {
        const [target] = z.tuple([userReference]).parse(row.assignees);
        check(request === undefined && target.id === assignee && at < o.end);
        request = at;
      } else if (row.type === "acknowledge_log_entry" || row.type === "acknowledgement_log_entry") {
        check(ack === undefined && userReference.parse(row.agent).id === assignee);
        ack = at;
      } else if (row.type === "trigger_log_entry") triggers.push(at);
      else if (row.type === "resolve_log_entry") resolutions.push(at);
    }
    check(request !== undefined && (ack === undefined || request < ack) &&
      triggers.every(t => t <= request) && resolutions.every(t => ack !== undefined && t > ack));
    events.push({ transfer, type: "request", at: request });
    if (ack !== undefined) events.push({ transfer, type: "ack", at: ack });
  }
  return shiftLog.parse({ shift: o.shift, coverage: o.coverage, cutoff, events });
}

const handoff = {
  name: "pd_shift_ack_deadlines",
  kind: "local",
  kinds: ["local", "hybrid"],
  kindFor: o => o.assignmentHandoffs ? "hybrid" : "local",
  description: "Which handoff requests still lack acknowledgment after the shift deadline? Measures simultaneous delays and checks the effect of missing receipts. Supplied events only.",
  evidenceFields: ["log"],
  config: z.union([
    obj({ ...shiftScope, log: shiftLog }),
    obj({ ...shiftScope, journal, log: shiftLog.extend({ afterCutoff: epoch.nullable() }) }),
    obj({ ...shiftScope, assignmentHandoffs, coverage, cutoff: epoch.optional() }),
  ]).refine(o => o.start < o.end && (o.log ? o.shift === o.log.shift && o.log.cutoff >= o.start
    : o.cutoff === undefined || o.cutoff > o.start)),
  historyKey: ({ journal, shift, start, end, deadlineMinutes }) =>
    journal ? { journal, shift, start, end, deadlineMinutes } : null,
  answer: obj({
    shift: alias,
    cutoff: epoch,
    deadlineMinutes: z.int(),
    coverage,
    openRequests: list(alias, 48).optional(),
    overdueWindows: obj({
      confirmed: overdueTime, includingUnknown: overdueTime, excluded: transferIndexes,
    }).optional().describe("Elapsed time for recorded requests only. Zero-based transfer indexes. Invalid and unpaired records excluded."),
    transfers: list(
      obj({
        transfer: alias,
        requestedAt: epoch.nullable(),
        acknowledgedAt: epoch.nullable(),
        ageSeconds: epoch.nullable(),
        responseSeconds: epoch.nullable().optional(),
        lateSeconds: epoch.nullable().optional(),
        state: z.enum(["overdue", "pending", "acknowledged", "unknown", "invalid_order", "unpaired_ack"]),
      }),
      48,
    ),
  }),
  async collect(o, io) {
    const log = o.assignmentHandoffs ? await assignmentLog(o, io)
      : o.journal ? appendBatch(io, o.log, shiftLog, ["events"]) : o.log;
    const { cutoff, coverage, events } = log;
    check(log.shift === o.shift && cutoff <= io.now);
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
        const responseSeconds = state === "acknowledged" ? ack - request : null;
        const lateSeconds = responseSeconds === null ? null : Math.max(0, responseSeconds - o.deadlineMinutes * 60);
        return { transfer, requestedAt: request, acknowledgedAt: ack, ageSeconds, state, responseSeconds, lateSeconds };
      })
      .sort((a, b) => (b.ageSeconds ?? -1) - (a.ageSeconds ?? -1) || cmp(a.transfer, b.transfer));
    if (o.journal) io.history.save(log);
    const openRequests = transfers.filter(t => ["pending", "overdue"].includes(t.state)).map(t => t.transfer);
    const overdueWindows = {
      confirmed: overdueTimeFor(transfers, cutoff, o.deadlineMinutes * 60, false),
      includingUnknown: overdueTimeFor(transfers, cutoff, o.deadlineMinutes * 60, true),
      excluded: transfers.flatMap((t, i) => ["invalid_order", "unpaired_ack"].includes(t.state) ? [i] : []),
    };
    return { shift: o.shift, cutoff, deadlineMinutes: o.deadlineMinutes, coverage, transfers, openRequests, overdueWindows };
  },
};

const decision = z.enum(["confirmed", "dismissed"]);
const pairIds = { a: id, b: id };
const pairKey = (row) => [row.a, row.b].sort().join("/");
const vote = obj({ ...pairIds, decision, at: epoch, id: alias.optional() });
const resolution = vote.extend({ id: alias, supersedes: list(alias, 60, 2).refine(distinct) });
const reviewQueue = obj({
  cutoff: epoch,
  coverage,
  nominations: list(obj({ ...pairIds, group: alias, at: epoch }), 40),
  decisions: list(z.union([vote, resolution]), 60),
});
// Repeated votes must all be cited. After an applied resolution, the
// resolution itself is the only surviving vote from the old conflict.
function conflictReview(pending, pairs, coverage) {
  return pending.flatMap((pair, pendingIndex) => {
    if (pair.reason !== "conflict") return [];
    const { active } = pairs.get(pairKey(pair));
    const since = active.find(r => r.decision !== active[0].decision).at;
    const activeIds = active.flatMap(r => r.id ? [r.id] : []);
    const anonymous = active.length - activeIds.length;
    return [{
      pendingIndex, since, lastVoteAt: active.at(-1).at, activeIds, anonymous,
      canReferenceAll: coverage === "complete" && !anonymous,
    }];
  }).sort((a, b) => a.since - b.since || a.pendingIndex - b.pendingIndex);
}

const relationship = z.object({ type: z.enum(["machine_learning_inferred", "service_dependency"]) });
const relationshipPage = z.object({
  ...terminal, offset: z.literal(0).nullish(), total: z.int().nonnegative().nullish(),
  related_incidents: unique(z.object({
    incident: z.object({ id, created_at: timestamp }),
    relationships: unique(relationship, r => r.type, 2, 1),
  }), r => r.incident.id, 20),
});

// This endpoint has a 20-incident window and no relationship creation time.
// Nominate at observation, never at incident creation or from feedback counts.
async function nominateRelated({ relatedIncident: a, queue, journal }, io) {
  if (journal) check(io.history);
  const prior = journal && io.history.previous ? reviewQueue.parse(io.history.previous.value) : queue;
  const nominations = [...(prior?.nominations ?? [])], decisions = prior?.decisions ?? [];
  if (prior) check(prior.cutoff <= io.now && [...nominations, ...decisions].every(r =>
    r.at <= prior.cutoff && r.a !== r.b && (r.a === a || r.b === a)));
  const { body } = await io.get("/incidents/" + a + "/related_incidents");
  const page = relationshipPage.parse(body);
  check(page.total == null || page.total === page.related_incidents.length);
  for (const { incident, relationships } of page.related_incidents) {
    const b = incident.id;
    check(a !== b);
    const opened = eventSecond(incident.created_at, 0, io.now);
    const key = pairKey({ a, b });
    const previous = nominations.filter(row => pairKey(row) === key);
    check(previous.every(row => row.at >= opened));
    for (const { type: group } of relationships) {
      if (!previous.some(row => row.group === group)) nominations.push({ a, b, group, at: io.now });
    }
  }
  return reviewQueue.parse({ coverage: "partial", cutoff: io.now, nominations, decisions });
}

const related = {
  name: "pd_incident_pair_review_queue",
  kind: "local",
  kinds: ["local", "direct", "hybrid"],
  kindFor: o => !o.relatedIncident ? "local" : o.queue ? "hybrid" : "direct",
  description:
    "Which supplied incident pairs need review? Deduplicates reverse pairs and identifies surviving votes and missing references for each open conflict.",
  evidenceFields: ["queue"],
  config: z.union([
    obj({ queue: reviewQueue }),
    obj({ journal, queue: reviewQueue.extend({ afterCutoff: epoch.nullable() }) }),
    obj({ relatedIncident: id, queue: reviewQueue.optional() }),
    obj({ relatedIncident: id, journal }),
  ]).refine(({ queue, relatedIncident }) => !queue || [...queue.nominations, ...queue.decisions].every(r =>
    r.a !== r.b && (!relatedIncident || r.a === relatedIncident || r.b === relatedIncident))),
  historyKey: o => o.journal && o.relatedIncident ? { journal: o.journal, relatedIncident: o.relatedIncident }
    : o.journal ?? null,
  answer: obj({
    cutoff: epoch,
    coverage,
    unmatchedDecisions: z.int().nonnegative(),
    conflictReview: list(obj({
      pendingIndex: z.int().min(0).max(39), since: epoch, lastVoteAt: epoch,
      activeIds: list(alias, 60), anonymous: z.int().min(0).max(60), canReferenceAll: z.boolean(),
    }), 30).optional().describe("By observed conflict onset. Zero-based pending index. Complete references require full history and named active votes."),
    resolutions: list(obj({
      ...pairIds, id: alias, at: epoch, decision, applied: z.boolean(),
      replaced: list(obj({ id: alias, at: epoch, decision }), 59),
    }), 60).optional(),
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
  async collect(o, io) {
    const queue = o.relatedIncident ? await nominateRelated(o, io)
      : o.journal ? appendBatch(io, o.queue, reviewQueue, ["nominations", "decisions"]) : o.queue;
    const { cutoff, coverage } = queue;
    check(cutoff <= io.now);
    const pairs = new Map();
    for (const row of queue.nominations) {
      if (row.at > cutoff) continue;
      const key = pairKey(row);
      const entry = pairs.get(key) ?? { groups: new Set(), since: row.at, active: [] };
      entry.groups.add(row.group);
      entry.since = Math.min(entry.since, row.at);
      pairs.set(key, entry);
    }
    let unmatchedDecisions = 0;
    check(distinct(queue.decisions.flatMap(r => r.id ? [r.id] : [])));
    const resolutions = [];
    for (const row of [...queue.decisions].sort((a, b) => a.at - b.at || cmp(a.id ?? "", b.id ?? ""))) {
      if (row.at > cutoff) continue;
      const entry = pairs.get(pairKey(row));
      if (!entry || row.at < entry.since) {
        unmatchedDecisions++;
        continue;
      }
      if (row.supersedes) {
        // A resolution needs explicit, strictly older witnesses from this pair.
        // Partial or stale references never count as a fresh vote.
        const simultaneous = queue.decisions.some(r => r !== row && r.at === row.at && pairKey(r) === pairKey(row));
        const applied = coverage === "complete" && !simultaneous && entry.active.length === row.supersedes.length &&
          entry.active.every(r => r.id && r.at < row.at && row.supersedes.includes(r.id)) &&
          new Set(entry.active.map(r => r.decision)).size > 1;
        const replaced = applied ? entry.active.map(({ id, at, decision }) => ({ id, at, decision })) : [];
        const [a, b] = pairKey(row).split("/");
        resolutions.push({ a, b, id: row.id, at: row.at, decision: row.decision, applied, replaced });
        if (!applied) continue;
        entry.active = [];
      }
      entry.active.push(row);
    }
    const pending = [],
      reviewed = [];
    for (const [key, { groups, since, active }] of [...pairs].sort(by(([key]) => key))) {
      const decisions = new Set(active.map(row => row.decision));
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
    if (o.journal) io.history.save(queue);
    pending.sort(by((r) => r.since));
    // Leave 300 bytes for the fixed observation envelope. Long decision IDs
    // can fill the original report. Never publish a partial reference list.
    const report = { cutoff, coverage, unmatchedDecisions, resolutions, pending, reviewed };
    const enriched = { ...report, conflictReview: conflictReview(pending, pairs, coverage) };
    return Buffer.byteLength(JSON.stringify(enriched)) <= 19700 ? enriched : report;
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
// Retain only the most recent full report and compact earlier results in the encrypted journal.
const sample = obj({ key: z.string().regex(/^[0-9a-f]{64}$/), result: step.shape.result });
const compactReport = obj({ at: epoch, samples: unique(sample, s => s.key, 32) });
const checkpoint = report.extend({ earlier: list(compactReport, 6).optional() });
function conditionKey(r) {
  const parameters = [...r.parameters].sort(by(p => p.key)).map(p => [p.key, p.value]);
  return createHash("sha256").update(JSON.stringify([r.step, r.version, r.criterion, parameters])).digest("hex");
}
function compact(r) {
  return { at: r.at, samples: r.steps.map(s => ({ key: conditionKey(s), result: s.result })) };
}
function seriesFor(current, reports) {
  const key = conditionKey(current);
  const results = reports.flatMap(r => r.samples.filter(s => s.key === key).map(s => s.result));
  let alternations = 0;
  for (let i = 1; i < results.length; i++) {
    const prior = results[i - 1], next = results[i];
    if (prior !== "unknown" && next !== "unknown" && prior !== next) alternations++;
  }
  return {
    step: current.step, results, alternations,
    failures: results.filter(r => r === "fail").length,
    known: results.filter(r => r !== "unknown").length,
  };
}
// A missing or incomparable report breaks a consecutive failure run.
// A new regression after a recorded pass may still be a recurrence.
function failureEpisode(current, reports) {
  const key = conditionKey(current);
  const results = reports.map(r => r.samples.find(s => s.key === key)?.result);
  let start = results.length - 1;
  while (start > 0 && results[start - 1] === "fail") start--;
  const lastPass = results.lastIndexOf("pass");
  return {
    step: current.step,
    runStartAt: reports[start].at,
    runLength: results.length - start,
    lastPassAt: reports[lastPass]?.at ?? null,
    onset: start === 0 ? "left_censored" : results[start - 1] === "pass" ? "after_pass" : "after_gap",
    failedBeforePass: lastPass < 0 ? null : results.slice(0, lastPass).includes("fail"),
  };
}

const rehearsalStream = obj({
  service: id, integration: id, workflow: alias, lookbackMinutes: z.int().min(1).max(10080),
  stepNames: list(alias, 64, 1).refine(distinct), parameterKeys: list(alias, 160).refine(distinct),
});
const rehearsalPage = z.object({
  ...terminal, offset: z.literal(0).nullish(), total: z.int().nonnegative().nullish(), limit: z.literal(9).optional(),
  change_events: unique(z.object({
    id, type: z.literal("change_event"), timestamp,
    services: z.tuple([z.object({ type: z.literal("service_reference"), id })]),
    integration: z.object({ type: z.literal("inbound_integration_reference"), id }),
    custom_details: obj({ workflow: alias, steps: report.shape.steps }),
  }), r => r.id, 8, 2),
});

// Only a dedicated integration can attest complete typed reports. The ninth
// slot detects overflow even when the service omits pagination metadata.
async function readRehearsals(scope, io) {
  const since = Math.max(0, io.now - 60 * scope.lookbackMinutes);
  const { body } = await io.get("/services/" + scope.service + "/change_events", {
    "integration_ids[]": scope.integration, since: utc(since), until: utc(io.now), limit: "9", offset: "0", total: "true",
  });
  const page = rehearsalPage.parse(body);
  check(page.total == null || page.total === page.change_events.length);
  const reports = page.change_events.map(row => {
    const { workflow, steps } = row.custom_details;
    check(row.services[0].id === scope.service && row.integration.id === scope.integration && workflow === scope.workflow);
    check(steps.length && steps.every(s => scope.stepNames.includes(s.step) &&
      s.parameters.every(p => scope.parameterKeys.includes(p.key))));
    return { workflow, steps, at: eventSecond(row.timestamp, since, io.now) };
  }).sort(by(r => r.at));
  check(distinct(reports.map(r => r.at)));
  return { before: reports.at(-2), after: reports.at(-1), earlier: reports.slice(0, -2) };
}

const workflow = {
  name: "pd_rehearsal_regressions",
  kind: "local",
  kinds: ["local", "hybrid"],
  kindFor: o => o.rehearsalStream ? "hybrid" : "local",
  description:
    "Which supplied rehearsal steps changed from pass to fail under identical criteria and parameters? Shows consecutive failures and earlier failures before a comparable pass.",
  evidenceFields: ["before", "after", "earlier"],
  config: z.union([
    obj({ before: report, after: report, earlier: list(report, 6).optional() }).refine(
      (o) => o.before.workflow === o.after.workflow && o.before.at < o.after.at &&
        (o.earlier ?? []).every((r, i, rows) => r.workflow === o.after.workflow && r.at < (rows[i + 1] ?? o.before).at),
    ),
    obj({ journal, after: report }),
    obj({ rehearsalStream }),
  ]),
  historyKey: (o) => o.journal ? { journal: o.journal, workflow: o.after.workflow } : null,
  answer: obj({
    workflow: alias,
    beforeAt: epoch,
    afterAt: epoch,
    regressions: list(alias, 32),
    failureEpisodes: list(obj({
      step: alias, runStartAt: epoch, runLength: z.int().min(1).max(8),
      lastPassAt: epoch.nullable(), onset: z.enum(["left_censored", "after_pass", "after_gap"]),
      failedBeforePass: z.boolean().nullable(),
    }), 32).optional(),
    series: list(obj({
      step: alias, results: list(step.shape.result, 8, 1), alternations: z.int().min(0).max(7),
      failures: z.int().min(0).max(8), known: z.int().min(0).max(8),
    }), 32).optional(),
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
  async collect(o, io) {
    let { journal, before, after, earlier = [] } = o.rehearsalStream ? await readRehearsals(o.rehearsalStream, io) : o;
    let past = earlier.map(compact);
    check(after.at <= io.now);
    if (journal) {
      check(io.history);
      const prior = io.history.previous;
      if (prior) {
        before = checkpoint.parse(prior.value);
        past = before.earlier ?? [];
        check(past.every((r, i) => r.at < (past[i + 1] ?? before).at));
        check(before.workflow === after.workflow && before.at < after.at);
      }
      io.history.save({ ...after, earlier: prior ? [...past, compact(before)].slice(-6) : [] });
      if (!prior) return io.history.bootstrap();
    }
    const reports = [...past, compact(before), compact(after)];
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
      series: [...after.steps].sort(by(r => r.step)).map(r => seriesFor(r, reports)),
      failureEpisodes: after.steps.filter(r => r.result === "fail").sort(by(r => r.step)).map(r => failureEpisode(r, reports)),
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
  )
  .transform(t => ({ state: t.state, at: instant(t.timestamp ?? t.creation_timestamp) }));
const invocation = obj({
  invocation: id, action: id, state: invocationState, createdAt: epoch.nullable(),
  timingStatus: z.enum(["measured", "missing", "conflict"]).optional(),
  queueSeconds: epoch.nullable().optional(), executionSeconds: epoch.nullable().optional(),
});
function invocationTiming(row, openedAt, now) {
  const missing = { queueSeconds: null, executionSeconds: null, timingStatus: "missing" };
  const conflict = { ...missing, timingStatus: "conflict" };
  const terminalStates = ["completed", "aborted", "error"];
  const times = new Map();
  for (const { state, at } of row.timing ?? []) {
    if (times.has(state) || at < BigInt(openedAt) * second || at >= BigInt(now + 1) * second ||
      (terminalStates.includes(state) && row.state !== state)) return conflict;
    times.set(state, at);
  }
  if (times.has("unknown")) return missing;
  const order = ["created", "prepared", "sent", "queued", "running", ...terminalStates];
  let last = -1n;
  for (const state of order) {
    if (!times.has(state)) continue;
    if (times.get(state) < last || (row.state !== "unknown" && order.indexOf(state) > order.indexOf(row.state))) return conflict;
    last = times.get(state);
  }
  if (!terminalStates.includes(row.state) || !["created", "queued", "running", row.state].every(s => times.has(s))) return missing;
  return {
    timingStatus: "measured",
    queueSeconds: Number((times.get("running") - times.get("queued")) / second),
    executionSeconds: Number((times.get(row.state) - times.get("running")) / second),
  };
}
const versionKey = (r) => r.action + "/" + r.version;
const versionWindow = obj({ action: id, version: alias, from: epoch, until: epoch }).refine((w) => w.from < w.until);
const catalogScope = { service: id, coverage };
const actionCatalog = z.union([
  obj({
    ...catalogScope,
    definitions: unique(obj({ action: id, version: alias, invocationIds: ids(25) }), versionKey, 24),
  }).refine((c) => distinct(c.definitions.flatMap((r) => r.invocationIds))),
  obj({
    ...catalogScope,
    versionAtCreation: unique(versionWindow, versionKey, 24, 1),
  }).refine(({ versionAtCreation: windows }) => windows.every((a, i) =>
    windows.slice(i + 1).every((b) => a.action !== b.action || a.until <= b.from || b.until <= a.from))),
]);
// Compare the end of an unsuccessful invocation with the creation of a
// completed one. Sorting by creation alone would mistake overlaps for retries.
function followUp(actions, unbound, invocations) {
  const raw = new Map(invocations.map(r => [r.id, r]));
  function stamp(record, state) {
    const timing = raw.get(record.invocation).timing ?? [];
    if (record.timingStatus === "conflict" || timing.some(t => t.state === "unknown")) return null;
    return timing.find(t => t.state === state)?.at ?? null;
  }
  const results = [];
  for (const [actionIndex, { action, records }] of actions.entries()) {
    for (const [recordIndex, record] of records.entries()) {
      if (!["error", "aborted"].includes(record.state)) continue;
      const ended = stamp(record, record.state);
      const later = [], uncertainOrder = [], verifyVersion = [];
      for (const [i, candidate] of records.entries()) {
        if (candidate.state !== "completed") continue;
        const created = stamp(candidate, "created");
        if (ended === null || created === null || created === ended) uncertainOrder.push(i);
        else if (created > ended) later.push(i);
      }
      for (const [i, candidate] of unbound.entries()) {
        if (candidate.action !== action || candidate.state !== "completed") continue;
        const created = stamp(candidate, "created");
        if (ended === null || created === null || created >= ended) verifyVersion.push(i);
      }
      results.push({ actionIndex, recordIndex, later, uncertainOrder, verifyVersion });
    }
  }
  return results;
}

const invocationIndex = z.int().min(0).max(24);
const automation = {
  name: "pd_incident_action_records",
  kind: "hybrid",
  description:
    "Which service action versions have recorded invocation states for this incident? Checks for a later completion after an error or abort within 25 recent records. Never starts an action.",
  evidenceFields: ["catalog"],
  config: obj({ incident: id, catalog: actionCatalog }),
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
    followUp: list(obj({
      actionIndex: z.int().min(0).max(23), recordIndex: invocationIndex,
      later: list(invocationIndex, 24), uncertainOrder: list(invocationIndex, 24),
      verifyVersion: list(invocationIndex, 24),
    }), 25).optional().describe("Zero-based indexes. For each error or abort, later and uncertainOrder reference completed records of the same action version. verifyVersion references unbound rows. No retry or effect inferred."),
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
        const createdAt = created.length === 1 ? Number(created[0].at / second) : null;
        check(createdAt === null || (createdAt >= incident.openedAt && createdAt <= io.now));
        return { invocation: r.id, action: r.action_id, state: r.state, createdAt, ...invocationTiming(r, incident.openedAt, io.now) };
      })
      .sort((a, b) => (a.createdAt ?? Infinity) - (b.createdAt ?? Infinity) || cmp(a.invocation, b.invocation));
    const otherIncidentCount = invocations.length - current.length;
    const bound = new Set();
    const definitions = o.catalog.definitions ?? o.catalog.versionAtCreation.map(({ action, version, from, until }) => ({
      action, version,
      invocationIds: current.filter((r) => r.action === action && r.createdAt !== null &&
        from <= r.createdAt && r.createdAt < until).map((r) => r.invocation),
    }));
    const actions = [...definitions]
      .sort(by(versionKey))
      .map(({ action, version, invocationIds }) => {
        const records = current.filter((r) => r.action === action && invocationIds.includes(r.invocation));
        for (const r of records) bound.add(r.invocation);
        const uncertain = current.some(
          (r) =>
            r.action === action &&
            !definitions.some((d) => d.action === action && d.invocationIds.includes(r.invocation)),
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
    const unbound = current.filter((r) => !bound.has(r.invocation));
    return {
      ...incident,
      catalogCoverage: o.catalog.coverage,
      atLimit,
      otherIncidentCount,
      actions,
      unbound,
      followUp: followUp(actions, unbound, invocations),
    };
  },
};

const channelKey = (r) => r.commitment + "/" + r.channel;
const commitment = obj({ commitment: alias, channel: alias, due: epoch });
const commitments = unique(commitment, channelKey, 40);
const schedule = z.union([
  obj({ incident: id, commitments }),
  obj({
    offsets: list(obj({
      commitment: alias,
      minutesAfterOpening: z.int().nonnegative(),
      channels: list(alias, 40, 1).refine(distinct),
    }), 40, 1),
  }).refine(({ offsets }) => {
    const keys = offsets.flatMap((r) => r.channels.map((channel) => channelKey({ ...r, channel })));
    return keys.length <= 40 && distinct(keys);
  }),
]);
const deadlineReport = obj({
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
});
function nextDeadline(updates, cutoff, state) {
  const candidates = updates.filter(u => u.due >= cutoff && u.firstPublished === null && u.state === state);
  const due = candidates[0]?.due ?? null;
  const channels = [...new Set(candidates.filter(u => u.due === due).map(u => u.channel))].sort();
  return { due, channels };
}
// Count missed promises once even when several channels breach. For an
// incomplete channel a late receipt caps elapsed delay but cannot prove it.
function commitmentDelays(updates, cutoff) {
  return [...new Set(updates.map(r => r.commitment))].map(commitment => {
    const rows = updates.filter(r => r.commitment === commitment);
    const elapsed = r => Math.max(0, (r.firstPublished ?? cutoff) - r.due);
    const minimumSeconds = Math.max(...rows.map(r => r.state === "unknown" ? 0 : elapsed(r)));
    const maximumSeconds = Math.max(...rows.map(elapsed));
    const overdue = rows.filter(r => r.state === "overdue").map(r => r.channel);
    const verify = rows.filter(r => r.state === "unknown" && elapsed(r) > 0).map(r => r.channel);
    return { commitment, minimumSeconds, maximumSeconds, overdue, verify };
  }).sort((a, b) => b.minimumSeconds - a.minimumSeconds || b.maximumSeconds - a.maximumSeconds || cmp(a.commitment, b.commitment));
}

const communication = {
  name: "pd_incident_update_deadlines",
  kind: "hybrid",
  description:
    "Which scheduled incident updates are overdue by channel, and which are due next? Bounds the worst delay per commitment using channel publication records. Never sends updates.",
  evidenceFields: ["schedule", "publications"],
  config: obj({
    incident: id,
    schedule,
    publications: obj({
      incident: id,
      cutoff: epoch,
      channels: unique(obj({ channel: alias, coverage }), (r) => r.channel, 40),
      records: list(obj({ incident: id, commitment: alias, channel: alias, at: epoch }), 120),
    }),
  }).refine((o) => (o.schedule.offsets || o.incident === o.schedule.incident) && o.incident === o.publications.incident),
  // Legacy fixed reports retain their original nextDue on replay.
  answer: z.union([deadlineReport.extend({
    nextDueChannels: list(alias, 40),
    nextVerificationDue: epoch.nullable(),
    nextVerificationChannels: list(alias, 40),
    commitmentDelays: list(obj({
      commitment: alias, minimumSeconds: epoch, maximumSeconds: epoch,
      overdue: list(alias, 40), verify: list(alias, 40),
    }), 40).optional(),
  }), deadlineReport]),
  async collect(o, io) {
    const incident = await readIncident(o.incident, io);
    const { cutoff, channels, records } = o.publications;
    check(incident.openedAt <= cutoff && cutoff <= io.now);
    const uncovered = new Set();
    let used = 0;
    const planned = o.schedule.commitments ?? commitments.parse(
      o.schedule.offsets.flatMap(({ commitment, minutesAfterOpening, channels }) =>
        channels.map((channel) => ({ commitment, channel, due: incident.openedAt + minutesAfterOpening * 60 }))),
    );
    const updates = [...planned]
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
    const pending = nextDeadline(updates, cutoff, "upcoming");
    const verify = nextDeadline(updates, cutoff, "unknown");
    return {
      ...incident,
      cutoff,
      nextDue: pending.due,
      nextDueChannels: pending.channels,
      nextVerificationDue: verify.due,
      nextVerificationChannels: verify.channels,
      commitmentDelays: commitmentDelays(updates, cutoff),
      uncovered: [...uncovered].sort(),
      unusedRecords: records.length - used,
      updates,
    };
  },
};

const fieldValue = z.union([z.string(), z.boolean(), z.number(), list(z.string(), 100)]).nullable();
// PagerDuty examples put the scalar/list directly in value. The service
// read model also references a one-property object containing that value.
const serviceValue = z.union([fieldValue, obj({ value: fieldValue }).transform(row => row.value)]);
const rule = obj({ rule: alias, class: alias, field: id });
const policy = obj({ version: alias, rules: unique(rule, (r) => r.rule, 12, 1) })
  .refine(({ rules }) => distinct(rules.map((r) => r.class + "/" + r.field)));
const teamIndexes = list(z.int().min(0).max(96), 12);
const cover = obj({
  teamIndexes, requiredInEveryMinimum: teamIndexes,
  unassignedItems: list(z.int().min(0).max(23), 24),
});
// At most twelve services. All backlog items for one service have the
// same team choices, so one bit per service suffices for exact set cover.
function minimumCover(backlog, byTeam, missingOnly) {
  const services = new Map(), unassignedItems = [];
  for (const [i, row] of backlog.entries()) {
    if (missingOnly && row.state !== "missing") continue;
    if (!row.teams?.length) unassignedItems.push(i);
    else if (!services.has(row.service)) services.set(row.service, 1 << services.size);
  }
  const masks = byTeam.map(({ items }) =>
    items.reduce((mask, i) => mask | (services.get(backlog[i].service) ?? 0), 0));
  const memo = new Map([[0, { teamIndexes: [], requiredInEveryMinimum: [] }]]);
  function solve(remaining) {
    if (memo.has(remaining)) return memo.get(remaining);
    // Every solution needs a team covering the first remaining service.
    const first = remaining & -remaining;
    let best;
    for (const [i, mask] of masks.entries()) {
      if (!(mask & first)) continue;
      const rest = solve(remaining & ~mask);
      const teamIndexes = [i, ...rest.teamIndexes];
      const requiredInEveryMinimum = [i, ...rest.requiredInEveryMinimum];
      if (!best || teamIndexes.length < best.teamIndexes.length) best = { teamIndexes, requiredInEveryMinimum };
      else if (teamIndexes.length === best.teamIndexes.length) {
        best.requiredInEveryMinimum = best.requiredInEveryMinimum.filter(j => requiredInEveryMinimum.includes(j));
      }
    }
    memo.set(remaining, best);
    return best;
  }
  return { ...solve((1 << services.size) - 1), unassignedItems };
}

const required = {
  name: "pd_team_field_backlog",
  kind: "hybrid",
  description:
    "Which required custom fields need attention per team under the selected service classes and rule version? Finds the fewest listed teams covering missing fields and unknowns. Presence only.",
  evidenceFields: ["policy", "services"],
  config: z.union([
    obj({
      services: unique(obj({ service: id, class: alias }), (r) => r.service, 12, 1),
      policy,
    }).refine((o) => o.services.reduce((n, s) => n + o.policy.rules.filter((r) => r.class === s.class).length, 0) <= 24),
    obj({
      services: ids(12, 1),
      classField: id,
      classes: unique(obj({ value: alias, class: alias }), (r) => r.value, 32, 1),
      policy,
    }),
  ]),
  answer: obj({
    version: alias,
    classificationCoverage: coverage.optional(),
    needsClassification: list(obj({ service: id, teams: ids(8).nullable() }), 12).optional(),
    notApplicable: ids(12),
    presentCount: z.int().nonnegative(),
    backlog: list(rule.extend({ service: id, teams: ids(8).nullable(), state: z.enum(["missing", "unknown"]) }), 24),
    byTeam: list(obj({ team: id.nullable(), items: list(z.int().nonnegative(), 24) }), 97),
    reviewCover: obj({ missing: cover, includingUnknown: cover }).optional()
      .describe("Minimum team sets by zero-based byTeam index. Unassigned items index backlog. Unclassified services excluded."),
  }),
  async collect(o, io) {
    const needsClassification = [], backlog = [],
      notApplicable = [],
      groups = new Map();
    let presentCount = 0, applicable = 0;
    const selected = o.classField ? o.services.map((service) => ({ service })) : [...o.services];
    for (const row of selected.sort(by((r) => r.service))) {
      const { service } = row;
      if (!o.classField && !o.policy.rules.some((r) => r.class === row.class)) {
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
          custom_fields: unique(z.object({
            id, type: z.literal("field_value").optional(), value: serviceValue.optional(),
          }), (r) => r.id, 256),
        })
        .parse((await io.get(path + "/custom_fields/values")).body);
      if (o.classField) {
        const label = custom_fields.find((f) => f.id === o.classField)?.value;
        row.class = o.classes.find((r) => r.value === label)?.class;
        if (row.class === undefined) {
          needsClassification.push({ service, teams });
          continue;
        }
      }
      const rules = o.policy.rules.filter((r) => r.class === row.class).sort(by((r) => r.rule));
      if (!rules.length) notApplicable.push(service);
      applicable += rules.length;
      check(applicable <= 24);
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
    const classificationCoverage = needsClassification.length ? "partial" : "complete";
    const reviewCover = {
      missing: minimumCover(backlog, byTeam, true),
      includingUnknown: minimumCover(backlog, byTeam, false),
    };
    const report = { version: o.policy.version, classificationCoverage, needsClassification, notApplicable, presentCount, backlog, byTeam };
    const enriched = { ...report, reviewCover };
    return Buffer.byteLength(JSON.stringify(enriched)) <= 19700 ? enriched : report;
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
