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
const maxCount = 1e12;
const count = z.int().min(0).max(maxCount);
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
const durationCoverage = obj({
  confirmedSeconds: time, maximumSeconds: time, sharedSeconds: time,
  exclusive: list(obj({ id: alias, seconds: time.positive() })),
  longestExcluded: period.nullable(),
});
function noticeCoverage(window, spans, candidates, inventoryComplete, noticesComplete) {
  // Each notice already has disjoint spans. Sweep their boundaries once to
  // attribute a second only when removing that one ID would lose coverage.
  const boundaries = [...new Set(spans.flatMap(s => [s.start, s.end]))].sort((a,b) => a - b);
  const unique = new Map();
  let confirmedSeconds = 0, sharedSeconds = 0;
  for (let i = 1; i < boundaries.length; i++) {
    const at = boundaries[i - 1], duration = boundaries[i] - at;
    const active = spans.filter(s => s.start <= at && at < s.end);
    if (!active.length) continue;
    confirmedSeconds += duration;
    if (active.length > 1) sharedSeconds += duration;
    else {
      const id = active[0].id;
      unique.set(id, (unique.get(id) ?? 0) + duration);
    }
  }
  // Missing assignments could cover the rest of a recorded interval. Missing
  // notices could span any assigned instant, subject to the inventory.
  let potential = spans;
  if (!inventoryComplete) potential = candidates.notices;
  if (!noticesComplete) potential = inventoryComplete ? candidates.assignments : [window];
  const possible = merge(potential, window, Infinity);
  return { confirmedSeconds, maximumSeconds: seconds(possible), sharedSeconds,
    exclusive: [...unique.keys()].sort().map(id => ({ id, seconds: unique.get(id) })),
    longestExcluded: longestSpan(uncovered(window, possible)) };
}
const isoTime = t => new Date(t * 1000).toISOString();
const utc = value => Date.parse(z.iso.datetime({ offset: true }).parse(value));
const dispatchId = z.union([tag, uuid]).transform(id => id.replaceAll("-", ""));
const dispatchScope = obj({ source: z.literal("notification_history"), accountId: tag,
  singlePrefixPolicies: list(obj({ policyId: dispatchId, prefix: alias })).min(1) });
async function routingDispatches({ api, window }, io) {
  // Dispatch time is a point notice. Never derive routing event times or
  // prefix identity from the unstructured notification body.
  const selected = index(api.singlePrefixPolicies, p => p.policyId);
  check(window.start > 0 && window.start >= io.now - 30 * 86400);
  const history = await inventory(io, "/client/v4/accounts/" + api.accountId + "/alerting/v3/history",
    z.object({ id: dispatchId, policy_id: dispatchId, sent: z.string(), alert_type: z.string().min(1),
      account_id: z.literal(api.accountId).optional() }),
    { since: isoTime(window.start - 1), before: isoTime(window.end) });
  const rows = [];
  for (const row of history.values()) {
    const at = Math.floor(utc(row.sent) / 1000);
    check(at >= window.start - 1 && at < window.end);
    const policy = selected.get(row.policy_id);
    if (!policy || at < window.start) continue;
    check(row.alert_type === "bgp_hijack_notification");
    rows.push({ id: token(row.id), prefix: policy.prefix, at });
  }
  // A complete dispatch history cannot prove complete notice coverage.
  return noticeBatch.parse({ complete: false, rows });
}
const bgp = { ...local("cf_service_notice_timeline",
  "Which recorded routing notices coincide with the service interruption under the dated inventory?",
  obj({ ...account, service: alias, window: period, api: dispatchScope.optional(),
    inventory: obj({ ...account, accountId: tag.optional(), service: alias, ...complete,
      assignments: list(obj({ prefix: alias, active: period })) }),
    notices: noticeBatch.optional(), rememberNotices: z.literal(true).optional() })
    .refine(o => o.api ? !o.notices && !o.rememberNotices && o.inventory.accountId === o.api.accountId :
      !!o.notices && !o.inventory.accountId),
  { service: alias, window: period, inventoryComplete: bool, noticesComplete: bool,
    durationCoverage: durationCoverage.optional(),
    timeline: list(notice.extend({ overlapSeconds: time.optional(), classification: z.enum(["coincides", "outside_window", "not_assigned",
      "time_unknown", "assignment_unknown"]) })) },
  ["inventory", "notices"], async (o, io) => {
    const { service, window, inventory } = o;
    const { now } = io;
    scoped(o, inventory);
    dated(window, now);
    check(inventory.service === service);
    for (const { active } of inventory.assignments) check(active.start < active.end);
    const notices = o.api ? await routingDispatches(o, io) :
      o.rememberNotices ? accumulate(o.notices, noticeBatch, io) : o.notices;
    index(notices.rows);
    const spans = [], durations = [];
    const timeline = notices.rows.map(n => {
      const t = n.at;
      check(t === null || t <= now);
      if (n.endAt !== undefined) {
        check(t !== null && t < n.endAt && n.endAt <= now);
        const start = Math.max(window.start, t), end = Math.min(window.end, n.endAt);
        const assignments = inventory.assignments.filter(a => a.prefix === n.prefix).map(a => a.active);
        // Assignments can extend past collection time. Clip and union before counting.
        const matches = merge(assignments, { start, end }, Infinity);
        const overlapSeconds = seconds(matches);
        durations.push({ start: t, end: n.endAt });
        spans.push(...matches.map(span => ({ ...span, id: n.id })));
        return { ...n, overlapSeconds, classification: start >= end ? "outside_window" :
          overlapSeconds ? "coincides" : inventory.complete ? "not_assigned" : "assignment_unknown" };
      }
      const assigned = inventory.assignments.some(a => a.prefix === n.prefix && a.active.start <= t && t < a.active.end);
      return { ...n, classification: t === null ? "time_unknown" :
        t < window.start || t >= window.end ? "outside_window" : assigned ? "coincides" :
          inventory.complete ? "not_assigned" : "assignment_unknown" };
    }).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
    if (o.rememberNotices) io.history.save(notices);
    const candidates = { notices: durations, assignments: inventory.assignments.map(a => a.active) };
    return { service, window, inventoryComplete: inventory.complete, noticesComplete: notices.complete, timeline,
      durationCoverage: noticeCoverage(window, spans, candidates, inventory.complete, notices.complete) };
  }, o => o.rememberNotices ? { account: o.account, service: o.service, window: o.window } : null),
  kinds: ["local", "hybrid"], kindFor: o => o.api ? "hybrid" : "local",
};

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
// At most 24 issues and 24 indicators. For an uncovered indicator, every
// solution must include one of its issues. Memoize the residual problem and
// intersect tied optima to distinguish unavoidable cases from a sample choice.
function minimumOpenCover(open) {
  const cases = [...open].sort((a, b) => a.issue < b.issue ? -1 : 1);
  const ids = [...new Set(open.flatMap(r => r.indicators))].sort();
  const masks = cases.map(r => ids.reduce((m, id, i) => r.indicators.includes(id) ? m | (1 << i) : m, 0));
  const choices = ids.map((_, i) => ({ bit: 1 << i,
    issues: masks.flatMap((m, j) => m & (1 << i) ? [j] : []) })).sort((a, b) => a.issues.length - b.issues.length);
  const memo = new Map([[0, { size: 0, sample: 0, essential: 0 }]]);
  function cover(remaining) {
    if (memo.has(remaining)) return memo.get(remaining);
    const { issues } = choices.find(c => c.bit & remaining);
    let best;
    for (const i of issues) {
      const sub = cover(remaining & ~masks[i]);
      const size = 1 + sub.size, essential = sub.essential | (1 << i);
      if (!best || size < best.size) best = { size, sample: sub.sample | (1 << i), essential };
      else if (size === best.size) best.essential &= essential;
    }
    memo.set(remaining, best);
    return best;
  }
  const result = cover((1 << ids.length) - 1);
  const names = mask => cases.filter((_, i) => mask & (1 << i)).map(r => r.issue);
  return { coveredIndicators: ids.length, minimumIssues: result.size, example: names(result.sample),
    requiredInEveryMinimum: names(result.essential), alternatives: result.essential !== result.sample };
}
const campaignLocal = local("cf_campaign_issue_queue",
  "Which account issues explicitly cite indicators from this dataset and event, by recorded issue state?",
  { ...account, dataset: alias, event: alias, indicators: rows(indicator, 24),
    issues: z.union([cases, flatCases]) },
  { dataset: alias, event: alias, issuesComplete: bool, indicatorsComplete: bool, open: list(linked),
    resolved: list(linked), unknown: list(linked), noObservedIssue: list(alias),
    followUp: list(obj({ indicator: alias, status: z.enum(["open", "resolved_only", "no_issue", "uncertain"]) }), 24),
    withoutOpenIssue: list(alias, 24),
    openCover: obj({ coveredIndicators: count, minimumIssues: count, example: list(alias, 24),
      requiredInEveryMinimum: list(alias, 24), alternatives: bool }).optional() },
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
      ...buckets, noObservedIssue: [...unmatched], openCover: minimumOpenCover(buckets.open) };
  });

// Host-only selections replace named local inputs. Never derive request paths
// from imported evidence. Keep both the original validation and answer logic.
function reviewSource(entry, selector, scope, replaced, load, kind = "hybrid") {
  const fields = { ...entry.config.shape, [selector]: scope.optional() };
  for (const field of replaced) fields[field] = fields[field].optional();
  const config = obj(fields).refine(o => o[selector] ?
    replaced.every(field => !Object.hasOwn(o, field)) : entry.config.safeParse(o).success);
  return { ...entry, config, kinds: ["local", kind], kindFor: o => o[selector] ? kind : "local",
    async collect(o, io) {
      if (!o[selector]) return entry.collect(o, io);
      const { [selector]: selection, ...common } = o;
      const inputs = await load(selection, common, io);
      return entry.collect(entry.config.parse({ ...common, ...inputs }), io);
    } };
}

const statusEntry = z.object({ id: uuid, issue_id: z.string(), field_changed: z.literal("status"),
  changed_at: z.iso.datetime({ offset: true }), current_value: z.enum(["active", "resolved"]).nullable() });
async function recordedStatus(io, accountId, issueId) {
  const path = "/client/v4/accounts/" + accountId + "/security-center/insights/" + issueId + "/audit-log";
  const query = { field_changed: "status", order: "desc", per_page: "50", before: new Date(io.now * 1000).toISOString() };
  const cursors = new Set(), ids = new Set(), latest = new Set();
  let first, previous = io.now * 1000;
  for (let page = 0; page < maxPages; page++) {
    const { result, result_info } = await read(io, path, query);
    const info = obj({ count: count.max(50), per_page: z.literal(50),
      cursor: z.string().min(1).max(2048).optional() }).parse(result_info);
    const entries = list(statusEntry, 50).parse(result);
    check(entries.length === info.count && (entries.length || (!page && !info.cursor)));
    for (const row of entries) {
      const at = Date.parse(row.changed_at);
      check(row.issue_id === issueId && !ids.has(row.id) && at < io.now * 1000 && at <= previous);
      ids.add(row.id);
      previous = at;
      first ??= at;
      if (at === first) latest.add(row.current_value);
    }
    // Once a strictly older entry appears, later pages cannot break a latest tie.
    if (!info.cursor || previous < first) {
      if (latest.size !== 1) return null;
      return latest.has("active") ? "open" : latest.has("resolved") ? "resolved" : null;
    }
    check(!cursors.has(info.cursor));
    cursors.add(info.cursor);
    query.cursor = info.cursor;
  }
  throw new CollectionFailure("read_limit");
}
const caseAudit = obj({ accountId: tag, ...complete, cases: list(obj({
  issueId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/), references: list(ref, 12).min(1) }), 24).min(1) });
const campaign = reviewSource(campaignLocal, "caseAudit", caseAudit, ["issues"], async (scope, o, io) => {
  const selected = o.indicators.rows.filter(r => r.dataset === o.dataset && r.event === o.event);
  index(selected);
  const keys = new Set(selected.map(key));
  index(scope.cases, row => row.issueId);
  check(scope.cases.every(c => c.references.some(r => keys.has(key(r)))));
  const rows = [];
  for (const { issueId, references } of scope.cases) {
    const state = await recordedStatus(io, scope.accountId, issueId);
    rows.push({ id: token(issueId), references, state });
  }
  return { issues: { account: o.account, rows, complete: scope.complete && rows.every(r => r.state !== null) } };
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
function uncovered(window, spans) {
  let cursor = window.start;
  const gaps = [];
  for (const { start, end } of spans) {
    if (cursor < start) gaps.push({ start: cursor, end: start });
    cursor = end;
  }
  if (cursor < window.end) gaps.push({ start: cursor, end: window.end });
  return gaps;
}
function longestSpan(spans) {
  return spans.reduce((best, s) => !best || s.end - s.start > best.end - best.start ? s : best, null);
}
function interruptionContinuity(window, observed, gaps, complete) {
  const possible = complete ? merge([...observed, ...gaps], window, Infinity) : [window];
  let minimumEpisodes = 0, bridgeSeconds = 0;
  for (const span of possible) {
    const runs = observed.filter(r => r.start >= span.start && r.end <= span.end);
    if (!runs.length) continue;
    minimumEpisodes++;
    bridgeSeconds += runs.at(-1).end - runs[0].start - seconds(runs);
  }
  return { longestObserved: longestSpan(observed), longestPossible: longestSpan(possible),
    minimumEpisodes, bridgeSeconds };
}
const httpScope = obj({ source: z.literal("dex_http"), accountId: tag, testId: uuid,
  interval: z.enum(["minute", "hour"]) });
async function httpObservations(api, monitor, window, io) {
  const { start, end } = window;
  const size = api.interval === "minute" ? 60 : 3600;
  check(!(start % size || end % size) && end - start >= 3600 && end - start <= size * 64);
  const result = await detail(io, "/client/v4/accounts/" + api.accountId + "/dex/http-tests/" + api.testId,
    { from: String(start * 1000), to: String(end * 1000), interval: api.interval });
  check(result.kind === "http" && (result.id === undefined || result.id === api.testId) &&
    (result.account_id === undefined || result.account_id === api.accountId));
  const slotTime = row => {
    const at = utc(row.timestamp.replace(" ", "T").replace(/\+00$/, "Z")) / 1000;
    check(at >= start && at < end && at % size === 0);
    return at;
  };
  const stats = result.httpStats;
  const samples = index(list(z.object({ timestamp: z.string(), status200: count, status300: count,
    status400: count, status500: count }), 64).parse(stats.httpStatusCode), slotTime);
  const values = index(list(z.object({ timestamp: z.string(), value: z.number().min(0).max(100) }), 64)
    .parse(stats.availabilityPct.slots), slotTime);
  const slots = [];
  for (const [at, { value }] of values) {
    const sample = samples.get(at);
    // Empty, mixed and unpaired slots cannot establish a whole-bucket state.
    if (!sample || !(sample.status200 + sample.status300 + sample.status400 + sample.status500)) continue;
    if (value === 0 || value === 100) slots.push({ at, seconds: size, state: value === 0 ? "down" : "up" });
  }
  return { monitor, interruptionsComplete: true, buckets: slots };
}
const monitor = { ...local("cf_observed_interruption_time",
  "How much monitor coverage was interrupted without counting overlaps, and when are the gaps?",
  obj({ monitor: alias, window: z.union([period, obj({ lastSeconds: time.positive() })]),
    api: httpScope.optional(), observations: z.union([intervals, buckets]).optional() })
    .refine(o => !!o.api !== !!o.observations),
  { monitor: alias, window: period, gaps: list(period, 65), observedInterruptions: list(period, 128),
    continuity: obj({ longestObserved: period.nullable(), longestPossible: period.nullable(),
      minimumEpisodes: z.int().min(0).max(128), bridgeSeconds: time }).optional(),
    coveredMinutes: z.number(), interruptedMinutes: z.number(), outsideCoverageMinutes: z.number(),
    windowBounds: obj({ minMinutes: z.number(), maxMinutes: z.number(), minPercent: z.number(), maxPercent: z.number() }),
    percentOfCoverage: z.number().nullable(), interruptionsComplete: bool },
  ["observations"], async ({ monitor, window: selected, observations, api }, io) => {
    const { now } = io;
    const size = api ? (api.interval === "minute" ? 60 : 3600) : 1;
    const end = now - now % size;
    const window = selected.lastSeconds ? period.parse({ start: end - selected.lastSeconds, end }) : selected;
    dated(window, now);
    const obs = unpackBuckets(api ? await httpObservations(api, monitor, window, io) : observations, now);
    check(monitor === obs.monitor);
    const coverage = merge(obs.coverage, window, now), outages = merge(obs.interruptions, window, now);
    const gaps = uncovered(window, coverage);
    const observedInterruptions = coverage.flatMap(span => merge(outages, span, now));
    const covered = seconds(coverage), interrupted = seconds(observedInterruptions);
    const duration = window.end - window.start;
    const maximum = obs.interruptionsComplete ? interrupted + duration - covered : duration;
    return { monitor, window, gaps, observedInterruptions,
      continuity: interruptionContinuity(window, observedInterruptions, gaps, obs.interruptionsComplete),
      windowBounds: { minMinutes: interrupted / 60, maxMinutes: maximum / 60,
        minPercent: 100 * interrupted / duration, maxPercent: 100 * maximum / duration },
      coveredMinutes: covered / 60,
      interruptedMinutes: interrupted / 60, outsideCoverageMinutes: (seconds(outages) - interrupted) / 60,
      percentOfCoverage: covered ? interrupted * 100 / covered : null, interruptionsComplete: obs.interruptionsComplete };
  }),
  kinds: ["local", "direct"], kindFor: o => o.api ? "direct" : "local",
};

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
const queueFields = ["opening", "arrivals", "completions", "discarded", "closing"];
const field = z.enum(queueFields);
const queueRange = obj({ minimum: count, maximum: count });
const targetStatus = z.enum(["met", "missed", "uncertain"]);
const queueReconciliation = z.discriminatedUnion("feasible", [
  obj({ feasible: z.literal(false), minimumCorrection: z.int().positive().max(3 * maxCount),
    singleFieldCorrections: list(obj({ field, corrected: count }), 5) }),
  obj({ feasible: z.literal(true), missing: list(queueRange.extend({ field }), 5),
    arrivalsCompleted: queueRange, target: targetStatus, targetFromArrivals: targetStatus }),
]);
function reconcileQueue(ledger, target) {
  // Supply minus uses must be zero. Each missing total can take any integer in
  // its schema range, so the sum also fills every integer between its bounds.
  const terms = queueFields.map(field => {
    const sign = field === "opening" || field === "arrivals" ? 1 : -1;
    const known = ledger[field] !== null;
    const min = known ? sign * ledger[field] : sign < 0 ? -maxCount : 0;
    return { field, sign, known, min, max: known ? min : min + maxCount };
  });
  const low = terms.reduce((sum, t) => sum + t.min, 0);
  const high = terms.reduce((sum, t) => sum + t.max, 0);
  if (low > 0 || high < 0) {
    const excess = low > 0 ? low : high;
    const singleFieldCorrections = terms.flatMap(({ field, sign, known }) => {
      if (!known) return [];
      const corrected = ledger[field] - sign * excess;
      return corrected >= 0 && corrected <= maxCount ? [{ field, corrected }] : [];
    });
    return { feasible: false, minimumCorrection: Math.abs(excess), singleFieldCorrections };
  }
  // Intersect each term with the negative sum of the other four.
  const ranges = {}, missing = [];
  for (const { field, sign, known, min, max } of terms) {
    const left = Math.max(min, max - high), right = Math.min(max, min - low);
    const minimum = sign > 0 ? left : Math.abs(right);
    const maximum = sign > 0 ? right : Math.abs(left);
    ranges[field] = { minimum, maximum };
    if (!known) missing.push({ field, minimum, maximum });
  }
  const { opening, arrivals, completions, discarded, closing } = ranges;
  // For any balanced ledger, completions - opening = arrivals - discarded - closing.
  // The two sides use disjoint totals, hence the lower endpoint of their intersection
  // is attainable. Arrivals and completions can also attain their maxima together:
  // their difference is restricted only by the other three totals.
  const arrivalsCompleted = {
    minimum: Math.max(0, completions.minimum - opening.maximum,
      arrivals.minimum - discarded.maximum - closing.maximum),
    maximum: Math.min(arrivals.maximum, completions.maximum),
  };
  const status = r => r.minimum >= target ? "met" : r.maximum < target ? "missed" : "uncertain";
  return { feasible: true, missing, arrivalsCompleted, target: status(completions),
    targetFromArrivals: status(arrivalsCompleted) };
}
const queueScope = obj({ source: z.literal("queue_metrics"), accountId: tag, queueId: tag });
async function backlogLedger({ api, queue }, io) {
  const previous = prior(io, obj({ balance: count }));
  const result = await detail(io, "/client/v4/accounts/" + api.accountId + "/queues/" + api.queueId + "/metrics");
  check((result.queue_id === undefined || result.queue_id === api.queueId) &&
    (result.account_id === undefined || result.account_id === api.accountId));
  const closing = count.parse(result.backlog_count);
  io.history.save({ balance: closing });
  if (!previous) return io.history.bootstrap();
  // The API reports approximate unacknowledged messages. It cannot establish
  // completions, arrivals or discards, even if the two balances coincide.
  return ledger.parse({ queue, window: { start: io.history.previous.at, end: io.now },
    opening: previous.balance, closing, arrivals: null, completions: null, discarded: null });
}
const throughput = { ...local("cf_queue_balance",
  "Did work accumulate, get discarded or fall short of target? Joint signals require reconciled queue totals. API balances are approximate.",
  obj({ queue: alias, window: z.union([period, obj({ seconds: time.positive() }), checkpoint]),
    target: count.positive(), api: queueScope.optional(), ledger: z.union([ledger, counters]).optional() })
    .refine(o => o.api ? !o.ledger && o.window === "checkpoint" :
      !!o.ledger && o.window !== "checkpoint" && ("seconds" in o.window) === ("epoch" in o.ledger)),
  { ledger, target: count, shortfall: count.nullable(), growth: z.int().nullable(), residual: z.int().nullable(),
    reconciliation: queueReconciliation.optional(),
    signals: obj({ growth: count, discarded: count, shortfall: count }).nullable(),
    assessment: z.enum(["unknown", "inconsistent", "accumulation", "discards", "low_demand", "target_met", "backlog"]) },
  ["ledger"], async (o, io) => {
    const { queue, target } = o;
    const ledger = o.api ? await backlogLedger(o, io) : o.window.seconds ? queueLedger(o, io) : o.ledger;
    const window = o.api || o.window.seconds ? ledger.window : o.window;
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
    return { ledger, target, shortfall, growth, residual, assessment, signals,
      ...(o.api ? {} : { reconciliation: reconcileQueue(ledger, target) }) };
  }, o => o.api ? { ...o.api, queue: o.queue } :
    o.window.seconds ? { queue: o.queue, epoch: o.ledger.epoch, seconds: o.window.seconds } : null),
  kinds: ["local", "direct"], kindFor: o => o.api ? "direct" : "local",
};

const verdict = z.enum(["malicious", "clean", "inconclusive"]);
const finding = obj({ id: alias, address: alias });
const review = finding.extend({ at: time, verdict });
const reviewBatch = rows(review, 96).extend(account);
function reviewWorkload(references, ttlSeconds) {
  // Each finding belongs to exactly one address. The k largest pending
  // groups cover the most findings possible with any k address reviews.
  const pending = references.filter(r => r.status !== "current").sort((a, b) =>
    b.findings.length - a.findings.length || (a.address < b.address ? -1 : 1));
  const weight = rows => rows.reduce((n, r) => n + r.findings.length, 0);
  const pendingFindings = weight(pending);
  let coveredFindings = 0;
  const halfBatch = [];
  for (const row of pending) {
    if (2 * coveredFindings >= pendingFindings) break;
    halfBatch.push(row.address);
    coveredFindings += row.findings.length;
  }
  const current = references.filter(r => r.status === "current");
  const oldest = Math.max(...current.map(r => r.ageSeconds));
  const next = current.filter(r => r.ageSeconds === oldest);
  return { pendingFindings, halfBatch, coveredFindings,
    nextExpiry: !next.length ? null : { inSeconds: ttlSeconds - oldest,
      addresses: next.map(r => r.address).sort(), pendingFindingsAfter: pendingFindings + weight(next) } };
}
const messagesLocal = local("cf_message_review_queue",
  "Which message references lack a recent conclusive assessment in the authorized review history?",
  { ...account, message: alias, ttlSeconds: count.positive(),
    findings: rows(finding).extend({ ...account, message: alias }), history: reviewBatch,
    rememberReviews: z.literal(true).optional() },
  { message: alias, asOf: time, ttlSeconds: count, findingsComplete: bool, historyComplete: bool,
    workload: obj({ pendingFindings: count, halfBatch: list(alias), coveredFindings: count,
      nextExpiry: obj({ inSeconds: count.positive(), addresses: list(alias), pendingFindingsAfter: count }).nullable() }).optional(),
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
      pending: references.filter(r => r.status !== "current").length, references, workload: reviewWorkload(references, ttlSeconds) };
  }, o => o.rememberReviews ? { account: o.account, message: o.message } : null);

const workflowName = z.string().regex(/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$/);
const instanceId = z.string().regex(/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,99}$/);
const reviewWorkflow = obj({ accountId: tag, workflowName, ...complete, instances: list(instanceId, 32).min(1) });
const finishedReview = z.object({
  status: z.literal("complete"), success: z.literal(true), error: z.null(), rollback: z.null().optional(),
  start: z.iso.datetime({ offset: true }), end: z.iso.datetime({ offset: true }), output: verdict,
  params: z.object({ accountId: tag, workflowName, instanceId, message: alias, address: alias }),
});
const messages = {
  ...reviewSource(messagesLocal, "reviewWorkflow", reviewWorkflow, ["history"], async (scope, o, io) => {
    scoped(o, o.findings);
    check(o.findings.message === o.message && new Set(scope.instances).size === scope.instances.length);
    index(o.findings.rows);
    const addresses = new Set(o.findings.rows.map(row => row.address));
    const path = "/client/v4/accounts/" + scope.accountId + "/workflows/" + scope.workflowName + "/instances/";
    const rows = [];
    for (const id of scope.instances) {
      const { result, result_info } = await read(io, path + id, { simple: "true" });
      check(result_info === undefined);
      const { params, start, end, output } = finishedReview.parse(result);
      check(params.accountId === scope.accountId && params.workflowName === scope.workflowName &&
        params.instanceId === id && params.message === o.message && addresses.has(params.address));
      const finished = Date.parse(end);
      check(Date.parse(start) <= finished && finished <= io.now * 1000);
      rows.push({ id: token(id), address: params.address, at: Math.floor(finished / 1000), verdict: output });
    }
    return { history: { account: o.account, complete: scope.complete, rows } };
  }),
  historyKey(o) {
    const key = messagesLocal.historyKey(o);
    if (!key || !o.reviewWorkflow) return key;
    const { accountId, workflowName } = o.reviewWorkflow;
    return { ...key, accountId, workflowName };
  },
};

const mode = z.enum(["on", "off", "default_off"]).nullable();
const groups = rows(obj({ package: alias, group: alias, mode })).extend({ zone: alias, at: time });
function retainedMix(groups) {
  const retained = groups.filter(r => ["changed", "pending", "unchanged"].includes(r.status));
  const modes = ["on", "off", "default_off"];
  const frequencies = side => modes.map(m => retained.filter(r => r[side] === m).length);
  const a = frequencies("approved"), b = frequencies("current");
  const n = retained.length, changed = retained.filter(r => r.status === "changed").length;
  const pending = retained.filter(r => r.status === "pending").length;
  // Matching totals alone can preserve at most the smaller count per label.
  // Unknowns can fill deficits up to the retained population. For three labels
  // the unmatched count equals the largest absolute single-label imbalance.
  const missingA = n - a.reduce((s, x) => s + x, 0), missingB = n - b.reduce((s, x) => s + x, 0);
  const minimum = Math.max(0, a.reduce((s, x, i) => s + Math.max(x, b[i]), 0) - n);
  const maximum = Math.max(...a.map((x, i) => Math.max(x + missingA - b[i], b[i] + missingB - x)));
  // Unknown pairs can all keep the same mode. Each extra changed pair can
  // increase the apparent mix turnover by at most one, so this bound is tight.
  const net = modes.map(m => retained.reduce((s, r) => r.status !== "changed" ? s :
    s + Number(r.current === m) - Number(r.approved === m), 0));
  return { retained: n, byIdentity: { minimum: changed, maximum: changed + pending },
    byTotalsAlone: { minimum, maximum }, minimumHiddenChanges: changed - net.reduce((s, d) => s + Math.max(0, d), 0) };
}
const mixRange = obj({ minimum: count, maximum: count });
const packagesLocal = local("cf_package_mode_changes",
  "Which explicit modes changed in a zone? Provider reads compare managed ruleset tag overrides. Local captures compare legacy WAF groups. Traffic effects unknown.",
  obj({ zone: alias, package: alias, approved: z.union([groups, obj({ reuseAt: time })]), current: groups,
    rememberApproval: z.literal(true).optional() }).refine(o => o.approved.reuseAt === undefined || o.rememberApproval),
  { zone: alias, package: alias, approvedAt: time, currentAt: time, approvedComplete: bool, currentComplete: bool,
    retainedMix: obj({ retained: count, byIdentity: mixRange, byTotalsAlone: mixRange,
      minimumHiddenChanges: count }).optional(),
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
    const comparisons = union(a.keys(), b.keys()).map(group => {
      const x = a.get(group), y = b.get(group);
      return { group, approved: x?.mode ?? null, current: y?.mode ?? null,
        status: !x ? (approved.complete ? "current_only" : "pending_approved") :
          !y ? (current.complete ? "approved_only" : "pending_current") : x.mode === null || y.mode === null ?
          "pending" : x.mode === y.mode ? "unchanged" : "changed" };
    });
    return { zone, package: o.package, approvedAt: approved.at, currentAt: current.at,
      approvedComplete: approved.complete, currentComplete: current.complete,
      groups: comparisons, retainedMix: retainedMix(comparisons) };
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
const occurrenceRange = obj({ floor: z.int(), ceiling: z.int() });
function volumeBridge(previous, current) {
  // Hold the old mix at the new total, then change the mix. Counts can
  // differ by a single unit in products far beyond Number.MAX_SAFE_INTEGER.
  const numerator = BigInt(previous.category) * BigInt(current.total), denominator = BigInt(previous.total);
  const floor = Number(numerator / denominator), ceiling = floor + Number(numerator % denominator !== 0n);
  const difference = BigInt(current.category) * denominator - numerator;
  return { exactShare: difference > 0n ? "rose" : difference < 0n ? "fell" : "unchanged",
    atPreviousShare: { floor, ceiling },
    totalEffect: { floor: floor - previous.category, ceiling: ceiling - previous.category },
    mixEffect: { floor: current.category - ceiling, ceiling: current.category - floor },
    // Fixed current denominator. Equality needs no reclassification.
    toReachOrCrossPreviousShare: difference < 0n ? ceiling - current.category : current.category - floor };
}
const radarInput = statistics.pick({ window: true, counts: true, rounding: true })
  .refine(r => !r.rounding || r.counts !== undefined);
const pct = z.string().regex(/^(?:0|[1-9]\d{0,2})(?:\.\d{1,9})?$/).transform(Number).pipe(z.number().max(100));
async function radarReading(io, series, category, input) {
  const { start, end } = input.window;
  const result = await detail(io, "/client/v4/radar/http/summary/DEVICE_TYPE",
    { dateStart: isoTime(start), dateEnd: isoTime(end - 1) });
  const { meta, summary_0 } = obj({
    meta: z.object({ normalization: z.literal("PERCENTAGE"),
      units: z.tuple([z.object({ name: z.literal("*"), value: z.literal("requests") })]),
      confidenceInfo: z.object({ level: z.literal(5), annotations: z.tuple([]) }), lastUpdated: z.string(),
      dateRange: z.tuple([z.object({ startTime: z.string(), endTime: z.string() })]) }),
    summary_0: obj({ mobile: pct, desktop: pct, other: pct }),
  }).parse(result);
  const [{ startTime, endTime }] = meta.dateRange;
  const updated = utc(meta.lastUpdated);
  check(utc(startTime) === start * 1000 && utc(endTime) === (end - 1) * 1000 &&
    updated >= (end - 1) * 1000 && updated <= io.now * 1000);
  check(Math.abs(summary_0.mobile + summary_0.desktop + summary_0.other - 100) <= 0.000001500001);
  return statistics.parse({ ...input, series, category, percent: summary_0[category] });
}
const radar = { ...local("cf_category_share_and_volume",
  "Did category volume increase along with its reported share for comparable periods of the same series?",
  obj({ series: alias, category: alias, api: z.literal("radar_http_device_type").optional(),
    previous: z.union([measured, checkpoint, radarInput]), current: z.union([measured, radarInput]) })
    .refine(o => o.api ? ["mobile", "desktop", "other"].includes(o.category) &&
      o.previous !== "checkpoint" && !("percent" in o.previous) && !("percent" in o.current) :
      (o.previous === "checkpoint" || "percent" in o.previous) && "percent" in o.current),
  { previous: statistics, current: statistics, previousCounts: consistency, currentCounts: consistency,
    changePoints: z.number(), changeOccurrences: z.int().nullable(),
    volumeBridge: obj({ exactShare: z.enum(["rose", "fell", "unchanged"]), atPreviousShare: occurrenceRange,
      totalEffect: occurrenceRange, mixEffect: occurrenceRange, toReachOrCrossPreviousShare: count }).nullable().optional() },
  ["previous", "current"], async ({ series, category, api, previous: source, current: reading }, io) => {
    if (api) {
      const a = source.window, b = reading.window;
      for (const window of [a, b]) {
        dated(window, io.now);
        // Radar accepts inclusive ends and floors both bounds to 15 minutes.
        check(window.start % 900 === 0 && (window.end - 1) % 900 === 0 && window.end - window.start > 1);
      }
      check(a.end <= b.start && a.end - a.start === b.end - b.start);
      source = await radarReading(io, series, category, source);
      reading = await radarReading(io, series, category, reading);
    }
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
    const comparable = previousCounts === "consistent" && currentCounts === "consistent";
    return { previous, current, previousCounts, currentCounts,
      volumeBridge: comparable ? volumeBridge(previous.counts, current.counts) : null,
      changePoints: Number((current.percent - previous.percent).toFixed(12)),
      changeOccurrences: comparable ? current.counts.category - previous.counts.category : null };
  }, o => o.previous === "checkpoint" ? { series: o.series, category: o.category,
    seconds: o.current.window.end - o.current.window.start } : null),
  kinds: ["local", "direct", "hybrid"],
  kindFor: o => !o.api ? "local" : o.previous.counts || o.current.counts ? "hybrid" : "direct",
};

// Project provider identifiers into reproducible lookup tokens. Discard all upstream free text.
function token(id) {
  return "r" + createHash("sha256").update(id).digest("hex").slice(0, 20);
}
async function read(io, path, query = {}) {
  const { body } = await io.get(path, query);
  check(body?.success === true && Array.isArray(body.errors) && body.errors.length === 0 && body.result != null);
  return body;
}
async function detail(io, path, query = {}) {
  const { result, result_info } = await read(io, path, query);
  check(result_info === undefined && typeof result === "object" && !Array.isArray(result));
  return result;
}
const maxPages = 8, pageSize = 50;
const inventoryLimit = maxPages * pageSize;
async function inventory(io, path, schema, query = {}) {
  const result = [];
  let total;
  for (let page = 1; page <= maxPages; page++) {
    const { result: rows, result_info: info } = await read(io, path, { ...query, page: String(page), per_page: String(pageSize) });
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
function profileGaps(entries, rules, approvedIds, references, expired) {
  const enabledOnly = [], validationOnly = [], both = [];
  const refresh = [], omitted = [], unavailable = [];
  for (const r of entries) {
    if (r.status !== "pending") continue;
    const validation = r.validationRequired && r.luhnReported === null;
    (r.enabled !== null ? validationOnly : validation ? both : enabledOnly).push(r.entry);
  }
  for (const [i, r] of rules.entries()) {
    if (r.status !== "pending") continue;
    (expired ? refresh : references.has(approvedIds[i]) ? unavailable : omitted).push(r.rule);
  }
  const unresolved = enabledOnly.length + validationOnly.length + both.length +
    refresh.length + unavailable.length + omitted.length;
  // Each pending entry needs one fact unless both are missing and enabled
  // turns out true. An existing deviation already settles the joint question.
  const decision = [...entries, ...rules].some(r => r.status === "deviation") ? "deviation" :
    unresolved ? "pending" : "met";
  return { decision, enabledOnly, validationOnly, both, refresh, unavailable, omitted,
    checksToSettleAll: { minimum: unresolved, maximum: unresolved + both.length } };
}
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
    evidenceGaps: obj({ decision: requirement, enabledOnly: list(alias, 24), validationOnly: list(alias, 24),
      both: list(alias, 24), refresh: list(alias, 24), unavailable: list(alias, 24), omitted: list(alias, 24),
      checksToSettleAll: obj({ minimum: count, maximum: count }) }).optional(),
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
    const entries = approved.entries.map(({ id, requireValidation }) => {
      const row = actual.get(id);
      const enabled = row?.enabled ?? null;
      const luhnReported = row?.pattern?.validation === "luhn" ? true : null;
      return { entry: token(id), enabled, validationRequired: requireValidation, luhnReported,
        status: !row || enabled === false ? "deviation" :
          enabled === null || (requireValidation && !luhnReported) ? "pending" : "met" };
    });
    const comparisons = approved.rules.map(id => {
      const row = rules.get(id);
      const value = !row ? (references.complete ? false : null) : "profileIds" in row ?
        (row.profileIds?.includes(profileId) ?? null) : row.referencesProfile;
      return { rule: token(id), status: referencesExpired || value === null ? "pending" : value ? "met" : "deviation" };
    });
    return { profile: token(profileId), version, referenceTime: references.at, referencesComplete: references.complete,
      referenceAgeSeconds, referenceMaxAgeSeconds, referencesExpired, entries, rules: comparisons,
      evidenceGaps: profileGaps(entries, comparisons, approved.rules, rules, referencesExpired) };
  },
};

const version = z.string().regex(/^[1-9][0-9]{0,12}$/);
// Modern category overrides are compared only to another version of the same
// execute rule. They cannot stand in for historical legacy group identities.
const managedTags = obj({ accountId: tag, zoneId: tag, rulesetId: tag, ruleId: tag, managedRulesetId: tag,
  approvedVersion: version });
const category = z.object({ category: z.string().min(1).max(256), enabled: bool.optional() });
async function managedCapture(io, path, scope, suffix) {
  const capture = await detail(io, path + "/rulesets/" + scope.rulesetId + suffix);
  check(capture.id === scope.rulesetId && capture.phase === "http_request_firewall_managed" && capture.kind === "zone");
  const rules = list(z.object({ id: tag }).passthrough(), 1000).parse(capture.rules);
  const rule = index(rules).get(scope.ruleId);
  check(rule?.action === "execute" && rule.action_parameters?.id === scope.managedRulesetId);
  const categories = list(category).parse(rule.action_parameters.overrides?.categories);
  index(categories, item => item.category);
  const at = Date.parse(z.iso.datetime({ offset: true }).parse(capture.last_updated));
  check(at >= 0 && at <= io.now * 1000);
  const rows = categories.map(({ category, enabled }) => ({
    package: token(scope.managedRulesetId), group: token(category),
    mode: enabled === undefined ? null : enabled ? "on" : "off",
  }));
  return { version: version.parse(capture.version), at, rows };
}
const packages = reviewSource(packagesLocal, "managedTags", managedTags,
  ["zone", "package", "approved", "current", "rememberApproval"], async (scope, _o, io) => {
    const path = "/client/v4/zones/" + scope.zoneId;
    const owner = await detail(io, path);
    check(owner.id === scope.zoneId && owner.account?.id === scope.accountId);
    const approved = await managedCapture(io, path, scope, "/versions/" + scope.approvedVersion);
    check(approved.version === scope.approvedVersion);
    const current = await managedCapture(io, path, scope, "");
    check(Number(current.version) >= Number(approved.version) && current.at >= approved.at);
    if (current.version === approved.version) check(isDeepStrictEqual(current, approved));
    const zone = token(scope.zoneId);
    return { zone, package: token(scope.managedRulesetId),
      approved: { zone, at: Math.floor(approved.at / 1000), complete: true, rows: approved.rows },
      current: { zone, at: io.now, complete: true, rows: current.rows } };
  }, "direct");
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
