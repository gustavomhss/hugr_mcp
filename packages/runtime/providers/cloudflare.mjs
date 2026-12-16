import { z } from "zod";
import { advancePosture, posturePrefix } from "@hugr/cloudflare/decision/device_posture_triage";
import { isIP } from "node:net";

const tag = z.string().regex(/^[a-f0-9]{32}$/);
const uuid = z.string().regex(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
const ref = z.union([tag, uuid]);
const alias = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,23}$/);
const time = z.int().min(0).max(4102444799);
const coverage = z.enum(["complete", "partial"]);
const account = { accountId: tag };
const base = o => "/client/v4/accounts/" + o.accountId;
const iso = t => new Date(t * 1000).toISOString();
function check(ok) {
  if (!ok) throw Error("Invalid or incomplete Cloudflare evidence");
}
function seconds(value) {
  const date = z.iso.datetime({ offset: true }).parse(value);
  return time.parse(Math.floor(Date.parse(date) / 1000));
}
function unique(rows, key) {
  return new Set(rows.map(r => r[key])).size === rows.length;
}
async function read(io, path, query) {
  const { body } = await io.get(path, query);
  check(body?.success === true && Array.isArray(body.errors) && !body.errors.length && body.result != null);
  return body;
}
// Offset endpoints must account for the whole selection. Never infer a last page from a short array.
async function pages(io, path, query, maxPages) {
  const rows = [];
  let total;
  for (let page = 1; page <= maxPages; page++) {
    const { result, result_info: info } = await read(io, path, { ...query, page: String(page), per_page: "50" });
    check(Array.isArray(result) && info?.page === page && info.count === result.length &&
      Number.isSafeInteger(info.per_page) && info.per_page > 0 && info.per_page <= 50 &&
      Number.isSafeInteger(info.total_count) && info.total_count >= 0 && !info.cursor);
    total ??= info.total_count;
    check(total === info.total_count && rows.length === (page - 1) * info.per_page &&
      result.length === Math.min(info.per_page, total - rows.length) &&
      (info.total_pages === undefined || info.total_pages === Math.ceil(total / info.per_page) ||
       (total === 0 && info.total_pages === 1)));
    rows.push(...result);
    if (rows.length === total) return rows;
  }
  check(false);
}

const host = z.string().max(254).regex(/^(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)*[a-z0-9_-]{1,63}\.?$/i)
  .transform(s => s.toLowerCase().replace(/\.$/, ""));
function canonical(type, value) {
  if (type === "CNAME") return host.parse(value);
  check(isIP(value) === (type === "AAAA" ? 6 : 4) && !value.includes("%"));
  return type === "AAAA" ? new URL("http://[" + value + "]/").hostname : value;
}
const dnsRow = z.strictObject({ name: host, type: z.enum(["A", "AAAA", "CNAME"]),
  value: z.string().min(1).max(254), proxied: z.boolean().optional() });
const relativeRow = dnsRow.extend({ name: z.union([z.literal("@"),
  z.string().refine(s => !s.endsWith(".")).pipe(host)]) });
const dns = {
  config: z.strictObject({ ...account, zoneId: z.union([tag, z.strictObject({ name: host })]), zone: alias, plan: alias,
    desired: z.union([z.array(dnsRow.extend({ owner: alias, target: alias })).min(1).max(24),
      z.strictObject({ generateAliases: z.literal(true), rows: z.array(dnsRow).min(1).max(24) }),
      z.strictObject({ relative: z.array(relativeRow).min(1).max(24) })]) }),
  scope: ({ zone, plan }) => ({ zone, plan }),
  async collect(o, io) {
    let zoneId = o.zoneId;
    if (typeof zoneId !== "string") {
      const matches = await pages(io, "/client/v4/zones", { "account.id": o.accountId, name: zoneId.name }, 1);
      check(matches.length === 1 && matches[0].account?.id === o.accountId && host.parse(matches[0].name) === zoneId.name);
      zoneId = tag.parse(matches[0].id);
    }
    const path = "/client/v4/zones/" + zoneId;
    const { result } = await read(io, path);
    check(result.id === zoneId && result.account?.id === o.accountId);
    const zoneName = host.parse(result.name);
    if (typeof o.zoneId !== "string") check(zoneName === o.zoneId.name);
    const desired = [], rows = [], owners = new Map(), targets = new Map(), ids = new Set();
    const keys = new Map();
    const plan = o.desired.relative?.map(d => ({ ...d,
      name: d.name === "@" ? zoneName : host.parse(d.name + "." + zoneName) })) ?? o.desired.rows ?? o.desired;
    for (const d of plan) {
      check(d.name === zoneName || d.name.endsWith("." + zoneName));
      const value = d.type + "/" + canonical(d.type, d.value);
      const owner = d.owner?.toLowerCase() ?? owners.get(d.name) ?? "owner" + (owners.size + 1);
      const target = d.target?.toLowerCase() ?? targets.get(value) ?? "target" + (targets.size + 1);
      for (const [map, raw, label] of [[owners, d.name, owner], [targets, value, target]]) {
        check(map.has(raw) ? map.get(raw) === label : ![...map.values()].includes(label));
        map.set(raw, label);
      }
      keys.set(d.name + "/" + d.type, { name: d.name, type: d.type, owner });
      desired.push({ owner, type: d.type, target, ...(d.proxied === undefined ? {} : { proxied: d.proxied }) });
    }
    for (const { name, type, owner } of keys.values()) {
      for (const r of await pages(io, path + "/dns_records", { "name.exact": name, type }, 1)) {
        check(host.parse(r.name) === name && r.type === type && !ids.has(tag.parse(r.id)) && rows.length < 48);
        ids.add(r.id);
        const key = type + "/" + canonical(type, r.content);
        if (!targets.has(key)) targets.set(key, "_extra" + (targets.size + 1));
        const target = targets.get(key);
        const compare = desired.some(d => d.owner === owner && d.type === type && d.target === target && d.proxied !== undefined);
        rows.push({ owner, type, id: "record" + ids.size, target,
          ...(compare ? { proxied: z.boolean().nullish().parse(r.proxied) ?? null } : {}) });
      }
    }
    return { zone: o.zone, plan: o.plan, desired, records: { coverage: "complete", rows } };
  },
};

const target = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("kv"), id: tag }), z.strictObject({ kind: z.literal("d1"), id: uuid }),
]);
const workerScope = z.strictObject({ ...account, account: alias, script: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,62}$/),
  worker: alias, versionId: z.union([uuid, z.literal("latest")]), version: alias, environment: alias });
const worker = {
  config: z.union([
    workerScope.extend({ approvalsComplete: z.boolean(),
      approvals: z.array(z.strictObject({ name: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/), target })).max(16) }),
    workerScope.extend({ approvals: z.literal("unavailable") }),
  ]),
  scope: ({ worker, version, environment }) => ({ worker, version, environment }),
  async collect(o, io) {
    const versions = base(o) + "/workers/scripts/" + o.script + "/versions";
    let versionId = o.versionId;
    if (versionId === "latest") {
      const { result, result_info: info } = await read(io, versions, { page: "1", per_page: "1" });
      check(Array.isArray(result.items) && result.items.length === 1);
      if (info !== undefined) {
        check(info?.page === 1 && info.count === 1 && info.per_page === 1 && !info.cursor);
        // With one item per page, both totals describe the same positive count.
        for (const total of [info.total_count, info.total_pages]) {
          check(total === undefined || (Number.isSafeInteger(total) && total > 0));
        }
        check(info.total_count === undefined || info.total_pages === undefined || info.total_count === info.total_pages);
      }
      versionId = uuid.parse(result.items[0].id);
    }
    const { result } = await read(io, versions + "/" + versionId);
    check(result.id === versionId && Array.isArray(result.resources?.bindings));
    const names = new Map(), targets = new Map(), manifest = [], lookups = [], pending = new Map();
    function project(name, { kind, id }) {
      if (!names.has(name)) names.set(name, "binding" + (names.size + 1));
      if (!targets.has(id)) targets.set(id, "target" + (targets.size + 1));
      return { name: names.get(name), target: { kind, id: targets.get(id) } };
    }
    const approvals = o.approvals === "unavailable" ? [] : o.approvals.map(b => project(b.name, b.target));
    for (const b of result.resources.bindings) {
      check(typeof b.type === "string" && !!b.type);
      if (!["d1", "kv_namespace"].includes(b.type)) continue;
      check(typeof b.name === "string" && !!b.name && manifest.length < 16);
      const d1 = b.type === "d1";
      if (d1 && b.id && b.database_id) check(b.id === b.database_id);
      const t = target.parse(d1 ? { kind: "d1", id: b.database_id ?? b.id } : { kind: "kv", id: b.namespace_id });
      const binding = project(b.name, t);
      manifest.push(binding);
      pending.set(t.id, binding.target);
    }
    for (const [id, requested] of pending) {
      const d1 = requested.kind === "d1";
      const path = d1 ? "/d1/database/" : "/storage/kv/namespaces/";
      let lookup;
      try {
        lookup = await read(io, base(o) + path + id);
      } catch (error) {
        if (io.signal?.aborted || error?.name === "AbortError") throw error;
        lookups.push({ requested, outcome: "unknown", returned: null });
        continue;
      }
      // A successful response with another identity still violates scope.
      check((d1 ? lookup.result.uuid : lookup.result.id) === id);
      lookups.push({ requested, outcome: "found", returned: requested });
    }
    return { worker: o.worker, version: o.version, environment: o.environment, account: o.account, manifest, approvals, lookups,
      manifestComplete: true, approvalsComplete: o.approvalsComplete ?? false, lookupsComplete: lookups.every(l => l.outcome === "found") };
  },
};

function auditWindow(o, now) {
  return o.lastSeconds === undefined ? { start: o.start, end: o.end }
    : { start: time.parse(now - o.lastSeconds), end: time.parse(now) };
}
const audit = {
  evidenceFields: ["history"],
  config: z.union([z.strictObject({ ...account, account: alias, start: time, end: time,
    history: z.union([z.literal("unavailable"), z.strictObject({ coverage, start: time, end: time,
      links: z.array(z.strictObject({ id: alias, actorId: ref, kind: z.enum(["token", "member"]),
        start: time, end: time.nullable() })).max(72) })]) }),
    z.strictObject({ ...account, account: alias, lastSeconds: z.int().min(1).max(86400),
      history: z.literal("unavailable") })]),
  scope: (o, now) => ({ account: o.account, ...auditWindow(o, now) }),
  async collect(o, io) {
    const { start, end } = auditWindow(o, io.now);
    check(start < end && end <= io.now);
    const events = [], actors = new Map(), ids = new Set(), cursors = new Set();
    function actor(id) {
      if (!actors.has(id)) actors.set(id, "actor" + (actors.size + 1));
      return actors.get(id);
    }
    const history = o.history === "unavailable" ? { coverage: "unavailable", start, end, links: [] } : o.history;
    const links = history.links.map(({ actorId, ...link }) => ({ ...link, actor: actor(actorId) }));
    const query = { since: iso(start - 1), before: iso(end), limit: "50" };
    for (;;) {
      const { result, result_info: info } = await read(io, base(o) + "/logs/audit", query);
      // Audit v2 declares a string count, but its official example uses a number.
      check(Array.isArray(result) && result.length <= 50 &&
        (info?.count === result.length || info?.count === String(result.length)));
      for (const r of result) {
        check(r.account?.id === o.accountId && !ids.has(ref.parse(r.id)));
        ids.add(r.id);
        const at = seconds(r.action?.time);
        if (at < start || at >= end) continue;
        check(events.length < 48);
        const a = r.actor;
        const token = ["api_token", "oauth"].includes(a?.context);
        const raw = token ? a.token_id : a?.type === "user" && ["dash", "api_key"].includes(a.context) ? a.id : null;
        const known = ref.safeParse(raw).success;
        events.push({ id: "event" + ids.size, at, actor: known ? actor(raw) : null,
          kind: known ? (token ? "token" : "member") : null });
      }
      if (info.cursor == null || info.cursor === "") break;
      check(typeof info.cursor === "string" && info.cursor.length <= 4096 &&
        !cursors.has(info.cursor) && cursors.size < 7);
      cursors.add(info.cursor);
      query.cursor = info.cursor;
    }
    return { account: o.account, audit: { coverage: "complete", start, end, events }, history: { ...history, links } };
  },
};

async function fleetDevices(o, io) {
  if (Array.isArray(o.devices)) return o.devices;
  const rows = await pages(io, base(o) + "/dex/fleet-status/devices",
    { from: iso(o.start), to: iso(o.end + 60), source: "raw" }, 4);
  // Raw telemetry can repeat an identity. A rename or shared label is ambiguous.
  const names = new Map(), ids = new Map();
  for (const row of rows) {
    const id = uuid.parse(row.deviceId);
    if (!o.devices.byName.some(d => d.name === row.deviceName)) continue;
    check(!names.has(row.deviceName) || names.get(row.deviceName) === id);
    names.set(row.deviceName, id);
    ids.set(id, row.deviceName);
  }
  check(names.size === o.devices.byName.length && ids.size === names.size &&
    rows.every(r => !ids.has(r.deviceId) || ids.get(r.deviceId) === r.deviceName));
  return o.devices.byName.map(d => ({ id: names.get(d.name), site: d.site }));
}
const fleetScope = z.strictObject({ ...account, fleet: alias,
  devices: z.union([z.array(z.strictObject({ id: uuid, site: alias })).min(1).max(24),
    z.strictObject({ byName: z.array(z.strictObject({ name: z.string().min(1).max(255), site: alias })).min(1).max(20) })]) });
function fleetWindow(o, now) {
  if (o.minutesApart === undefined) return { start: o.start, end: o.end };
  const end = time.parse(Math.floor(now / 60) * 60 - 60);
  return { start: time.parse(end - 60 * o.minutesApart), end };
}
const fleet = {
  config: z.union([fleetScope.extend({ start: time, end: time }),
    fleetScope.extend({ minutesApart: z.int().min(1).max(1440) })])
    .refine(o => unique(o.devices.byName ?? o.devices, o.devices.byName ? "name" : "id") &&
      new Set((o.devices.byName ?? o.devices).map(d => d.site)).size <= 8),
  scope: (o, now) => ({ fleet: o.fleet, ...fleetWindow(o, now) }),
  async collect(o, io) {
    const { start, end } = fleetWindow(o, io.now);
    check(start < end && end + 60 <= io.now && !(start % 60 || end % 60) && end - start <= 86400);
    const devices = await fleetDevices({ ...o, start, end }, io);
    const sites = [...new Set(devices.map(d => d.site))];
    const samples = sites.flatMap(site => Array.from({ length: (end - start) / 60 + 1 }, (_, i) =>
      ({ site, at: start + i * 60, coverage: "complete", connected: [], disconnected: [] })));
    for (const [i, d] of devices.entries()) {
      const { result } = await read(io, base(o) + "/dex/devices/" + d.id + "/fleet-status/over-time",
        { from: iso(start), to: iso(end + 60), interval: "minute" });
      const status = result.over_time?.status;
      check(Array.isArray(status) && status.length <= 1442);
      const values = new Map();
      for (const { timestamp, value } of status) {
        const at = seconds(timestamp.replace(" ", "T").replace(/\+00$/, "Z"));
        check(!values.has(at) && typeof value === "string");
        values.set(at, value.toLowerCase());
      }
      for (const sample of samples.filter(s => s.site === d.site)) {
        const state = values.get(sample.at);
        if (state === "connected" || state === "disconnected") sample[state].push("device" + (i + 1));
        else sample.coverage = "partial";
      }
    }
    const rows = [];
    for (const r of await pages(io, base(o) + "/dex/warp-change-events", { from: iso(start - 1), to: iso(end + 1) }, 8)) {
      // Toggle events carry the account directly. Configuration switches
      // carry a pair of account references and must stay inside the same scope.
      if (r.from !== undefined || r.to !== undefined) {
        check(r.account_tag === undefined && r.toggle === undefined &&
          r.from?.account_tag === o.accountId && r.to?.account_tag === o.accountId);
      } else check(r.account_tag === o.accountId && ["on", "off"].includes(r.toggle));
      const id = uuid.parse(r.device_id);
      const device = devices.find(d => d.id === id);
      if (!device) continue;
      const at = seconds(r.timestamp);
      if (at >= start && at <= end) {
        check(rows.length < 32);
        rows.push({ id: "change" + (rows.length + 1), site: device.site, at });
      }
    }
    return { fleet: o.fleet, sites, samples, events: { coverage: "complete", rows } };
  },
};

const reading = z.strictObject({ version: alias, passed: z.boolean().nullable(), at: time });
const batch = z.strictObject({ ruleId: uuid, coverage,
  rows: z.array(reading.extend({ deviceId: uuid })).max(256) });
// Only the independent evaluation producer can attest one version across the batch.
const snapshotBatch = z.union([batch, batch.extend({ sharedVersion: alias,
  rows: z.array(reading.omit({ version: true }).extend({ deviceId: uuid })).max(256) })]);
const rosterConfig = z.strictObject({ ...account, group: alias, rule: alias, ruleId: uuid, through: time,
  rosterCoverage: coverage, devices: z.array(z.strictObject({ deviceId: uuid, device: alias })).min(1).max(31) });
const storedPosture = z.strictObject({ through: time, coverage,
  prefixes: z.array(posturePrefix).max(31).optional(),
  rows: z.array(reading.extend({ device: alias })).max(124) });

// Keep the two newest distinct evaluation times per device and two witnesses
// per conflicting time. Device IDs and raw Logpush fields never enter the cache.
function accumulatePosture(o, history, current) {
  const { after, coverage } = o.evaluations;
  const previous = history.previous && storedPosture.parse(history.previous.value);
  const devices = o.devices.map(d => d.device);
  let candidates = current, priorPrefixes = [];
  if (previous) {
    check(previous.through <= history.previous.at && previous.through <= o.through &&
      previous.rows.every(r => devices.includes(r.device) && r.at <= previous.through));
    if (previous.prefixes) check(unique(previous.prefixes, "device") && previous.prefixes.every(p =>
      p.rule === o.rule && previous.coverage === "complete" &&
      previous.rows.some(r => r.device === p.device) &&
      previous.rows.every(r => r.device !== p.device || r.at > p.at)));
    // A complete overlapping batch cannot silently retract a known evaluation.
    if (coverage === "complete") check(previous.rows.every(r =>
      r.at <= after || current.some(c => c.device === r.device && c.at === r.at)));
    // A gap or partial batch breaks the chain. Retain overlapping witnesses
    // even after an incomplete read so a later disagreement remains visible.
    const contiguous = coverage === "complete" && previous.coverage === "complete" && after <= previous.through;
    // A complete overlap reaching into the compacted prefix rebuilds from that batch.
    if (contiguous) priorPrefixes = (previous.prefixes ?? []).filter(p => p.at <= after);
    candidates = previous.rows.filter(r => contiguous || r.at > after).concat(current);
  }
  const rows = [], prefixes = [];
  let complete = coverage === "complete";
  for (const device of devices) {
    const observations = candidates.filter(r => r.device === device);
    const times = [...new Set(observations.map(r => r.at))].sort((a, b) => b - a).slice(0, 2);
    if (times.length < 2) complete = false;
    else if (coverage === "complete") {
      const prefix = advancePosture(device, o.rule, observations.filter(r => r.at < times[1]),
        priorPrefixes.find(p => p.device === device));
      if (prefix) prefixes.push(prefix);
    }
    for (const at of times) {
      const matches = observations.filter(r => r.at === at);
      const first = matches[0];
      rows.push(first);
      const conflict = matches.find(r => r.version !== first.version || r.passed !== first.passed);
      if (conflict) rows.push(conflict);
    }
  }
  const retained = { rows, ...(prefixes.length ? { prefixes } : {}) };
  history.save({ through: o.through, coverage, ...retained });
  return { coverage: complete ? "complete" : "partial", ...retained };
}

const posture = {
  evidenceFields: ["through", "rosterCoverage", "evaluations"],
  historyKey: o => o.evaluationHistory === "incremental" ? {
    accountId: o.accountId, group: o.group, rule: o.rule, ruleId: o.ruleId,
    devices: [...o.devices].sort((a, b) => a.deviceId < b.deviceId ? -1 : 1),
  } : null,
  config: z.union([
    rosterConfig.extend({ evaluations: snapshotBatch }),
    rosterConfig.extend({ devices: z.literal("account_physical_devices"), evaluations: snapshotBatch }),
    rosterConfig.extend({ evaluationHistory: z.literal("incremental"),
      evaluations: batch.extend({ after: time }) }),
  ]).refine(o => o.evaluations.ruleId === o.ruleId &&
    (typeof o.devices === "string" || (unique(o.devices, "deviceId") && unique(o.devices, "device"))) &&
    (!o.evaluationHistory || (o.evaluations.after < o.through &&
      o.evaluations.rows.every(row => row.at > o.evaluations.after && row.at <= o.through)))),
  scope: ({ group, rule }) => ({ group, rule }),
  async collect(o, io) {
    check(o.through <= io.now && (!o.evaluationHistory || io.history));
    const rule = await read(io, base(o) + "/devices/posture/" + o.ruleId);
    check(rule.result.id === o.ruleId);
    const roster = new Map();
    if (o.devices === "account_physical_devices") {
      const { result, result_info: info } = await read(io, base(o) + "/devices/physical-devices", { per_page: "32" });
      check(Array.isArray(result) && result.length > 0 && result.length <= 31 && info?.count === result.length &&
        info.per_page === 32 && info.cursor === "" &&
        (info.total_count == null || info.total_count === result.length) && unique(result, "id"));
      for (const id of result.map(r => uuid.parse(r.id)).sort()) roster.set(id, "device" + (roster.size + 1));
    } else for (const { deviceId, device } of o.devices) {
      const { result } = await read(io, base(o) + "/devices/physical-devices/" + deviceId);
      check(result.id === deviceId);
      roster.set(result.id, device);
    }
    const rows = o.evaluations.rows.map(({ deviceId, ...row }) => {
      check(roster.has(deviceId) && row.at <= o.through);
      return { device: roster.get(deviceId), ...row, version: row.version ?? o.evaluations.sharedVersion };
    });
    const observations = o.evaluationHistory ? accumulatePosture(o, io.history, rows)
      : { coverage: o.evaluations.coverage, rows };
    return { group: o.group, through: o.through, devices: [...roster.values()],
      rosterCoverage: o.rosterCoverage, evaluations: {
        coverage: observations.coverage,
        ...(observations.prefixes ? { prefixes: observations.prefixes } : {}),
        rows: observations.rows.map(({ device, ...r }) => ({ device, rule: o.rule, ...r })) } };
  },
};

const receipt = z.strictObject({ id: alias, destination: alias, at: time });
const link = z.strictObject({ historyId: ref, trigger: alias });
const trigger = z.strictObject({ id: alias, at: time, destinations: z.array(alias).min(1).max(4) });
const alertConfig = z.strictObject({ ...account, account: alias, policy: alias, policyId: ref,
  start: time, end: time, through: time, deadlineSeconds: z.int().min(0).max(31536000).optional(),
  triggers: z.strictObject({ coverage, rows: z.array(trigger).max(8) }),
  destinations: z.array(z.strictObject({ alias, mechanism: z.string().min(1).max(512),
    type: z.string().regex(/^[a-z_]{1,32}$/) })).min(1).max(32),
});
const alerts = {
  evidenceFields: ["triggers", "links", "receipts"],
  config: z.union([
    alertConfig.extend({ links: z.array(link.extend({ attempt: alias })).max(32),
      receipts: z.strictObject({ coverage, rows: z.array(receipt.extend({ attempt: alias })).max(48) }) }),
    alertConfig.extend({ useHistoryIds: z.literal(true), links: z.array(link).max(32),
      receipts: z.strictObject({ coverage, rows: z.array(receipt.extend({ historyId: ref })).max(48) }) }),
    alertConfig.extend({ triggers: z.strictObject({ coverage,
      rows: z.array(trigger.extend({ historyIds: z.array(ref).max(32) })).max(8) }),
      receipts: z.literal("unavailable") }).transform(o => ({
        ...o, useHistoryIds: true,
        triggers: { coverage: o.triggers.coverage, rows: o.triggers.rows.map(({ id, at, destinations }) => ({ id, at, destinations })) },
        links: o.triggers.rows.flatMap(t => t.historyIds.map(historyId => ({ historyId, trigger: t.id }))),
        receipts: { coverage: "partial", rows: [] },
      })),
  ]).refine(o => unique(o.destinations, "alias") && o.links.length <= 32 && unique(o.links, "historyId") &&
    (o.useHistoryIds || unique(o.links, "attempt"))),
  scope: ({ policy, start, end }) => ({ policy, start, end }),
  async collect(o, io) {
    check(o.start <= o.end && o.end <= o.through && o.through <= io.now);
    if (o.useHistoryIds) {
      const attempts = new Map();
      const attempt = id => {
        if (!attempts.has(id)) attempts.set(id, "attempt" + (attempts.size + 1));
        return attempts.get(id);
      };
      o = { ...o, links: o.links.map(l => ({ ...l, attempt: attempt(l.historyId) })),
        receipts: { ...o.receipts, rows: o.receipts.rows.map(({ historyId, ...r }) => ({ ...r, attempt: attempt(historyId) })) } };
    }
    const triggers = { coverage: o.triggers.coverage, rows: o.triggers.rows.map(r => {
      check(r.at >= o.start && r.at <= o.end && r.destinations.every(d => o.destinations.some(t => t.alias === d)));
      return { ...r, policy: o.policy };
    }) };
    const rows = [], ids = new Set();
    let complete = o.start >= io.now - 30 * 86400;
    const history = await pages(io, base(o) + "/alerting/v3/history", { since: iso(o.start - 1), before: iso(o.through + 1) }, 8);
    for (const r of history) {
      if (ref.parse(r.policy_id) !== o.policyId) continue;
      const at = seconds(r.sent);
      if (at < o.start || at > o.through) continue;
      check(!ids.has(ref.parse(r.id)));
      ids.add(r.id);
      const link = o.links.find(l => l.historyId === r.id);
      const matches = o.destinations.filter(d => d.type === r.mechanism_type && d.mechanism === r.mechanism);
      if (!link || matches.length !== 1 || !triggers.rows.some(t => t.id === link.trigger)) {
        complete = false;
        continue;
      }
      rows.push({ id: link.attempt, trigger: link.trigger, at, destination: matches[0].alias });
    }
    if (rows.length !== o.links.length || o.receipts.rows.some(r => !rows.some(a => a.id === r.attempt))) complete = false;
    return { account: o.account, through: o.through, triggers, receipts: o.receipts,
      ...(o.deadlineSeconds === undefined ? {} : { deadlineSeconds: o.deadlineSeconds }),
      attempts: { coverage: complete ? "complete" : "partial", rows } };
  },
};

export const collectors = {
  "cloudflare/account_security_investigation": audit,
  "cloudflare/connectivity_investigation": fleet,
  "cloudflare/device_posture_triage": posture,
  "cloudflare/dns_incident_triage": dns,
  "cloudflare/sre_alert_investigation": alerts,
  "cloudflare/worker_dependency_diagnosis": worker,
};
