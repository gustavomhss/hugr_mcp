import { createHash } from "node:crypto";
import { z } from "zod";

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
const local = (name, description, config, answer, evidenceFields, collect) =>
  ({ kind: "local", name, description, config: obj(config), answer: obj(answer), evidenceFields, collect });

// Existing notices only. Prefix tokens are opaque aliases in a dated service inventory.
const notice = obj({ id: alias, prefix: alias, at: time.nullable() });
const bgp = local("cf_service_notice_timeline",
  "Which recorded routing notices coincide with the service interruption under the dated inventory?",
  { ...account, service: alias, window: period,
    inventory: obj({ ...account, service: alias, ...complete,
      assignments: list(obj({ prefix: alias, active: period })) }),
    notices: rows(notice) },
  { service: alias, window: period, inventoryComplete: bool, noticesComplete: bool,
    timeline: list(notice.extend({ classification: z.enum(["coincides", "outside_window", "not_assigned",
      "time_unknown", "assignment_unknown"]) })) },
  ["inventory", "notices"], async (o, { now }) => {
    const { service, window, inventory, notices } = o;
    scoped(o, inventory);
    dated(window, now);
    check(inventory.service === service);
    for (const { active } of inventory.assignments) check(active.start < active.end);
    index(notices.rows);
    const timeline = notices.rows.map(n => {
      const t = n.at;
      check(t === null || t <= now);
      const assigned = inventory.assignments.some(a => a.prefix === n.prefix && a.active.start <= t && t < a.active.end);
      return { ...n, classification: t === null ? "time_unknown" :
        t < window.start || t >= window.end ? "outside_window" : assigned ? "coincides" :
          inventory.complete ? "not_assigned" : "assignment_unknown" };
    }).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
    return { service, window, inventoryComplete: inventory.complete, noticesComplete: notices.complete, timeline };
  });

const ref = obj({ type: z.enum(["domain", "address"]), value: alias });
const key = r => r.type + "/" + r.value;
const indicator = ref.extend({ id: alias, dataset: alias, event: alias });
const issue = obj({ id: alias, state: z.enum(["open", "resolved"]).nullable(), references: list(ref, 12) });
const linked = obj({ issue: alias, indicators: list(alias, 24) });
const campaign = local("cf_campaign_issue_queue",
  "Which account issues explicitly cite indicators from this dataset and event, by recorded issue state?",
  { ...account, dataset: alias, event: alias, indicators: rows(indicator, 24),
    issues: rows(issue, 24).extend(account) },
  { dataset: alias, event: alias, issuesComplete: bool, indicatorsComplete: bool, open: list(linked),
    resolved: list(linked), unknown: list(linked), noObservedIssue: list(alias) },
  ["indicators", "issues"], async o => {
    const { dataset, event, issues, indicators } = o;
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
    return { dataset, event, issuesComplete: issues.complete, indicatorsComplete: indicators.complete,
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
const routes = {
  kind: "hybrid", name: "cf_route_reference_changes", description:
  "Which routes lost a unique tunnel-side reference between two account captures? Traffic is unobserved.",
  config: obj({ accountId: tag, before: capture }),
  answer: obj({ before: time, after: time, routesComplete: bool, tunnelsComplete: bool,
    routes: list(obj({ route: alias, before: match, after: match, change: z.enum(["new_ambiguity", "lost",
      "switched", "unchanged", "pending", "route_removed", "route_added", "previously_unresolved"]) })) }),
  evidenceFields: ["before"],
  async collect({ accountId, before }, io) {
    check(before.accountId === accountId && before.at < io.now);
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
    index(before.tunnels.rows);
    index(after.tunnels.rows);
    const a = index(before.routes.rows), b = index(after.routes.rows);
    const routes = union(a.keys(), b.keys()).map(route => {
      const x = resolve(a.get(route), before), y = resolve(b.get(route), after);
      const change = x.state === "unresolved" || y.state === "unresolved" ? "pending" :
        x.state === "absent" ? "route_added" : y.state === "absent" ? "route_removed" :
        x.state !== "unique" ? "previously_unresolved" :
        y.state === "ambiguous" ? "new_ambiguity" : y.state === "lost" ? "lost" :
        x.candidates[0].side === y.candidates[0].side && x.candidates[0].tunnel === y.candidates[0].tunnel ?
          "unchanged" : "switched";
      return { route: token(route), before: x, after: y, change };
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
const monitor = local("cf_observed_interruption_time",
  "How much monitor coverage was interrupted without counting overlaps, and when are the gaps?",
  { monitor: alias, window: period, observations: obj({ monitor: alias, coverage: list(period, 64),
    interruptions: list(period, 64), interruptionsComplete: bool }) },
  { monitor: alias, window: period, gaps: list(period, 65), observedInterruptions: list(period, 128),
    coveredMinutes: z.number(), interruptedMinutes: z.number(), outsideCoverageMinutes: z.number(),
    percentOfCoverage: z.number().nullable(), interruptionsComplete: bool },
  ["observations"], async ({ monitor, window, observations: obs }, { now }) => {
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
    return { monitor, window, gaps, observedInterruptions, coveredMinutes: covered / 60,
      interruptedMinutes: interrupted / 60, outsideCoverageMinutes: (seconds(outages) - interrupted) / 60,
      percentOfCoverage: covered ? interrupted * 100 / covered : null, interruptionsComplete: obs.interruptionsComplete };
  });

const ledger = obj({ queue: alias, window: period, opening: count.nullable(), arrivals: count.nullable(),
  completions: count.nullable(), discarded: count.nullable(), closing: count.nullable() });
const throughput = local("cf_queue_balance",
  "Was work accumulating during the target period, or was available demand served? Requires independent queue totals.",
  { queue: alias, window: period, target: count.positive(), ledger },
  { ledger, target: count, shortfall: count.nullable(), growth: z.int().nullable(), residual: z.int().nullable(),
    assessment: z.enum(["unknown", "inconsistent", "accumulation", "discards", "low_demand", "target_met", "backlog"]) },
  ["ledger"], async ({ queue, window, target, ledger }, { now }) => {
    dated(window, now);
    check(queue === ledger.queue && window.start === ledger.window.start && window.end === ledger.window.end);
    const { opening, arrivals, completions, discarded, closing } = ledger;
    const shortfall = completions === null ? null : Math.max(0, target - completions);
    const growth = opening === null || closing === null ? null : closing - opening;
    const residual = [growth, arrivals, completions, discarded].includes(null) ? null :
      growth - arrivals + completions + discarded;
    const assessment = residual === null ? "unknown" : residual !== 0 ? "inconsistent" :
      growth > 0 ? "accumulation" : discarded > 0 ? "discards" :
      shortfall === 0 ? "target_met" : closing === 0 ? "low_demand" : "backlog";
    return { ledger, target, shortfall, growth, residual, assessment };
  });

const verdict = z.enum(["malicious", "clean", "inconclusive"]);
const finding = obj({ id: alias, address: alias });
const review = finding.extend({ at: time, verdict });
const messages = local("cf_message_review_queue",
  "Which message references lack a recent conclusive assessment in the authorized review history?",
  { ...account, message: alias, ttlSeconds: count.positive(),
    findings: rows(finding).extend({ ...account, message: alias }), history: rows(review, 96).extend(account) },
  { message: alias, asOf: time, ttlSeconds: count, findingsComplete: bool, historyComplete: bool,
    pending: count, references: list(obj({ address: alias, findings: list(alias), latest: list(alias, 96),
      ageSeconds: count.nullable(), verdict: verdict.nullable(),
      status: z.enum(["expired", "inconclusive", "missing", "current", "partial_history"]) })) },
  ["findings", "history"], async (o, { now }) => {
    const { findings, history, message, ttlSeconds } = o;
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
      const ageSeconds = recent.length ? now - at : null;
      return { address, findings: findings.rows.filter(r => r.address === address).map(sameId),
        latest: recent.map(sameId), ageSeconds, verdict, status: !recent.length ? "missing" :
          ageSeconds >= ttlSeconds ? "expired" : verdict === "inconclusive" ? "inconclusive" :
            history.complete ? "current" : "partial_history" };
    });
    return { message, asOf: now, ttlSeconds, findingsComplete: findings.complete, historyComplete: history.complete,
      pending: references.filter(r => r.status !== "current").length, references };
  });

const mode = z.enum(["on", "off", "default_off"]).nullable();
const groups = rows(obj({ package: alias, group: alias, mode })).extend({ zone: alias, at: time });
const packages = local("cf_package_mode_changes",
  "Which legacy WAF groups changed mode in the same zone and package between authorized captures?",
  { zone: alias, package: alias, approved: groups, current: groups },
  { zone: alias, package: alias, approvedAt: time, currentAt: time, approvedComplete: bool, currentComplete: bool,
    groups: list(obj({ group: alias, approved: mode, current: mode,
      status: z.enum(["changed", "unchanged", "approved_only", "current_only", "pending"]) }), 96) },
  ["approved", "current"], async (o, { now }) => {
    const { zone, approved, current } = o;
    dated({ start: approved.at, end: current.at }, now);
    function select(s) {
      check(s.zone === zone);
      return index(s.rows.filter(r => r.package === o.package), r => r.group);
    }
    const a = select(approved), b = select(current);
    return { zone, package: o.package, approvedAt: approved.at, currentAt: current.at,
      approvedComplete: approved.complete, currentComplete: current.complete,
      groups: union(a.keys(), b.keys()).map(group => {
        const x = a.get(group), y = b.get(group);
        return { group, approved: x?.mode ?? null, current: y?.mode ?? null,
          status: !x ? "current_only" : !y ? "approved_only" : x.mode === null || y.mode === null ?
            "pending" : x.mode === y.mode ? "unchanged" : "changed" };
      }) };
  });

const statistics = obj({ series: alias, category: alias, window: period, percent: z.number().min(0).max(100),
  counts: obj({ category: count, total: count }).optional() });
const consistency = z.enum(["unavailable", "consistent", "inconsistent"]);
function compareShare(s) {
  if (!s.counts) return "unavailable";
  const { category, total } = s.counts;
  return total > 0 && category <= total && Math.abs(100 * category / total - s.percent) <= 0.000000500001 ?
    "consistent" : "inconsistent";
}
const radar = local("cf_category_share_and_volume",
  "Did category volume increase along with its reported share for comparable periods of the same series?",
  { series: alias, category: alias, previous: statistics, current: statistics },
  { previous: statistics, current: statistics, previousCounts: consistency, currentCounts: consistency,
    changePoints: z.number(), changeOccurrences: z.int().nullable() },
  ["previous", "current"], async ({ series, category, previous, current }, { now }) => {
    for (const s of [previous, current]) {
      dated(s.window, now);
      check(series === s.series && category === s.category);
    }
    check(previous.window.end <= current.window.start &&
      previous.window.end - previous.window.start === current.window.end - current.window.start);
    const previousCounts = compareShare(previous), currentCounts = compareShare(current);
    return { previous, current, previousCounts, currentCounts,
      changePoints: Number((current.percent - previous.percent).toFixed(12)),
      changeOccurrences: previousCounts === "consistent" && currentCounts === "consistent" ?
        current.counts.category - previous.counts.category : null };
  });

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
async function inventory(io, path, schema) {
  const result = [];
  let total;
  for (let page = 1; page <= 8; page++) {
    const { result: rows, result_info: info } = await read(io, path, { page: String(page), per_page: "50" });
    check(info?.page === page && Array.isArray(rows) && info.count === rows.length &&
      Number.isSafeInteger(info.total_count) && info.total_count >= 0 && !info.cursor &&
      Number.isSafeInteger(info.per_page) && info.per_page > 0 && info.per_page <= 50);
    total ??= info.total_count;
    check(total === info.total_count && result.length === (page - 1) * info.per_page &&
      rows.length === Math.min(total - result.length, info.per_page) &&
      (info.total_pages === undefined || info.total_pages === Math.ceil(total / info.per_page) ||
        (total === 0 && info.total_pages === 1)));
    result.push(...rows.map(r => schema.parse(r)));
    if (result.length === total) return index(result);
  }
  check(false);
}

const identity = {
  name: "cf_missing_identity_references", kind: "direct",
  description: "Which applications explicitly list only the absent provider? Authentication success is unknown.",
  config: obj({ accountId: tag, providerId: uuid }),
  answer: obj({ provider: alias, present: bool, applicationCount: count, referencedBy: list(alias, 100),
    onlyReferenceMissing: list(alias, 100), referencesUnavailable: list(alias, 100),
    authentication: z.literal("unknown") }),
  async collect({ accountId, providerId }, io) {
    const path = "/client/v4/accounts/" + accountId + "/access/";
    const providers = await inventory(io, path + "identity_providers", z.object({ id: uuid }));
    const apps = await inventory(io, path + "apps", z.object({ id: uuid, allowed_idps: list(uuid, 100).optional() }));
    const present = providers.has(providerId), referencedBy = [], onlyReferenceMissing = [], referencesUnavailable = [];
    for (const { id, allowed_idps } of apps.values()) {
      if (allowed_idps === undefined) referencesUnavailable.push(token(id));
      else if (allowed_idps.includes(providerId)) {
        referencedBy.push(token(id));
        if (!present && new Set(allowed_idps).size === 1) onlyReferenceMissing.push(token(id));
      }
    }
    return { provider: token(providerId), present, applicationCount: apps.size, referencedBy,
      onlyReferenceMissing, referencesUnavailable, authentication: "unknown" };
  },
};

const requirement = z.enum(["met", "deviation", "pending"]);
const dlp = {
  name: "cf_profile_requirement_review", kind: "hybrid",
  description: "Which approved enabled-entry, validation and rule-reference requirements lack evidence? Configuration only.",
  config: obj({ accountId: tag, profileId: uuid, version: alias,
    approved: obj({ accountId: tag, profileId: uuid, version: alias,
      entries: list(obj({ id: uuid, requireValidation: bool }), 24), rules: list(uuid, 24) }),
    references: rows(obj({ id: uuid, referencesProfile: bool.nullable() }), 64)
      .extend({ accountId: tag, profileId: uuid, at: time }) }),
  evidenceFields: ["approved", "references"],
  answer: obj({ version: alias, profile: alias, referenceTime: time, referencesComplete: bool,
    entries: list(obj({ entry: alias, enabled: bool.nullable(), validationRequired: bool,
      luhnReported: bool.nullable(), status: requirement })), rules: list(obj({ rule: alias, status: requirement })) }),
  async collect({ accountId, profileId, version, approved, references }, io) {
    for (const s of [approved, references]) check(s.accountId === accountId && s.profileId === profileId);
    check(approved.version === version && approved.entries.length + approved.rules.length > 0 && references.at <= io.now);
    index(approved.entries);
    index(approved.rules, id => id);
    const rules = index(references.rows);
    const profile = await detail(io, "/client/v4/accounts/" + accountId + "/dlp/profiles/" + profileId);
    check(profile.id === profileId);
    const actual = index(list(z.object({ id: uuid, enabled: bool.optional(), profile_id: uuid.nullish(),
      pattern: z.object({ validation: z.string().nullish() }).optional() }), 256).parse(profile.entries));
    for (const row of actual.values()) check(row.profile_id == null || row.profile_id === profileId);
    return { profile: token(profileId), version, referenceTime: references.at, referencesComplete: references.complete,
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
        const value = row ? row.referencesProfile : references.complete ? false : null;
        return { rule: token(id), status: value === null ? "pending" : value ? "met" : "deviation" };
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
const waf = {
  name: "cf_custom_rule_changes", kind: "direct",
  description: "Which custom rules changed enabled state, action or position since the approved version? Traffic effects unknown.",
  config: obj({ accountId: tag, zoneId: tag, rulesetId: tag, approvedVersion: version }),
  answer: obj({ ruleset: alias, approvedVersion: version, currentVersion: version,
    rules: list(obj({ rule: alias, approved: state.nullable(), current: state.nullable(),
      enabled: comparison, action: comparison, position: comparison }), 64) }),
  async collect({ accountId, zoneId, rulesetId, approvedVersion }, io) {
    const path = "/client/v4/zones/" + zoneId;
    const zone = await detail(io, path);
    check(zone.id === zoneId && zone.account?.id === accountId);
    async function load(suffix) {
      const r = await detail(io, path + "/rulesets/" + rulesetId + suffix);
      check(r.id === rulesetId && r.phase === "http_request_firewall_custom" && r.kind === "zone");
      const rules = list(z.object({ id: tag, enabled: bool.optional(), action: z.string().min(1).optional() }), 64)
        .parse(r.rules);
      const records = index(rules.map((row, i) => ({ id: row.id, state: {
        enabled: row.enabled ?? null, action: action.safeParse(row.action).data ?? null, position: i + 1 } })));
      return { records, version: version.parse(r.version) };
    }
    const a = await load("/versions/" + approvedVersion);
    check(a.version === approvedVersion);
    const b = await load("");
    check(Number(b.version) >= Number(a.version));
    return { ruleset: token(rulesetId), approvedVersion, currentVersion: b.version,
      rules: union(a.records.keys(), b.records.keys()).map(id => {
        const approved = a.records.get(id)?.state ?? null, current = b.records.get(id)?.state ?? null;
        if (a.version === b.version) check(JSON.stringify(approved) === JSON.stringify(current));
        return { rule: token(id), approved, current, enabled: compare(approved, current, "enabled"),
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
