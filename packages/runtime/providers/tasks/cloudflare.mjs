import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { CollectionFailure } from "../transport.mjs";

const obj = z.strictObject;
const list = (item, max = 48) => z.array(item).max(max);
const alias = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,23}$/);
const tag = z.string().regex(/^[a-f0-9]{32}$/);
const uuid = z.string().regex(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
const time = z.int().min(0).max(4102444799);
const count = z.int().min(0).max(1e12);
const bool = z.boolean();
const period = obj({ start: time, end: time });
const complete = { complete: bool };
const account = { account: alias };
const rows = (schema, max) => obj({ ...complete, rows: list(schema, max) });
const union = (a, b) => [...new Set([...a, ...b])].sort();
const sameId = row => row.id;
function check(ok) {
  if (!ok) throw Error("Invalid Cloudflare records");
}
function index(items, key = sameId) {
  const result = new Map(items.map(row => [key(row), row]));
  check(result.size === items.length);
  return result;
}
function dated({ start, end }, now) {
  check(start < end && end <= now);
}
function scoped(o, ...sources) {
  for (const s of sources) check(o.account === s.account);
}
const local = (name, description, config, answer, evidenceFields, collect, historyKey) =>
  ({ kind: "local", name, description, config: config instanceof z.ZodObject ? config : obj(config),
    answer: obj(answer), evidenceFields, collect, historyKey });

const checkpoint = z.literal("checkpoint");
function prior(io, schema) {
  check(io.history);
  const row = io.history.previous;
  if (!row) return null;
  check(row.at < io.now);
  return schema.parse(row.value);
}
// Only an authoritative full export can replace an accumulated partial ledger.
function accumulate(batch, schema, io) {
  const previous = prior(io, schema);
  const records = index(batch.rows);
  if (previous && !batch.complete) {
    check(batch.account === previous.account);
    const retained = index(previous.rows);
    for (const [id, row] of records) {
      check(!retained.has(id) || isDeepStrictEqual(retained.get(id), row));
      retained.set(id, row);
    }
    return schema.parse({ ...batch, rows: [...retained.values()] });
  }
  return batch;
}

// Existing notices only. Prefix tokens are opaque aliases in a dated service inventory.
const notice = obj({ id: alias, prefix: alias, at: time.nullable(), endAt: time.optional() });
const noticeBatch = rows(notice);
const bgp = local("cf_service_notice_timeline",
  "Which recorded routing notices coincide with the service interruption under the dated inventory?",
  { ...account, service: alias, window: period,
    inventory: obj({ ...account, service: alias, ...complete,
      assignments: list(obj({ prefix: alias, active: period })) }),
    notices: noticeBatch, rememberNotices: z.literal(true).optional() },
  { service: alias, window: period, inventoryComplete: bool, noticesComplete: bool,
    timeline: list(notice.extend({ overlapSeconds: time.optional(), classification: z.enum(["coincides", "outside_window", "not_assigned",
      "time_unknown", "assignment_unknown"]) })) },
  ["inventory", "notices"], async (o, io) => {
    const { service, window, inventory } = o;
    const { now } = io;
    const notices = o.rememberNotices ? accumulate(o.notices, noticeBatch, io) : o.notices;
    scoped(o, inventory);
    dated(window, now);
    check(inventory.service === service);
    for (const { active } of inventory.assignments) check(active.start < active.end);
    index(notices.rows);
    const timeline = notices.rows.map(n => {
      const t = n.at;
      check(t === null || t <= now);
      if (n.endAt !== undefined) {
        check(t !== null && t < n.endAt && n.endAt <= now);
        const start = Math.max(window.start, t), end = Math.min(window.end, n.endAt);
        const assignments = inventory.assignments.filter(a => a.prefix === n.prefix).map(a => a.active);
        // Assignments can extend past collection time. Clip and union before counting.
        const overlapSeconds = seconds(merge(assignments, { start, end }, Infinity));
        return { ...n, overlapSeconds, classification: start >= end ? "outside_window" :
          overlapSeconds ? "coincides" : inventory.complete ? "not_assigned" : "assignment_unknown" };
      }
      const assigned = inventory.assignments.some(a => a.prefix === n.prefix && a.active.start <= t && t < a.active.end);
      return { ...n, classification: t === null ? "time_unknown" :
        t < window.start || t >= window.end ? "outside_window" : assigned ? "coincides" :
          inventory.complete ? "not_assigned" : "assignment_unknown" };
    }).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
    if (o.rememberNotices) io.history.save(notices);
    return { service, window, inventoryComplete: inventory.complete, noticesComplete: notices.complete, timeline };
  }, o => o.rememberNotices ? { account: o.account, service: o.service, window: o.window } : null);

const ref = obj({ type: z.enum(["domain", "address"]), value: alias });
const key = r => r.type + "/" + r.value;
const indicator = ref.extend({ id: alias, dataset: alias, event: alias });
const caseIdentity = { id: alias, state: z.enum(["open", "resolved"]).nullable() };
const issue = obj({ ...caseIdentity, references: list(ref, 12) });
const cases = rows(issue, 24).extend(account);
const flatCases = obj({ ...account, ...complete, links: list(ref.extend(caseIdentity), 288) });
function groupCases(source) {
  if (!source.links) return source;
  const grouped = new Map();
  for (const { id, state, type, value } of source.links) {
    const row = grouped.get(id) ?? { id, state, references: [] };
    check(row.state === state);
    row.references.push({ type, value });
    grouped.set(id, row);
  }
  return cases.parse({ account: source.account, complete: source.complete, rows: [...grouped.values()] });
}
const linked = obj({ issue: alias, indicators: list(alias, 24) });
const campaign = local("cf_campaign_issue_queue",
  "Which account issues explicitly cite indicators from this dataset and event, by recorded issue state?",
  { ...account, dataset: alias, event: alias, indicators: rows(indicator, 24),
    issues: z.union([cases, flatCases]) },
  { dataset: alias, event: alias, issuesComplete: bool, indicatorsComplete: bool, open: list(linked),
    resolved: list(linked), unknown: list(linked), noObservedIssue: list(alias),
    followUp: list(obj({ indicator: alias, status: z.enum(["open", "resolved_only", "no_issue", "uncertain"]) }), 24),
    withoutOpenIssue: list(alias, 24) },
  ["indicators", "issues"], async o => {
    const { dataset, event, indicators } = o;
    const issues = groupCases(o.issues);
    scoped(o, issues);
    const selected = indicators.rows.filter(i => i.dataset === dataset && i.event === event);
    const unmatched = new Set(index(selected).keys());
    index(issues.rows);
    const buckets = { open: [], resolved: [], unknown: [] };
    for (const row of issues.rows) {
      const keys = new Set(row.references.map(key));
      const ids = selected.filter(i => keys.has(key(i))).map(sameId);
      if (ids.length) buckets[row.state ?? "unknown"].push({ issue: row.id, indicators: ids });
      for (const id of ids) unmatched.delete(id);
    }
    const followUp = selected.map(({ id }) => {
      const linked = row => row.indicators.includes(id);
      return { indicator: id, status: buckets.open.some(linked) ? "open" :
        !issues.complete || buckets.unknown.some(linked) ? "uncertain" :
          unmatched.has(id) ? "no_issue" : "resolved_only" };
    });
    const withoutOpenIssue = followUp.filter(r => ["resolved_only", "no_issue"].includes(r.status)).map(r => r.indicator);
    return { dataset, event, followUp, withoutOpenIssue, issuesComplete: issues.complete, indicatorsComplete: indicators.complete,
      ...buckets, noObservedIssue: [...unmatched] };
  });

const endpoint = z.ipv4().nullable();
const capture = obj({ accountId: tag, at: time, routes: rows(obj({ id: tag, nextHop: endpoint }), 16),
  tunnels: rows(obj({ id: tag, cloudflare: endpoint, customer: endpoint }), 16) });
const match = obj({ state: z.enum(["absent", "unresolved", "lost", "unique", "ambiguous"]),
  candidates: list(obj({ tunnel: alias, side: z.enum(["cloudflare", "customer"]) }), 32), exhaustive: bool });
function resolve(row, snapshot) {
  const candidates = [];
  if (!row) return { state: snapshot.routes.complete ? "absent" : "unresolved",
    candidates, exhaustive: snapshot.routes.complete };
  let exhaustive = snapshot.tunnels.complete && row.nextHop !== null;
  for (const t of snapshot.tunnels.rows) {
    for (const side of ["cloudflare", "customer"]) {
      if (t[side] === null) exhaustive = false;
      else if (t[side] === row.nextHop) candidates.push({ tunnel: token(t.id), side });
    }
  }
  const state = candidates.length > 1 ? "ambiguous" : !exhaustive ? "unresolved" :
    candidates.length === 1 ? "unique" : "lost";
  return { state, candidates, exhaustive };
}
// Compare exact (tunnel, side) sets, independent of inventory order. Cross the
// captures to distinguish a changed route from changed inventory at a fixed hop.
function reconcileRoute(oldRoute, newRoute, before, after, x, y) {
  if (!oldRoute || !newRoute) return null;
  const nextHopChanged = oldRoute.nextHop === null || newRoute.nextHop === null ? null :
    oldRoute.nextHop !== newRoute.nextHop;
  const same = (a, b) => a.exhaustive && b.exhaustive
    ? a.candidates.length === b.candidates.length && a.candidates.every(c =>
      b.candidates.some(d => d.tunnel === c.tunnel && d.side === c.side))
    : null;
  const sameCandidates = same(x, y);
  const routeAlone = same(resolve(newRoute, before), y);
  const inventoryAlone = same(resolve(oldRoute, after), y);
  const reproducesChange = sameCandidates === null ? "pending" : sameCandidates ? "no_change" :
    routeAlone === null || inventoryAlone === null ? "pending" :
    routeAlone && inventoryAlone ? "either" : routeAlone ? "route_only" :
      inventoryAlone ? "inventory_only" : "both_required";
  return { nextHopChanged, reproducesChange };
}
const routes = {
  kind: "hybrid", name: "cf_route_reference_changes", description:
  "Did changing the route or the tunnel inventory alone reproduce the changed reference set? Traffic is unobserved.",
  config: obj({ accountId: tag, before: z.union([capture, checkpoint]) }),
  kinds: ["hybrid", "direct"],
  kindFor: o => o.before === "checkpoint" ? "direct" : "hybrid",
  historyKey: o => o.before === "checkpoint" ? { accountId: o.accountId } : null,
  answer: obj({ before: time, after: time, routesComplete: bool, tunnelsComplete: bool,
    routes: list(obj({ route: alias, before: match, after: match,
      reconciliation: obj({ nextHopChanged: bool.nullable(), reproducesChange: z.enum(["no_change", "pending",
        "route_only", "inventory_only", "either", "both_required"]) }).nullable().optional(),
      change: z.enum(["new_ambiguity", "lost",
      "switched", "unchanged", "pending", "route_removed", "route_added", "previously_unresolved",
      "ambiguity_resolved", "ambiguity_persistent", "reference_recovered"]) })) }),
  evidenceFields: ["before"],
  async collect({ accountId, before: source }, io) {
    const rolling = source === "checkpoint";
    const before = rolling ? prior(io, capture) : source;
    if (before) {
      check(before.accountId === accountId && before.at < io.now);
      if (rolling) check(before.at === io.history.previous.at);
      index(before.tunnels.rows);
    }
    const a = before && index(before.routes.rows);
    const base = "/client/v4/accounts/" + accountId + "/magic/";
    const current = async resource => z.array(z.object({ id: tag }).passthrough()).max(16)
      .parse((await detail(io, base + resource))[resource]);
    const routesNow = (await current("routes")).map(r => ({ id: r.id, nextHop: r.nexthop }));
    const gre = (await current("gre_tunnels")).map(t => ({
      id: t.id, cloudflare: t.cloudflare_gre_endpoint, customer: t.customer_gre_endpoint ?? null }));
    const ipsec = (await current("ipsec_tunnels")).map(t => ({
      id: t.id, cloudflare: t.cloudflare_endpoint, customer: t.customer_endpoint ?? null }));
    const after = capture.parse({ accountId, at: io.now, routes: { complete: true, rows: routesNow },
      tunnels: { complete: true, rows: [...gre, ...ipsec] } });
    index(after.tunnels.rows);
    const b = index(after.routes.rows);
    if (rolling) io.history.save(after);
    if (!before) return io.history.bootstrap();
    const routes = union(a.keys(), b.keys()).map(route => {
      const x = resolve(a.get(route), before), y = resolve(b.get(route), after);
      const change = x.state === "unresolved" || y.state === "unresolved" ? "pending" :
        x.state === "absent" ? "route_added" : y.state === "absent" ? "route_removed" :
        x.state === "ambiguous" && y.state === "ambiguous" ? "ambiguity_persistent" :
        x.state === "ambiguous" && y.state === "unique" ? "ambiguity_resolved" :
        x.state === "lost" && y.state === "unique" ? "reference_recovered" :
        x.state !== "unique" ? "previously_unresolved" :
        y.state === "ambiguous" ? "new_ambiguity" : y.state === "lost" ? "lost" :
        x.candidates[0].side === y.candidates[0].side && x.candidates[0].tunnel === y.candidates[0].tunnel ?
          "unchanged" : "switched";
      return { route: token(route), before: x, after: y, change,
        reconciliation: reconcileRoute(a.get(route), b.get(route), before, after, x, y) };
    });
    return { before: before.at, after: after.at, routes, routesComplete: before.routes.complete && after.routes.complete,
      tunnelsComplete: before.tunnels.complete && after.tunnels.complete };
  },
};

function merge(intervals, window, now) {
  const result = [];
  for (const row of [...intervals].sort((x, y) => x.start - y.start)) {
    dated(row, now);
    const start = Math.max(window.start, row.start), end = Math.min(window.end, row.end);
    if (start >= end) continue;
    const last = result.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else result.push({ start, end });
  }
  return result;
}
const seconds = spans => spans.reduce((total, r) => total + r.end - r.start, 0);
const intervals = obj({ monitor: alias, coverage: list(period, 64),
  interruptions: list(period, 64), interruptionsComplete: bool });
const buckets = obj({ monitor: alias, interruptionsComplete: bool,
  buckets: list(obj({ at: time, seconds: count.positive(), state: z.enum(["up", "down", "unknown"]) }), 64) });
function unpackBuckets(source, now) {
  if (!source.buckets) return source;
  const coverage = [], interruptions = [];
  let end = 0;
  for (const row of [...source.buckets].sort((a, b) => a.at - b.at)) {
    check(row.at >= end);
    end = row.at + row.seconds;
    check(end <= now);
    const span = { start: row.at, end };
    if (row.state !== "unknown") coverage.push(span);
    if (row.state === "down") interruptions.push(span);
  }
  return intervals.parse({ monitor: source.monitor, interruptionsComplete: source.interruptionsComplete,
    coverage, interruptions });
}
const monitor = local("cf_observed_interruption_time",
  "How much monitor coverage was interrupted without counting overlaps, and when are the gaps?",
  { monitor: alias, window: z.union([period, obj({ lastSeconds: time.positive() })]),
    observations: z.union([intervals, buckets]) },
  { monitor: alias, window: period, gaps: list(period, 65), observedInterruptions: list(period, 128),
    coveredMinutes: z.number(), interruptedMinutes: z.number(), outsideCoverageMinutes: z.number(),
    windowBounds: obj({ minMinutes: z.number(), maxMinutes: z.number(), minPercent: z.number(), maxPercent: z.number() }),
    percentOfCoverage: z.number().nullable(), interruptionsComplete: bool },
  ["observations"], async ({ monitor, window: selected, observations }, { now }) => {
    const window = selected.lastSeconds ? period.parse({ start: now - selected.lastSeconds, end: now }) : selected;
    const obs = unpackBuckets(observations, now);
    dated(window, now);
    check(monitor === obs.monitor);
    const coverage = merge(obs.coverage, window, now), outages = merge(obs.interruptions, window, now);
    const gaps = [], observedInterruptions = [];
    let cursor = window.start;
    for (const span of coverage) {
      if (cursor < span.start) gaps.push({ start: cursor, end: span.start });
      cursor = span.end;
      observedInterruptions.push(...merge(outages, span, now));
    }
    if (cursor < window.end) gaps.push({ start: cursor, end: window.end });
    const covered = seconds(coverage), interrupted = seconds(observedInterruptions);
    const duration = window.end - window.start;
    const maximum = obs.interruptionsComplete ? interrupted + duration - covered : duration;
    return { monitor, window, gaps, observedInterruptions,
      windowBounds: { minMinutes: interrupted / 60, maxMinutes: maximum / 60,
        minPercent: 100 * interrupted / duration, maxPercent: 100 * maximum / duration },
      coveredMinutes: covered / 60,
      interruptedMinutes: interrupted / 60, outsideCoverageMinutes: (seconds(outages) - interrupted) / 60,
      percentOfCoverage: covered ? interrupted * 100 / covered : null, interruptionsComplete: obs.interruptionsComplete };
  });

const ledger = obj({ queue: alias, window: period, opening: count.nullable(), arrivals: count.nullable(),
  completions: count.nullable(), discarded: count.nullable(), closing: count.nullable() });
const counters = obj({ queue: alias, epoch: alias, at: time, balance: count.nullable(),
  arrivals: count.nullable(), completions: count.nullable(), discarded: count.nullable() });
function queueLedger(o, io) {
  const current = o.ledger;
  check(current.queue === o.queue && current.at <= io.now && current.at >= o.window.seconds);
  const previous = prior(io, counters);
  if (!previous) {
    io.history.save(current);
    return io.history.bootstrap();
  }
  check(previous.queue === current.queue && previous.epoch === current.epoch &&
    previous.at <= io.history.previous.at && current.at - previous.at === o.window.seconds);
  const delta = key => current[key] === null || previous[key] === null ? null : current[key] - previous[key];
  const result = ledger.parse({ queue: o.queue, window: { start: previous.at, end: current.at },
    opening: previous.balance, closing: current.balance, arrivals: delta("arrivals"),
    completions: delta("completions"), discarded: delta("discarded") });
  io.history.save(current);
  return result;
}
const throughput = local("cf_queue_balance",
  "Did work accumulate, get discarded or fall short of target? Joint signals require reconciled queue totals.",
  obj({ queue: alias, window: z.union([period, obj({ seconds: time.positive() })]),
    target: count.positive(), ledger: z.union([ledger, counters]) })
    .refine(o => ("seconds" in o.window) === ("epoch" in o.ledger)),
  { ledger, target: count, shortfall: count.nullable(), growth: z.int().nullable(), residual: z.int().nullable(),
    signals: obj({ growth: count, discarded: count, shortfall: count }).nullable(),
    assessment: z.enum(["unknown", "inconsistent", "accumulation", "discards", "low_demand", "target_met", "backlog"]) },
  ["ledger"], async (o, io) => {
    const { queue, target } = o;
    const ledger = o.window.seconds ? queueLedger(o, io) : o.ledger;
    const window = o.window.seconds ? ledger.window : o.window;
    dated(window, io.now);
    check(queue === ledger.queue && window.start === ledger.window.start && window.end === ledger.window.end);
    const { opening, arrivals, completions, discarded, closing } = ledger;
    const shortfall = completions === null ? null : Math.max(0, target - completions);
    const growth = opening === null || closing === null ? null : closing - opening;
    const residual = [growth, arrivals, completions, discarded].includes(null) ? null :
      growth - arrivals + completions + discarded;
    const assessment = residual === null ? "unknown" : residual !== 0 ? "inconsistent" :
      growth > 0 ? "accumulation" : discarded > 0 ? "discards" :
      shortfall === 0 ? "target_met" : closing === 0 ? "low_demand" : "backlog";
    const signals = residual === 0 ? { growth: Math.max(0, growth), discarded, shortfall } : null;
    return { ledger, target, shortfall, growth, residual, assessment, signals };
  }, o => o.window.seconds ? { queue: o.queue, epoch: o.ledger.epoch, seconds: o.window.seconds } : null);

const verdict = z.enum(["malicious", "clean", "inconclusive"]);
const finding = obj({ id: alias, address: alias });
const review = finding.extend({ at: time, verdict });
const reviewBatch = rows(review, 96).extend(account);
const messages = local("cf_message_review_queue",
  "Which message references lack a recent conclusive assessment in the authorized review history?",
  { ...account, message: alias, ttlSeconds: count.positive(),
    findings: rows(finding).extend({ ...account, message: alias }), history: reviewBatch,
    rememberReviews: z.literal(true).optional() },
  { message: alias, asOf: time, ttlSeconds: count, findingsComplete: bool, historyComplete: bool,
    pending: count, references: list(obj({ address: alias, findings: list(alias), latest: list(alias, 96),
      ageSeconds: count.nullable(), verdict: verdict.nullable(),
      status: z.enum(["expired", "conflict", "inconclusive", "missing", "current", "partial_history"]) })) },
  ["findings", "history"], async (o, io) => {
    const { findings, message, ttlSeconds } = o;
    const { now } = io;
    const history = o.rememberReviews ? accumulate(o.history, reviewBatch, io) : o.history;
    scoped(o, findings, history);
    check(findings.message === message);
    index(findings.rows);
    index(history.rows);
    for (const row of history.rows) check(row.at <= now);
    const references = [...new Set(findings.rows.map(r => r.address))].map(address => {
      const reviews = history.rows.filter(r => r.address === address);
      const at = Math.max(...reviews.map(r => r.at));
      const recent = reviews.filter(r => r.at === at);
      const verdict = !recent.length ? null : recent.every(r => r.verdict === recent[0].verdict) ?
        recent[0].verdict : "inconclusive";
      const conflict = recent.some(r => r.verdict === "clean") && recent.some(r => r.verdict === "malicious");
      const ageSeconds = recent.length ? now - at : null;
      return { address, findings: findings.rows.filter(r => r.address === address).map(sameId),
        latest: recent.map(sameId), ageSeconds, verdict, status: !recent.length ? "missing" :
          ageSeconds >= ttlSeconds ? "expired" : conflict ? "conflict" : verdict === "inconclusive" ? "inconclusive" :
            history.complete ? "current" : "partial_history" };
    });
    if (o.rememberReviews) io.history.save(history);
    return { message, asOf: now, ttlSeconds, findingsComplete: findings.complete, historyComplete: history.complete,
      pending: references.filter(r => r.status !== "current").length, references };
  }, o => o.rememberReviews ? { account: o.account, message: o.message } : null);

const mode = z.enum(["on", "off", "default_off"]).nullable();
const groups = rows(obj({ package: alias, group: alias, mode })).extend({ zone: alias, at: time });
const packages = local("cf_package_mode_changes",
  "Which legacy WAF groups changed mode in the same zone and package between authorized captures?",
  obj({ zone: alias, package: alias, approved: z.union([groups, obj({ reuseAt: time })]), current: groups,
    rememberApproval: z.literal(true).optional() }).refine(o => o.approved.reuseAt === undefined || o.rememberApproval),
  { zone: alias, package: alias, approvedAt: time, currentAt: time, approvedComplete: bool, currentComplete: bool,
    groups: list(obj({ group: alias, approved: mode, current: mode,
      status: z.enum(["changed", "unchanged", "approved_only", "current_only", "pending_approved", "pending_current", "pending"]) }), 96) },
  ["approved", "current"], async (o, io) => {
    const { zone, current } = o;
    const stored = o.rememberApproval ? prior(io, groups) : null;
    const approved = o.approved.reuseAt === undefined ? o.approved : stored;
    check(approved && (o.approved.reuseAt === undefined || approved.at === o.approved.reuseAt));
    if (stored) check(isDeepStrictEqual(approved, stored));
    dated({ start: approved.at, end: current.at }, io.now);
    function select(s) {
      check(s.zone === zone);
      return index(s.rows.filter(r => r.package === o.package), r => r.group);
    }
    const a = select(approved), b = select(current);
    if (o.rememberApproval && !stored) io.history.save(approved);
    return { zone, package: o.package, approvedAt: approved.at, currentAt: current.at,
      approvedComplete: approved.complete, currentComplete: current.complete,
      groups: union(a.keys(), b.keys()).map(group => {
        const x = a.get(group), y = b.get(group);
        return { group, approved: x?.mode ?? null, current: y?.mode ?? null,
          status: !x ? (approved.complete ? "current_only" : "pending_approved") :
            !y ? (current.complete ? "approved_only" : "pending_current") : x.mode === null || y.mode === null ?
            "pending" : x.mode === y.mode ? "unchanged" : "changed" };
      }) };
  }, o => o.rememberApproval ? { zone: o.zone, package: o.package, at: o.approved.reuseAt ?? o.approved.at } : null);

const statistics = obj({ series: alias, category: alias, window: period, percent: z.number().min(0).max(100),
  rounding: obj({ decimals: z.int().min(0).max(9), rule: z.enum(["half_up", "half_even", "truncate"]) }).optional(),
  counts: obj({ category: count, total: count }).optional() });
const measured = z.union([statistics, statistics.omit({ counts: true }).extend({
  partition: obj({ complete: z.literal(true), disjoint: z.literal(true),
    rows: list(obj({ category: alias, count })) }) })]);
function totals(record) {
  if (!record.partition) return record;
  const { partition, ...values } = record;
  const selected = index(partition.rows, r => r.category).get(record.category);
  check(selected);
  return statistics.parse({ ...values, counts: { category: selected.count,
    total: partition.rows.reduce((sum, row) => sum + row.count, 0) } });
}
const consistency = z.enum(["unavailable", "consistent", "inconsistent"]);
function compareShare(s) {
  if (!s.counts) return "unavailable";
  const { category, total } = s.counts;
  if (total === 0 || category > total) return "inconsistent";
  if (!s.rounding) return Math.abs(100 * category / total - s.percent) <= 0.000000500001 ?
    "consistent" : "inconsistent";
  // Do the tie test on the exact ratio, even when the scaled numerator exceeds 2^53.
  const { decimals, rule } = s.rounding;
  const scale = 10 ** decimals;
  const numerator = 100n * BigInt(category) * BigInt(scale), denominator = BigInt(total);
  const whole = numerator / denominator, twiceRemainder = 2n * (numerator % denominator);
  const up = rule !== "truncate" && (twiceRemainder > denominator ||
    (twiceRemainder === denominator && (rule === "half_up" || whole % 2n === 1n)));
  return Number(whole + BigInt(up)) / scale === s.percent ? "consistent" : "inconsistent";
}
const radar = local("cf_category_share_and_volume",
  "Did category volume increase along with its reported share for comparable periods of the same series?",
  { series: alias, category: alias, previous: z.union([measured, checkpoint]), current: measured },
  { previous: statistics, current: statistics, previousCounts: consistency, currentCounts: consistency,
    changePoints: z.number(), changeOccurrences: z.int().nullable() },
  ["previous", "current"], async ({ series, category, previous: source, current: reading }, io) => {
    const rolling = source === "checkpoint";
    const previous = rolling ? prior(io, statistics) : totals(source);
    const current = totals(reading);
    for (const s of previous ? [previous, current] : [current]) {
      dated(s.window, io.now);
      check(series === s.series && category === s.category);
    }
    if (!previous) {
      io.history.save(current);
      return io.history.bootstrap();
    }
    check(previous.window.end <= current.window.start &&
      previous.window.end - previous.window.start === current.window.end - current.window.start);
    if (rolling) {
      check(previous.window.end <= io.history.previous.at);
      io.history.save(current);
    }
    const previousCounts = compareShare(previous), currentCounts = compareShare(current);
    return { previous, current, previousCounts, currentCounts,
      changePoints: Number((current.percent - previous.percent).toFixed(12)),
      changeOccurrences: previousCounts === "consistent" && currentCounts === "consistent" ?
        current.counts.category - previous.counts.category : null };
  }, o => o.previous === "checkpoint" ? { series: o.series, category: o.category,
    seconds: o.current.window.end - o.current.window.start } : null);

// Project provider identifiers into reproducible lookup tokens. Discard all upstream free text.
function token(id) {
  return "r" + createHash("sha256").update(id).digest("hex").slice(0, 20);
}
async function read(io, path, query = {}) {
  const { body } = await io.get(path, query);
  check(body?.success === true && Array.isArray(body.errors) && body.errors.length === 0 && body.result != null);
  return body;
}
async function detail(io, path) {
  const { result, result_info } = await read(io, path);
  check(result_info === undefined && typeof result === "object" && !Array.isArray(result));
  return result;
}
const maxPages = 8, pageSize = 50;
const inventoryLimit = maxPages * pageSize;
async function inventory(io, path, schema) {
  const result = [];
  let total;
  for (let page = 1; page <= maxPages; page++) {
    const { result: rows, result_info: info } = await read(io, path, { page: String(page), per_page: String(pageSize) });
    check(info?.page === page && Array.isArray(rows) && info.count === rows.length &&
      Number.isSafeInteger(info.total_count) && info.total_count >= 0 && !info.cursor &&
      Number.isSafeInteger(info.per_page) && info.per_page > 0 && info.per_page <= pageSize);
    total ??= info.total_count;
    check(total === info.total_count && result.length === (page - 1) * info.per_page &&
      rows.length === Math.min(total - result.length, info.per_page) &&
      (info.total_pages === undefined || info.total_pages === Math.ceil(total / info.per_page) ||
        (total === 0 && info.total_pages === 1)));
    result.push(...rows.map(r => schema.parse(r)));
    if (result.length === total) return index(result);
  }
  throw new CollectionFailure("read_limit");
}

const identity = {
  name: "cf_missing_identity_references", kind: "direct", reportSizeFailure: true,
  description: "How many application lists gain or lose their last registered match if the selected provider registration changes? Authentication unknown.",
  config: obj({ accountId: tag, providerId: uuid }),
  answer: obj({ provider: alias, present: bool, applicationCount: count.max(inventoryLimit), referencedBy: list(alias, inventoryLimit),
    onlyReferenceMissing: list(alias, inventoryLimit), referencesUnavailable: list(alias, inventoryLimit),
    noListedProviderPresent: list(alias, inventoryLimit),
    registeredAlternatives: list(obj({ application: alias, provider: alias, count: count.positive() }), inventoryLimit),
    registrationImpact: obj({
      direction: z.enum(["gain_first_match", "lose_last_match"]),
      minimumApps: count.max(inventoryLimit), maximumApps: count.max(inventoryLimit),
      soleListed: count.max(inventoryLimit), otherListedButAbsent: count.max(inventoryLimit),
    }).optional(),
    authentication: z.literal("unknown") }),
  async collect({ accountId, providerId }, io) {
    const path = "/client/v4/accounts/" + accountId + "/access/";
    const providers = await inventory(io, path + "identity_providers", z.object({ id: uuid }));
    const apps = await inventory(io, path + "apps", z.object({ id: uuid, allowed_idps: list(uuid, 100).optional() }));
    const present = providers.has(providerId), referencedBy = [], onlyReferenceMissing = [], referencesUnavailable = [];
    const noListedProviderPresent = [], registeredAlternatives = [];
    let soleListed = 0, otherListedButAbsent = 0;
    for (const { id, allowed_idps } of apps.values()) {
      if (allowed_idps === undefined) referencesUnavailable.push(token(id));
      else if (allowed_idps.includes(providerId)) {
        const application = token(id);
        referencedBy.push(application);
        const listed = new Set(allowed_idps);
        const matches = [...listed].filter(candidate => candidate !== providerId && providers.has(candidate)).sort();
        if (!matches.length) {
          if (listed.size === 1) soleListed++;
          else otherListedButAbsent++;
        }
        if (present) continue;
        if (listed.size === 1) onlyReferenceMissing.push(application);
        if (!matches.length) noListedProviderPresent.push(application);
        else registeredAlternatives.push({ application, provider: token(matches[0]), count: matches.length });
      }
    }
    const minimumApps = soleListed + otherListedButAbsent;
    const registrationImpact = { direction: present ? "lose_last_match" : "gain_first_match",
      minimumApps, maximumApps: minimumApps + referencesUnavailable.length, soleListed, otherListedButAbsent };
    return { provider: token(providerId), present, applicationCount: apps.size, referencedBy, registrationImpact,
      onlyReferenceMissing, referencesUnavailable, noListedProviderPresent, registeredAlternatives, authentication: "unknown" };
  },
};

const requirement = z.enum(["met", "deviation", "pending"]);
const dlp = {
  name: "cf_profile_requirement_review", kind: "hybrid",
  description: "Which approved enabled-entry, validation and rule-reference requirements lack evidence? Configuration only.",
  config: obj({ accountId: tag, profileId: uuid, version: alias,
    referenceMaxAgeSeconds: time.positive().optional(),
    approved: obj({ accountId: tag, profileId: uuid, version: alias,
      entries: list(obj({ id: uuid, requireValidation: bool }), 24), rules: list(uuid, 24) }),
    references: rows(z.union([obj({ id: uuid, referencesProfile: bool.nullable() }),
      obj({ id: uuid, profileIds: list(uuid, 64).nullable() })]), 64)
      .extend({ accountId: tag, profileId: uuid, at: time }) }),
  evidenceFields: ["approved", "references"],
  answer: obj({ version: alias, profile: alias, referenceTime: time, referencesComplete: bool,
    referenceMaxAgeSeconds: time.positive(), referenceAgeSeconds: time, referencesExpired: bool,
    entries: list(obj({ entry: alias, enabled: bool.nullable(), validationRequired: bool,
      luhnReported: bool.nullable(), status: requirement })), rules: list(obj({ rule: alias, status: requirement })) }),
  async collect({ accountId, profileId, version, approved, references, referenceMaxAgeSeconds = 3600 }, io) {
    for (const s of [approved, references]) check(s.accountId === accountId && s.profileId === profileId);
    check(approved.version === version && approved.entries.length + approved.rules.length > 0 && references.at <= io.now);
    index(approved.entries);
    index(approved.rules, id => id);
    const rules = index(references.rows);
    const referenceAgeSeconds = io.now - references.at;
    const referencesExpired = referenceAgeSeconds >= referenceMaxAgeSeconds;
    const profile = await detail(io, "/client/v4/accounts/" + accountId + "/dlp/profiles/" + profileId);
    check(profile.id === profileId);
    const actual = index(list(z.object({ id: uuid, enabled: bool.optional(), profile_id: uuid.nullish(),
      pattern: z.object({ validation: z.string().nullish() }).optional() }), 256).parse(profile.entries));
    for (const row of actual.values()) check(row.profile_id == null || row.profile_id === profileId);
    return { profile: token(profileId), version, referenceTime: references.at, referencesComplete: references.complete,
      referenceAgeSeconds, referenceMaxAgeSeconds, referencesExpired,
      entries: approved.entries.map(({ id, requireValidation }) => {
        const row = actual.get(id);
        const enabled = row?.enabled ?? null;
        const luhnReported = row?.pattern?.validation === "luhn" ? true : null;
        return { entry: token(id), enabled, validationRequired: requireValidation, luhnReported,
          status: !row || enabled === false ? "deviation" :
            enabled === null || (requireValidation && !luhnReported) ? "pending" : "met" };
      }),
      rules: approved.rules.map(id => {
        const row = rules.get(id);
        const value = !row ? (references.complete ? false : null) : "profileIds" in row ?
          (row.profileIds?.includes(profileId) ?? null) : row.referencesProfile;
        return { rule: token(id), status: referencesExpired || value === null ? "pending" : value ? "met" : "deviation" };
      }) };
  },
};

const version = z.string().regex(/^[1-9][0-9]{0,12}$/);
const action = z.enum(["block", "challenge", "js_challenge", "managed_challenge", "log", "skip", "execute"]);
const state = obj({ enabled: bool.nullable(), action: action.nullable(), position: count });
const comparison = z.enum(["changed", "same", "pending"]);
function compare(a, b, field) {
  if (a?.[field] == null || b?.[field] == null) return "pending";
  return a[field] === b[field] ? "same" : "changed";
}
// In the approved order, the longest increasing subsequence of current positions
// is the largest group that can keep its relative order without any moves.
function compareOrder(approved, current) {
  const common = [...approved.keys()].filter(id => current.has(id));
  const positions = common.map(id => current.get(id).state.position);
  const kept = positions.map(() => 1);
  const crossed = new Map(common.map(id => [id, 0]));
  let inversions = 0;
  for (const [i, id] of common.entries()) {
    for (let j = 0; j < i; j++) {
      if (positions[j] < positions[i]) kept[i] = Math.max(kept[i], kept[j] + 1);
      else {
        inversions++;
        crossed.set(id, crossed.get(id) + 1);
        crossed.set(common[j], crossed.get(common[j]) + 1);
      }
    }
  }
  return { crossed, order: { retained: common.length, added: current.size - common.length,
    removed: approved.size - common.length, inversions, minimumMoves: common.length - Math.max(0, ...kept) } };
}
const ruleCount = count.max(64);
const waf = {
  name: "cf_custom_rule_changes", kind: "direct",
  description: "Which approved rule pairs reversed order, and how many moves are needed beyond additions and removals? Compares settings and expression text. Traffic effects unknown.",
  config: obj({ accountId: tag, zoneId: tag, rulesetId: tag, approvedVersion: version }),
  answer: obj({ ruleset: alias, approvedVersion: version, currentVersion: version,
    order: obj({ retained: ruleCount, added: ruleCount, removed: ruleCount,
      inversions: count.max(2016), minimumMoves: count.max(63) }).optional(),
    rules: list(obj({ rule: alias, approved: state.nullable(), current: state.nullable(),
      crossedPeers: count.max(63).nullable().optional(),
      enabled: comparison, action: comparison, position: comparison, expressionText: comparison }), 64) }),
  async collect({ accountId, zoneId, rulesetId, approvedVersion }, io) {
    const path = "/client/v4/zones/" + zoneId;
    const zone = await detail(io, path);
    check(zone.id === zoneId && zone.account?.id === accountId);
    async function load(suffix) {
      const r = await detail(io, path + "/rulesets/" + rulesetId + suffix);
      check(r.id === rulesetId && r.phase === "http_request_firewall_custom" && r.kind === "zone");
      const rules = list(z.object({ id: tag, enabled: bool.optional(), action: z.string().min(1).optional(),
        expression: z.string().min(1).max(16384).nullish() }), 64)
        .parse(r.rules);
      const records = index(rules.map((row, i) => ({ id: row.id, expression: row.expression, state: {
        enabled: row.enabled ?? null, action: action.safeParse(row.action).data ?? null, position: i + 1 } })));
      return { records, version: version.parse(r.version) };
    }
    const a = await load("/versions/" + approvedVersion);
    check(a.version === approvedVersion);
    const b = await load("");
    check(Number(b.version) >= Number(a.version));
    const { order, crossed } = compareOrder(a.records, b.records);
    return { ruleset: token(rulesetId), approvedVersion, currentVersion: b.version, order,
      rules: union(a.records.keys(), b.records.keys()).map(id => {
        const approved = a.records.get(id)?.state ?? null, current = b.records.get(id)?.state ?? null;
        const expressionText = compare(a.records.get(id), b.records.get(id), "expression");
        if (a.version === b.version) check(isDeepStrictEqual(approved, current) && expressionText !== "changed");
        return { rule: token(id), approved, current, expressionText, crossedPeers: crossed.get(id) ?? null, enabled: compare(approved, current, "enabled"),
          action: compare(approved, current, "action"), position: compare(approved, current, "position") };
      }) };
  },
};

export const collectors = {
  "cloudflare/bgp_anomaly_investigation": bgp,
  "cloudflare/campaign_ioc_investigation": campaign,
  "cloudflare/dlp_violation_triage": dlp,
  "cloudflare/emergency_network_triage": routes,
  "cloudflare/identity_incident_triage": identity,
  "cloudflare/incident_triage": monitor,
  "cloudflare/platform_incident_triage": throughput,
  "cloudflare/threat_triage": messages,
  "cloudflare/waf_incident_triage": waf,
  "cloudflare/waf_rule_investigation": packages,
  "cloudflare/weekly_threat_landscape": radar,
};
