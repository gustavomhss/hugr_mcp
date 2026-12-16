import { createHash } from "node:crypto";
import { isIPv4 } from "node:net";
import { z } from "zod";

const ref = z.string().regex(/^[a-z]{20}$/);
const alias = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const time = z.int().min(0).max(4102444799);
const amount = z.int().nonnegative();
const coverage = z.enum(["complete", "partial"]);
const uniqueBy = key => rows => new Set(rows.map(key)).size === rows.length;
const check = condition => {
  if (!condition) throw Error("Supabase evidence incomplete or inconsistent");
};

// Only static host options select targets. These reads have no pagination.
function checkedResponse({ body, headers }, schema) {
  check(!["link", "content-range", "x-next-page", "x-next-cursor"].some(h => headers.has(h)));
  check(!body?.has_more && !body?.next_cursor && !body?.next && !body?.truncated && !body?.error);
  const parsed = schema.safeParse(body);
  check(parsed.success);
  return parsed.data;
}

async function read(io, project, suffix, schema) {
  return checkedResponse(await io.get("/v1/projects/" + project + suffix, {}), schema);
}

const optionalApi = { kind: "local", kinds: ["local", "hybrid"], kindFor: o => o.source ? "hybrid" : "local" };
async function metadata(io, project, query, key, schema) {
  const response = await io.supabaseRead(project, query, [key]);
  const [{ observation }] = checkedResponse(response, z.tuple([z.strictObject({ observation: schema })]));
  // Statement time may be later than the request start, within the read timeout.
  check(Math.abs(observation.at - io.now) <= 15);
  return observation;
}

const digest = z.string().regex(/^[0-9a-f]{64}$/);
const inputs = ["revision", "dependenciesSha256", "parametersSha256"];
export const buildManifest = z.strictObject({
  ref, fn: alias, run: alias, revision: z.string().regex(/^[a-f0-9]{40}([a-f0-9]{24})?$/).nullable(),
  dependenciesSha256: digest.nullable(), parametersSha256: digest.nullable(),
  bytes: amount, artifactSha256: digest.nullable(), coverage, extractedSha256: digest.optional(),
  files: z.array(z.strictObject({ file: alias, sha256: digest.nullable() })).max(64).refine(uniqueBy(f => f.file)),
});
// Remove identical file pairs first. A digest group can have many possible
// alias pairings, so retain both sides instead of inventing a rename.
function comparePayloads(files, a, b) {
  const groups = new Map();
  for (const [index, { file, result }] of files.entries()) {
    if (result === "same") continue;
    for (const [name, hash] of [["first", a.get(file)], ["second", b.get(file)]]) {
      if (!hash) continue;
      if (!groups.has(hash)) groups.set(hash, { first: [], second: [] });
      groups.get(hash)[name].push(index);
    }
  }
  const changes = [...groups.values()];
  const lost = changes.reduce((n, g) => n + Math.max(0, g.first.length - g.second.length), 0);
  const gained = changes.reduce((n, g) => n + Math.max(0, g.second.length - g.first.length), 0);
  return { result: gained || lost ? "payload_changed" : changes.length ? "alias_redistribution" : "unchanged",
    gained, lost, changes };
}
const ezbr = {
  ref, fn: alias, source: z.literal("deployed_ezbr"), functionId: identifier, slug: identifier,
  second: buildManifest.extend({ version: amount.min(1), artifactSha256: digest.nullish() }),
};
const deployed = z.object({
  id: identifier, slug: identifier, name: z.string().min(1), status: z.literal("ACTIVE"),
  version: amount.min(1), ezbr_sha256: digest, created_at: amount, updated_at: amount,
});
const build = {
  name: "supabase_compare_edge_builds", ...optionalApi, evidenceFields: ["first", "second"],
  description: "Which files differ across two CI builds of one Edge Function? Repeatability requires matching build inputs.",
  historyKey: o => o.rolling ? { ref: o.ref, fn: o.fn,
    ...(o.source && { source: o.source, functionId: o.functionId, slug: o.slug }) } : null,
  config: z.union([
    z.strictObject({ ref, fn: alias, first: buildManifest, second: buildManifest }),
    z.strictObject({ ref, fn: alias, rolling: z.literal(true), second: buildManifest }),
    z.strictObject({ ...ezbr, first: buildManifest }),
    z.strictObject({ ...ezbr, rolling: z.literal(true) }),
  ]),
  answer: z.strictObject({
    fn: alias, runs: z.tuple([alias, alias]), bytes: z.tuple([amount, amount]),
    coverage: z.tuple([coverage, coverage]), differingInputs: z.array(z.enum(inputs)).max(3),
    unknownInputs: z.array(z.enum(inputs)).max(3),
    artifactHash: z.enum(["equal", "different", "unknown"]),
    extractedContent: z.enum(["equal", "different", "unknown", "conflicting_evidence"]),
    differenceOrigin: z.enum(["packaging_only", "content_changed", "undetermined"]),
    repeatability: z.enum(["identical", "different", "inconclusive", "conflicting_evidence"]),
    payloads: z.strictObject({
      result: z.enum(["payload_changed", "alias_redistribution", "unchanged"]),
      gained: amount.max(64), lost: amount.max(64),
      changes: z.array(z.strictObject({
        first: z.array(amount.max(127)).max(64), second: z.array(amount.max(127)).max(64),
      })).max(128),
    }).nullable().optional(),
    files: z.array(z.strictObject({ file: alias, result: z.enum([
      "changed", "same", "added", "removed", "missing_first", "missing_second", "missing_hash",
    ]) })).max(128),
  }),
  async collect({ ref, fn, first, second, rolling, source, functionId, slug }, io) {
    if (source) {
      check(second.ref === ref && second.fn === fn &&
        (rolling || (first.ref === ref && first.fn === fn && first.run !== second.run)));
      const row = await read(io, ref, "/functions/" + slug, deployed);
      check(row.id === functionId && row.slug === slug && row.version === second.version &&
        row.created_at <= row.updated_at && row.updated_at < (io.now + 1) * 1000 &&
        (second.artifactSha256 == null || second.artifactSha256 === row.ezbr_sha256));
      second = { ...second, artifactSha256: row.ezbr_sha256 };
    }
    if (rolling) {
      check(io.history && second.ref === ref && second.fn === fn);
      const prior = io.history.previous;
      if (!prior) {
        io.history.save(second);
        return io.history.bootstrap();
      }
      if (source) {
        first = buildManifest.extend({ version: amount.min(1), artifactSha256: digest }).parse(prior.value);
        check(first.version < second.version);
      } else first = buildManifest.parse(prior.value);
    }
    check([first, second].every(m => m.ref === ref && m.fn === fn) && first.run !== second.run);
    if (rolling) io.history.save(second);
    const unknownInputs = inputs.filter(k => first[k] === null || second[k] === null);
    const differingInputs = inputs.filter(k => !unknownInputs.includes(k) && first[k] !== second[k]);
    const [a, b] = [first, second].map(m => new Map(m.files.map(f => [f.file, f.sha256])));
    const files = [...new Set([...a.keys(), ...b.keys()])].sort().map(file => {
      const result = !a.has(file) ? (first.coverage === "complete" ? "added" : "missing_first")
        : !b.has(file) ? (second.coverage === "complete" ? "removed" : "missing_second")
        : a.get(file) === null || b.get(file) === null ? "missing_hash"
        : a.get(file) === b.get(file) ? "same" : "changed";
      return { file, result };
    });
    const artifactHash = !first.artifactSha256 || !second.artifactSha256 ? "unknown"
      : first.artifactSha256 === second.artifactSha256 ? "equal" : "different";
    const changedFiles = files.some(f => ["changed", "added", "removed"].includes(f.result));
    const comparable = [first, second].every(m => m.coverage === "complete" && m.extractedSha256);
    const extractedContent = !comparable ? "unknown"
      : first.extractedSha256 === second.extractedSha256 ? (changedFiles ? "conflicting_evidence" : "equal")
      : artifactHash === "equal" ? "conflicting_evidence" : "different";
    const differences = first.bytes !== second.bytes || changedFiles;
    const repeatability = unknownInputs.length || differingInputs.length ? "inconclusive"
      : extractedContent === "conflicting_evidence" ? "conflicting_evidence"
      : artifactHash === "equal" ? (differences ? "conflicting_evidence" : "identical")
      : differences || artifactHash === "different" ? "different" : "inconclusive";
    const differenceOrigin = repeatability !== "different" || artifactHash !== "different" ? "undetermined"
      : extractedContent === "equal" ? "packaging_only"
      : extractedContent === "different" ? "content_changed" : "undetermined";
    const payloads = [first, second].every(m => m.coverage === "complete" && m.files.every(f => f.sha256)) &&
      extractedContent !== "conflicting_evidence" && !(artifactHash === "equal" && differences)
      ? comparePayloads(files, a, b) : null;
    return { payloads, extractedContent, differenceOrigin, fn, runs: [first.run, second.run], bytes: [first.bytes, second.bytes],
      coverage: [first.coverage, second.coverage], differingInputs, unknownInputs, artifactHash, repeatability, files };
  },
};

const state = z.enum(["ACTIVE", "THROTTLED", "REMOVED"]);
const rule = z.strictObject({
  id: identifier, fn: alias, verify: z.boolean(), exceptionUntil: time.optional(),
});
const rules = z.array(rule).max(48).refine(uniqueBy(r => r.id)).refine(uniqueBy(r => r.fn));
function projectRules(policy, rows) {
  if (policy.rules) return policy.rules;
  const selected = new Set(policy.overrides.map(r => r.id));
  const rest = rows.filter(r => !selected.has(r.id)).map(({ id }) => ({
    id, verify: policy.verify,
    fn: "F_" + createHash("sha256").update(id).digest("hex").slice(0, 16),
  }));
  // Keep overrides even when the corresponding function was not returned.
  return rules.parse([...policy.overrides, ...rest.sort((a, b) => a.id < b.id ? -1 : 1)]);
}
// This calendar accounts for policy exceptions only. Unknown rows remain
// unresolved on every date, and no change in actual settings is assumed.
function exceptionCalendar(functions, nextReviewAt) {
  const expiries = new Map();
  let known = 0, unresolved = 0, addedDeviationSeconds = 0;
  for (const { fn, exceptionUntil, result } of functions) {
    if (result === "deviation") known++;
    else if (result === "exception") {
      if (!expiries.has(exceptionUntil)) expiries.set(exceptionUntil, []);
      expiries.get(exceptionUntil).push(fn);
      if (nextReviewAt !== undefined) addedDeviationSeconds += Math.max(0, nextReviewAt - exceptionUntil);
    } else if (result !== "aligned") unresolved++;
  }
  const schedule = [...expiries].sort(([a], [b]) => a - b).map(([at, aliases]) => {
    known += aliases.length;
    return { at, functions: aliases.sort(), knownDeviations: known, unresolved };
  });
  return { schedule, addedDeviationSeconds: nextReviewAt === undefined ? null : addedDeviationSeconds };
}
const jwt = {
  name: "supabase_compare_function_jwt_policy", kind: "hybrid", evidenceFields: ["policy"],
  description: "Which selected functions differ from the versioned JWT policy? Compares reported configuration only.",
  config: z.strictObject({ ref, nextReviewAt: time.optional(), policy: z.union([
    z.strictObject({ ref, revision: alias, rules: rules.min(1) }),
    z.strictObject({ ref, revision: alias, all: z.literal(true), verify: z.boolean(), overrides: rules }),
  ]) }),
  answer: z.strictObject({
    revision: alias, checkedAt: time, outsidePolicy: amount,
    review: z.strictObject({ at: time, newDeviations: z.array(alias).max(48) }).optional(),
    deviations: amount, unknown: amount, exceptions: amount,
    exceptionCalendar: z.strictObject({
      schedule: z.array(z.strictObject({
        at: time, functions: z.array(alias).min(1).max(48),
        knownDeviations: amount.max(48), unresolved: amount.max(48),
      })).max(48),
      addedDeviationSeconds: amount.max(48 * 4102444799).nullable(),
    }).optional(),
    functions: z.array(z.strictObject({
      fn: alias, required: z.boolean(), observed: z.boolean().nullable(), status: state.nullable(),
      exceptionUntil: time.nullable(),
      result: z.enum(["aligned", "deviation", "exception", "missing_flag", "missing_function", "removed"]),
    })).max(48),
  }),
  async collect({ ref, policy, nextReviewAt }, io) {
    check(policy.ref === ref && (nextReviewAt === undefined || nextReviewAt > io.now));
    const rows = await read(io, ref, "/functions", z.array(z.object({
      id: identifier, status: state, verify_jwt: z.boolean().optional(),
    })).max(500).refine(uniqueBy(r => r.id)));
    const byId = new Map(rows.map(r => [r.id, r]));
    const functions = projectRules(policy, rows).map(({ id, fn, verify, exceptionUntil }) => {
      const row = byId.get(id);
      byId.delete(id);
      const observed = row?.verify_jwt ?? null;
      const result = !row ? "missing_function" : row.status === "REMOVED" ? "removed"
        : observed === null ? "missing_flag" : observed === verify ? "aligned"
        : exceptionUntil > io.now ? "exception" : "deviation";
      return { fn, required: verify, observed, status: row?.status ?? null, exceptionUntil: exceptionUntil ?? null, result };
    });
    return { revision: policy.revision, checkedAt: io.now, outsidePolicy: byId.size,
      exceptionCalendar: exceptionCalendar(functions, nextReviewAt),
      ...(nextReviewAt !== undefined && { review: { at: nextReviewAt, newDeviations: functions
        .filter(f => f.result === "exception" && f.exceptionUntil <= nextReviewAt)
        .map(f => f.fn) } }),
      deviations: functions.filter(f => f.result === "deviation").length,
      unknown: functions.filter(f => ["missing_function", "missing_flag", "removed"].includes(f.result)).length,
      exceptions: functions.filter(f => f.result === "exception").length, functions };
  },
};

const ipv4 = z.string().max(15).refine(isIPv4);
const cidr = z.string().regex(/^[0-9.]{7,15}\/(?:[0-9]|[12][0-9]|3[0-2])$/)
  .refine(s => isIPv4(s.split("/")[0]));
const ranges = z.array(cidr).max(256);
const config = z.object({ dbAllowedCidrs: ranges });
const networkManifest = z.strictObject({ ref, revision: alias, coverage, cidrs: ranges });
const edits = ranges.refine(uniqueBy(s => s));
const networkChange = z.strictObject({ ref, revision: alias, add: edits, remove: edits })
  .refine(p => p.add.length + p.remove.length > 0);
function applyChange(original, baselineCoverage, change) {
  const next = new Set(original);
  check(baselineCoverage === "complete" && next.size === original.length);
  for (const value of change.add) {
    check(!next.has(value));
    next.add(value);
  }
  for (const value of change.remove) check(original.includes(value) && next.delete(value));
  check(next.size <= 256);
  return [...next];
}
const numberOf = ip => ip.split(".").reduce((n, octet) => 256 * n + Number(octet), 0);
// Half-open intervals keep the upper boundary of /0 representable without
// signed 32-bit arithmetic or enumerating individual addresses.
function addressRanges(cidrs) {
  return cidrs.map(s => {
    const [ip, prefix] = s.split("/");
    const size = 2 ** (32 - Number(prefix));
    const start = Math.floor(numberOf(ip) / size) * size;
    return { start, end: start + size };
  });
}
function unionSize(intervals) {
  let count = 0, through = 0;
  for (const { start, end } of [...intervals].sort((a, b) => a.start - b.start)) {
    count += Math.max(0, end - Math.max(start, through));
    through = Math.max(through, end);
  }
  return count;
}
const contains = ranges => address => ranges.some(r => r.start <= address && address < r.end);
const addressBounds = z.strictObject({
  minimum: amount.max(2 ** 32), maximum: amount.max(2 ** 32),
});
const movement = z.strictObject({ listed: addressBounds, unlisted: addressBounds });
const inventoryReconciliation = z.strictObject({
  distinctAddresses: amount.max(64), extraLabels: amount.max(63), entering: movement, leaving: movement,
}).describe("Independent bounds on distinct address changes represented and unrepresented by the supplied inventory.");
function reconcileInventory(addresses, from, to, fromComplete, toComplete, combined) {
  const listed = [...new Set(addresses.map(r => numberOf(r.ip)))];
  // A transition requires absence on the first side and presence on the
  // second. A partial list supports presence only. Reverse for departures.
  function bounds(first, second, firstComplete, secondComplete) {
    const hasFirst = contains(first), hasSecond = contains(second);
    const firstSize = unionSize(first);
    const observed = combined - firstSize;
    const listedOnlySecond = listed.filter(n => !hasFirst(n) && hasSecond(n)).length;
    const listedMaximum = secondComplete ? listedOnlySecond : listed.filter(n => !hasFirst(n)).length;
    return {
      listed: { minimum: firstComplete ? listedOnlySecond : 0, maximum: listedMaximum },
      unlisted: { minimum: firstComplete ? observed - listedOnlySecond : 0,
        maximum: (secondComplete ? observed : 2 ** 32 - firstSize) - listedMaximum },
    };
  }
  return { distinctAddresses: listed.length, extraLabels: addresses.length - listed.length,
    entering: bounds(from, to, fromComplete, toComplete), leaving: bounds(to, from, toComplete, fromComplete) };
}
const network = {
  name: "supabase_compare_ipv4_membership", kind: "hybrid", evidenceFields: ["inventory", "proposal", "baseline"],
  kindFor: o => o.baseline ? "local" : "hybrid",
  description: "Which authorized IPv4 aliases change membership between a baseline and a proposal? No connectivity checks.",
  config: z.strictObject({ ref,
    inventory: z.strictObject({ ref, addresses: z.array(z.strictObject({ label: alias, ip: ipv4 }))
      .min(1).max(64).refine(uniqueBy(r => r.label)) }),
    baseline: networkManifest.optional(),
    proposal: z.union([z.literal("pending"), networkManifest, networkChange]),
  }).refine(o => !o.baseline || o.proposal !== "pending"),
  answer: z.strictObject({ checkedAt: time, source: z.enum(["pending", "manifest"]), revision: alias.nullable(),
    beforeCount: amount, proposedCount: amount, coverage, baselineRevision: alias.nullable(), baselineCoverage: coverage,
    inventoryReconciliation: inventoryReconciliation.optional(),
    addressChanges: z.strictObject({ entering: amount, leaving: amount }).nullable(),
    changes: z.array(z.strictObject({ label: alias, before: z.boolean().nullable(), after: z.boolean().nullable(),
      result: z.enum(["joins", "leaves", "unchanged", "inconclusive"]) })).max(64) }),
  async collect({ ref, inventory, baseline, proposal }, io) {
    const pending = proposal === "pending";
    check(inventory.ref === ref && (pending || proposal.ref === ref) && (!baseline || baseline.ref === ref));
    const row = baseline ? null : await read(io, ref, "/network-restrictions", z.object({
      entitlement: z.literal("allowed"), status: z.literal("applied"), config,
      ...(pending ? { pending_config: config } : {}),
    }));
    const original = baseline ? baseline.cidrs : row.config.dbAllowedCidrs;
    const baselineCoverage = baseline ? baseline.coverage : "complete";
    const candidate = pending ? row.pending_config.dbAllowedCidrs
      : proposal.cidrs ?? applyChange(original, baselineCoverage, proposal);
    const coverage = pending ? "complete" : proposal.coverage ?? baselineCoverage;
    const from = addressRanges(original), to = addressRanges(candidate);
    const was = contains(from), proposed = contains(to);
    const combined = unionSize([...from, ...to]);
    const addressChanges = baselineCoverage === "complete" && coverage === "complete"
      ? { entering: combined - unionSize(from), leaving: combined - unionSize(to) } : null;
    const changes = inventory.addresses.map(({ label, ip }) => {
      const n = numberOf(ip);
      const before = was(n) ? true : baselineCoverage === "complete" ? false : null;
      const after = proposed(n) ? true : coverage === "complete" ? false : null;
      const result = before === null || after === null ? "inconclusive" : before === after ? "unchanged" : after ? "joins" : "leaves";
      return { label, before, after, result };
    });
    return { checkedAt: io.now, source: pending ? "pending" : "manifest", revision: pending ? null : proposal.revision,
      baselineRevision: baseline?.revision ?? null, baselineCoverage,
      inventoryReconciliation: reconcileInventory(inventory.addresses, from, to,
        baselineCoverage === "complete", coverage === "complete", combined),
      addressChanges, beforeCount: original.length, proposedCount: candidate.length, coverage, changes };
  },
};

const mode = z.enum(["transaction", "session"]);
const side = z.enum(["client", "server"]);
const count = z.int().min(0).max(1_000_000_000);
const keyOf = p => [p.identifier, p.mode, p.side].join("/");
const poolKey = { identifier, mode, side };
const usage = z.strictObject({ ...poolKey, used: count.nullable() });
function latestReadings(readings, pools, project, now) {
  const all = readings.samples ?? readings.rows;
  check(readings.ref === project && all.every(r => pools.some(p => keyOf(p) === keyOf(r))));
  const at = readings.at ?? Math.max(...all.map(r => r.at));
  check(at <= now);
  // A partial latest instant must not silently borrow an older reading.
  return { at, rows: readings.rows ?? all.filter(r => r.at === at) };
}
const peakWindow = z.strictObject({ start: time, end: time, cadenceSeconds: time.min(1) })
  .refine(w => w.start < w.end && (w.end - w.start) % w.cadenceSeconds === 0 &&
    (w.end - w.start) / w.cadenceSeconds < 576);
const scenario = {
  additional: amount.nullable(), limiting: z.array(alias).max(24), plan: z.enum(["fits", "exceeds", "unknown"]),
};
function summarize(pools) {
  const additional = pools.some(p => p.additional === null) ? null : Math.min(...pools.map(p => p.additional));
  const limiting = additional === null ? [] : pools.filter(p => p.additional === additional).map(p => p.pool);
  const plan = pools.some(p => p.overBy > 0) ? "exceeds" : additional === null ? "unknown" : "fits";
  return { additional, limiting, plan };
}
function budget(capacity, used, reserve, perReplica, requested, stale) {
  const margin = stale || capacity === null || used === null ? null : capacity - used - reserve;
  const unknown = margin === null || perReplica === null;
  const additional = unknown ? null : Math.max(0, Math.floor(margin / perReplica));
  const overBy = unknown ? null : Math.max(0, requested * perReplica - margin);
  return { margin, additional, overBy };
}
function peakScenario(o, pools, now) {
  const { start, end, cadenceSeconds } = o.peakWindow;
  const expectedSamples = (end - start) / cadenceSeconds + 1;
  const stale = now - end > o.maxAgeSeconds;
  const peaks = pools.map(({ pool, capacity, reserve, perReplica }, i) => {
    const values = o.readings.samples.filter(r => keyOf(r) === keyOf(o.pools[i]) &&
      r.at >= start && r.at <= end && r.used !== null).map(r => r.used);
    const missingSamples = expectedSamples - values.length;
    const peakUsed = values.length ? Math.max(...values) : null;
    const { additional, overBy } = budget(capacity, peakUsed, reserve, perReplica, o.requested, stale);
    // A sampled excess is already a witness, but a gap prevents claiming a fit.
    return { pool, peakUsed, missingSamples, additional: missingSamples ? null : additional, overBy };
  });
  return { start, end, cadenceSeconds, expectedSamples, stale, ...summarize(peaks), pools: peaks };
}
// Model all fully covered sampled peaks, not only the current instant. Even
// without a demand estimate, a known margin bounds the cost per new worker.
// A missing sample permits ruling out plans but never establishes a safe cap.
function demandLimits(requested, pools, peak) {
  return pools.map(({ pool, capacity, reserve, margin, perReplica }, i) => {
    const observed = peak?.pools[i];
    const headroom = !observed ? margin : peak.stale || observed.missingSamples || capacity === null
      ? null : capacity - reserve - observed.peakUsed;
    const ceiling = headroom === null || headroom < 0 ? null : Math.floor(headroom / requested);
    return {
      pool, maxPerReplica: ceiling,
      reductionPerReplica: ceiling === null || perReplica === null ? null : Math.max(0, perReplica - ceiling),
      existingDeficit: headroom === null ? null : Math.max(0, -headroom),
    };
  });
}
const scaling = {
  name: "supabase_replica_connection_limits", kind: "hybrid", evidenceFields: ["readings"],
  description: "How many extra application replicas fit across selected pool limits, given current usage, reserves and per-replica demand?",
  config: z.strictObject({ ref, requested: z.int().min(1).max(10000), maxAgeSeconds: z.int().min(1).max(86400),
    peakWindow: peakWindow.optional(),
    pools: z.array(z.strictObject({ ...poolKey, pool: alias, reserve: count,
      perReplica: count.min(1).nullish() })).min(1).max(24).refine(uniqueBy(keyOf)).refine(uniqueBy(p => p.pool)),
    readings: z.union([
      z.strictObject({ ref, at: time, rows: z.array(usage).max(24).refine(uniqueBy(keyOf)) }),
      z.strictObject({ ref, samples: z.array(usage.extend({ at: time })).min(1).max(576)
        .refine(uniqueBy(r => keyOf(r) + "/" + r.at)) }),
    ]),
  }),
  answer: z.strictObject({ requested: amount, measuredAt: time, checkedAt: time, maxAgeSeconds: amount,
    ...scenario,
    demandLimits: z.strictObject({
      basis: z.enum(["latest", "peak"]),
      pools: z.array(z.strictObject({
        pool: alias, maxPerReplica: count.nullable(), reductionPerReplica: count.nullable(),
        existingDeficit: amount.nullable(),
      })).max(24),
    }).optional(),
    peak: z.strictObject({ ...peakWindow.shape, ...scenario, expectedSamples: amount.max(576), stale: z.boolean(),
      pools: z.array(z.strictObject({ pool: alias, peakUsed: count.nullable(), missingSamples: amount.max(576),
        additional: amount.nullable(), overBy: amount.nullable() })).max(24),
    }).optional(),
    pools: z.array(z.strictObject({ pool: alias, mode, side, capacity: count.nullable(), used: count.nullable(),
      reserve: count, perReplica: count.nullable(), margin: z.int().nullable(),
      additional: amount.nullable(), overBy: amount.nullable(),
      gaps: z.array(z.enum(["stale", "missing_capacity", "missing_usage", "missing_cost"])).max(4),
    })).max(24) }),
  async collect(o, io) {
    const { ref, requested, maxAgeSeconds } = o;
    const readings = latestReadings(o.readings, o.pools, ref, io.now);
    if (o.peakWindow) {
      const { start, end, cadenceSeconds } = o.peakWindow;
      check(o.readings.samples && end <= io.now && o.readings.samples.every(r =>
        r.at < start || r.at > end || (r.at - start) % cadenceSeconds === 0));
    }
    const configs = await read(io, ref, "/config/database/pooler", z.array(z.object({
      identifier, pool_mode: mode, max_client_conn: count.nullable(), default_pool_size: count.nullable(),
    })).max(128).refine(uniqueBy(p => [p.identifier, p.pool_mode].join("/"))));
    const pools = o.pools.map(p => {
      const { pool, side, mode, reserve, perReplica = null } = p;
      const c = configs.find(row => row.identifier === p.identifier && row.pool_mode === mode);
      const capacity = (side === "client" ? c?.max_client_conn : c?.default_pool_size) ?? null;
      const used = readings.rows.find(r => keyOf(r) === keyOf(p))?.used ?? null;
      const gaps = [];
      if (io.now - readings.at > maxAgeSeconds) gaps.push("stale");
      if (capacity === null) gaps.push("missing_capacity");
      if (used === null) gaps.push("missing_usage");
      const { margin, additional, overBy } = budget(capacity, used, reserve, perReplica, requested,
        io.now - readings.at > maxAgeSeconds);
      if (perReplica === null) gaps.push("missing_cost");
      return { pool, side, mode, capacity, used, reserve, perReplica, margin, additional, overBy, gaps };
    });
    const peak = o.peakWindow && peakScenario(o, pools, io.now);
    return { requested, measuredAt: readings.at, checkedAt: io.now, maxAgeSeconds, ...summarize(pools), pools,
      demandLimits: { basis: peak ? "peak" : "latest", pools: demandLimits(requested, pools, peak) },
      ...(peak && { peak }) };
  },
};

// Source identifiers are local opaque references. Return row positions and
// deltas, never owner references, provider subjects or exact sign-in times.
const loginTime = z.union([time, z.iso.datetime({ precision: 0 })
  .transform(s => Date.parse(s) / 1000).pipe(time)]);
const loginSources = {
  ref, owner: alias,
  profile: z.strictObject({ ref, owner: alias, lastLogin: loginTime.nullable(), coverage,
    identities: z.array(z.strictObject({ owner: alias, id: alias, provider: alias, lastLogin: loginTime.nullable() }))
      .max(32).refine(uniqueBy(i => i.id)) }),
  logins: z.strictObject({ ref, coverage, events: z.array(z.strictObject({
    owner: alias.nullable(), identity: alias.nullable(), at: loginTime,
  })).max(128) }),
};
const micros = 1_000_000;
const signIn = amount.max(4102444800 * micros - 1).nullable();
const keyAlias = z.string().regex(/^[a-f0-9]{32}$/);
const loginLink = { owner: keyAlias.nullable(), identity: keyAlias.nullable() };
const accountLogin = {
  source: z.literal("login_metadata"), ref, accountId: z.uuid().lowercase(),
  logins: z.strictObject({ ref, owner: keyAlias, start: loginTime, end: loginTime, coverage,
    events: z.array(z.union([
      z.strictObject({ ...loginLink, at: loginTime }),
      z.strictObject({ ...loginLink, atUs: signIn.unwrap() }),
    ])).max(128) }),
};
async function loginMetadata(io, ref, accountId, logins, start, end) {
  const hash = createHash("sha256").update(accountId).digest("hex");
  const owner = hash.slice(0, 32);
  check(logins.ref === ref && logins.owner === owner && logins.start <= start && logins.end >= end &&
    logins.end <= io.now && logins.events.every(e => (e.owner === null || e.owner === owner) &&
      logins.start * micros <= e.at && e.at < logins.end * micros));
  const row = await metadata(io, ref, "login", accountId, z.strictObject({
    at: time, owner: digest, lastUs: signIn,
    identities: z.array(z.strictObject({ key: digest, lastUs: signIn })).max(32)
      .refine(uniqueBy(i => i.key.slice(0, 32))),
  }));
  check(row.owner === hash && row.at >= end &&
    [row, ...row.identities].every(r => r.lastUs === null || r.lastUs < (row.at + 1) * micros));
  const identities = row.identities.map(r => ({ owner, id: r.key.slice(0, 32), lastLogin: r.lastUs }))
    .sort((a, b) => a.id < b.id ? -1 : 1);
  return { ref, owner, coverage: "complete", identities, lastLogin: row.lastUs };
}

const identityRows = z.array(amount.max(31)).max(32);
const linkGaps = z.strictObject({
  unassessedRows: identityRows, missingLinkRows: identityRows, supersededRows: identityRows,
  minimumAdditionalEvents: amount.max(32),
  profileVsLatestLink: z.enum(["unassessed", "no_link", "earlier", "same", "later"]),
  identitiesAtLatestLink: amount.max(32),
}).describe("Observed in-window links only. The minimum assumes missing references can be filled optimally, one identity per event.");
function reviewLinks(profile, events, inside, identities, ambiguousEvents) {
  const missingLinkRows = [], supersededRows = [], unassessedRows = [];
  const latest = identities.map((row, index) => {
    const at = profile.identities[index].lastLogin;
    const links = [...row.identityEvents, ...row.profileEvents, ...row.otherEvents];
    const last = Math.max(...links.map(i => events[i].at));
    if (!inside(at)) unassessedRows.push(index);
    else {
      if (!row.identityEvents.length) missingLinkRows.push(index);
      if (last > at) supersededRows.push(index);
    }
    return last;
  });
  // At each second, reserve identity-specific candidates first. Only events
  // with a missing identity can fill any remaining gap at that same second.
  const candidates = ambiguousEvents.map(i => events[i]);
  const unresolved = new Map();
  for (const row of missingLinkRows) {
    const { id, lastLogin } = profile.identities[row];
    if (!candidates.some(e => e.identity === id && e.at === lastLogin))
      unresolved.set(lastLogin, (unresolved.get(lastLogin) ?? 0) + 1);
  }
  let minimumAdditionalEvents = 0;
  for (const [at, needed] of unresolved) {
    const flexible = candidates.filter(e => e.at === at && e.identity === null).length;
    minimumAdditionalEvents += Math.max(0, needed - flexible);
  }
  const last = Math.max(...latest);
  const profileVsLatestLink = !inside(profile.lastLogin) ? "unassessed" : last < 0 ? "no_link"
    : profile.lastLogin < last ? "earlier" : profile.lastLogin > last ? "later" : "same";
  return { unassessedRows, missingLinkRows, supersededRows, minimumAdditionalEvents, profileVsLatestLink,
    identitiesAtLatestLink: last < 0 ? 0 : latest.filter(t => t === last).length };
}
const auth = {
  name: "supabase_reconcile_login_times", ...optionalApi, evidenceFields: ["profile", "logins"],
  description: "Which identity login times differ from the selected profile, and which timestamps have explicit event links? No compromise inference.",
  config: z.union([
    z.strictObject({ ...loginSources, start: loginTime, end: loginTime }),
    z.strictObject({ ...loginSources, lastSeconds: time.min(1) }),
    z.strictObject({ ...accountLogin, start: loginTime, end: loginTime }),
    z.strictObject({ ...accountLogin, lastSeconds: time.min(1) }),
  ]),
  answer: z.strictObject({ identityCoverage: coverage, eventCoverage: coverage,
    ambiguousEvents: z.array(amount).max(128), outsideWindow: amount, linkGaps: linkGaps.optional(),
    identities: z.array(z.strictObject({ row: amount, deltaSeconds: z.int().nullable(),
      result: z.enum(["different", "same", "missing_time", "outside_window"]),
      identityEvents: z.array(amount).max(128), profileEvents: z.array(amount).max(128),
      otherEvents: z.array(amount).max(128),
      beforeProfile: z.array(amount).max(128).nullable(), afterProfile: z.array(amount).max(128).nullable(),
      maxLagSeconds: amount.nullable(),
    })).max(32) }),
  async collect({ ref, owner, start, end, lastSeconds, profile, logins, accountId }, io) {
    if (lastSeconds) {
      end = time.parse(io.now);
      start = time.parse(end - lastSeconds);
    }
    check(start < end && end <= io.now);
    // Compare exact times before projecting integer-second deltas. Rounding a
    // provider timestamp can create a false event link in the same second.
    if (accountId) {
      logins = { ...logins, events: logins.events.map(e => ({ ...e, at: e.atUs ?? e.at * micros })) };
      profile = await loginMetadata(io, ref, accountId, logins, start, end);
      owner = profile.owner;
      start *= micros;
      end *= micros;
    }
    const seconds = n => !accountId ? n : n % micros === 0 ? n / micros : null;
    check(profile.ref === ref && logins.ref === ref && profile.owner === owner && profile.identities.every(i => i.owner === owner) &&
      logins.events.every(e => e.owner === null || e.owner === owner));
    const inside = t => t !== null && t >= start && t < end;
    const identities = profile.identities.map(({ lastLogin }, row) => {
      const result = lastLogin === null || profile.lastLogin === null ? "missing_time"
        : !inside(lastLogin) || !inside(profile.lastLogin) ? "outside_window"
        : lastLogin === profile.lastLogin ? "same" : "different";
      const deltaSeconds = inside(lastLogin) && inside(profile.lastLogin) ? seconds(lastLogin - profile.lastLogin) : null;
      return { row, deltaSeconds, result, identityEvents: [], profileEvents: [], otherEvents: [],
        beforeProfile: inside(profile.lastLogin) ? [] : null, afterProfile: inside(profile.lastLogin) ? [] : null,
        maxLagSeconds: null };
    });
    const ambiguousEvents = [];
    let outsideWindow = 0;
    logins.events.forEach((e, index) => {
      if (!inside(e.at)) { outsideWindow++; return; }
      const row = profile.identities.findIndex(i => i.id === e.identity);
      if (e.owner === null || row < 0) { ambiguousEvents.push(index); return; }
      const hitIdentity = profile.identities[row].lastLogin === e.at, hitProfile = profile.lastLogin === e.at;
      const linked = identities[row];
      if (inside(profile.lastLogin)) {
        const lag = e.at - profile.lastLogin;
        if (lag < 0) linked.beforeProfile.push(index);
        if (lag > 0) {
          linked.afterProfile.push(index);
          linked.maxLagSeconds = Math.max(linked.maxLagSeconds ?? 0, lag);
        }
      }
      if (hitIdentity) identities[row].identityEvents.push(index);
      if (hitProfile) identities[row].profileEvents.push(index);
      if (!hitIdentity && !hitProfile) identities[row].otherEvents.push(index);
    });
    for (const row of identities) if (row.maxLagSeconds !== null) row.maxLagSeconds = seconds(row.maxLagSeconds);
    return { identityCoverage: profile.coverage, eventCoverage: logins.coverage, ambiguousEvents, outsideWindow, identities,
      linkGaps: reviewLinks(profile, logins.events, inside, identities, ambiguousEvents) };
  },
};

const byteCount = z.int().min(0).max(100_000_000_000_000).nullable();
const partition = z.strictObject({ start: amount, end: amount, bytes: byteCount })
  .refine(p => p.start < p.end);
const storageManifest = z.strictObject({ ref, bucket: alias, at: time, unit: z.literal("bytes"),
  ordering: alias, coverage, parts: z.array(partition).max(32) });
const objects = storageManifest.omit({ parts: true }).extend({
  objects: z.array(z.strictObject({ index: amount, bytes: byteCount })).max(4096).refine(uniqueBy(r => r.index)),
});
function partitionObjects({ objects, ...meta }, boundaries) {
  // An incomplete export cannot establish empty intervals or exact subtotals.
  const parts = boundaries.slice(1).map((end, i) => ({
    start: boundaries[i], end, bytes: meta.coverage === "complete" ? 0 : null,
  }));
  for (const { index, bytes } of objects) {
    const part = parts.find(p => p.start <= index && index < p.end);
    check(part);
    if (bytes === null) part.bytes = null;
    else if (part.bytes !== null) part.bytes = byteCount.parse(part.bytes + bytes);
  }
  return storageManifest.parse({ ...meta, parts });
}
function overlaps(parts) {
  return parts.flatMap((p, i) => parts.some((q, j) => j !== i && q.start < p.end && p.start < q.end) ? [i] : []);
}
const manifestLimit = 32 * 100_000_000_000_000;
const partitionReview = z.strictObject({
  result: z.enum(["inconclusive", "equal_partitions", "shortages", "excesses", "offsetting_partitions"]),
  netBytes: z.int().min(-manifestLimit).max(manifestLimit).nullable(),
  offsetAcrossPartitionsBytes: amount.max(manifestLimit).nullable(),
  largestShortageStart: amount.nullable(), remainingShortageBytes: amount.max(manifestLimit).nullable(),
});
function reviewPartitions(totals, pairs) {
  if (!totals) return { result: "inconclusive", netBytes: null, offsetAcrossPartitionsBytes: null,
    largestShortageStart: null, remainingShortageBytes: null };
  const { shortageBytes, excessBytes } = totals;
  const largest = pairs.filter(p => p.deltaBytes < 0)
    .sort((a, b) => a.deltaBytes - b.deltaBytes || a.start - b.start)[0];
  return { result: shortageBytes && excessBytes ? "offsetting_partitions" : shortageBytes ? "shortages"
    : excessBytes ? "excesses" : "equal_partitions",
    netBytes: totals.observedBytes - totals.expectedBytes,
    offsetAcrossPartitionsBytes: Math.min(shortageBytes, excessBytes),
    largestShortageStart: largest?.start ?? null, remainingShortageBytes: shortageBytes + (largest?.deltaBytes ?? 0) };
}
const indexDrift = z.strictObject({
  missing: amount.max(4096), added: amount.max(4096), firstMissing: amount.nullable(), firstAdded: amount.nullable(),
  offsetWithinPartitionsBytes: amount.max(manifestLimit), largestOffsetStart: amount.nullable(),
  largestOffsetBytes: amount.max(100_000_000_000_000),
}).describe("Additional evidence when index membership changes or byte deltas cancel inside a partition.");
function compareObjects(expected, observed, pairs) {
  const [before, after] = [expected, observed].map(m => new Map(m.objects.map(r => [r.index, r.bytes])));
  const indices = [...new Set([...before.keys(), ...after.keys()])].sort((a, b) => a - b);
  const changes = [];
  let shortageBytes = 0, excessBytes = 0, changed = 0;
  const drift = { missing: 0, added: 0, firstMissing: null, firstAdded: null,
    offsetWithinPartitionsBytes: 0, largestOffsetStart: null, largestOffsetBytes: 0 };
  const shortages = new Map();
  for (const index of indices) {
    // Membership can change even when both byte totals are zero.
    if (!after.has(index)) { drift.missing++; drift.firstMissing ??= index; }
    if (!before.has(index)) { drift.added++; drift.firstAdded ??= index; }
    const deltaBytes = (after.get(index) ?? 0) - (before.get(index) ?? 0);
    if (!deltaBytes) continue;
    if (deltaBytes < 0) {
      const { start } = pairs.find(p => p.start <= index && index < p.end);
      shortages.set(start, (shortages.get(start) ?? 0) - deltaBytes);
    }
    shortageBytes += Math.max(0, -deltaBytes);
    excessBytes += Math.max(0, deltaBytes);
    changed++;
    if (changes.length < 64) changes.push({ index, deltaBytes, result: deltaBytes < 0 ? "shortage" : "excess" });
  }
  for (const p of pairs) {
    const offset = (shortages.get(p.start) ?? 0) - Math.max(0, -p.deltaBytes);
    drift.offsetWithinPartitionsBytes += offset;
    if (offset > drift.largestOffsetBytes) {
      drift.largestOffsetStart = p.start;
      drift.largestOffsetBytes = offset;
    }
  }
  const byIndex = { compared: indices.length, changed, omitted: changed - changes.length, shortageBytes, excessBytes, changes };
  return drift.missing || drift.added || drift.offsetWithinPartitionsBytes ? { byIndex, indexDrift: drift } : { byIndex };
}
const boundaries = z.array(amount).min(2).max(33).refine(a => a.every((n, i) => !i || n > a[i - 1]));
const expectedInventory = objects.omit({ at: true }).extend({
  bucketId: identifier, ordering: z.literal("object_id_sha256_52"), validFrom: time, validUntil: time,
});
async function storageMetadata(io, ref, bucket, bucketId, expected) {
  check(expected.ref === ref && expected.bucket === bucket && expected.bucketId === bucketId &&
    expected.validFrom <= io.now && io.now < expected.validUntil);
  const row = await metadata(io, ref, "storage", bucketId, z.strictObject({
    bucket: identifier, at: time, objects: z.array(z.strictObject({
      key: digest, size: z.string().regex(/^(0|[1-9][0-9]{0,14})$/).nullable(),
    })).max(4096),
  }));
  check(row.bucket === bucketId && expected.validFrom <= row.at && row.at < expected.validUntil);
  return objects.parse({
    ref, bucket, at: row.at, unit: "bytes", ordering: expected.ordering, coverage: "complete",
    objects: row.objects.map(o => ({
      index: Number.parseInt(o.key.slice(0, 13), 16), bytes: o.size === null ? null : Number(o.size),
    })),
  });
}
const storage = {
  name: "supabase_reconcile_storage_partitions", ...optionalApi, evidenceFields: ["expected", "observed"],
  description: "Which storage intervals have shortages or excess bytes? Overlap or incomplete comparisons suspend totals.",
  config: z.union([
    z.strictObject({ ref, bucket: alias, expected: storageManifest, observed: storageManifest }),
    z.strictObject({ ref, bucket: alias, expected: objects, observed: objects, boundaries }),
    z.strictObject({ source: z.literal("storage_metadata"), ref, bucket: alias, bucketId: identifier,
      expected: expectedInventory,
      boundaries: boundaries.refine(a => a[0] === 0 && a.at(-1) === 2 ** 52) }),
  ]),
  answer: z.strictObject({ bucket: alias, at: time, ordering: alias, unit: z.literal("bytes"),
    coverage: z.tuple([coverage, coverage]), expectedOverlaps: z.array(amount).max(32),
    observedOverlaps: z.array(amount).max(32), totals: z.strictObject({
      expectedBytes: amount, observedBytes: amount, shortageBytes: amount, excessBytes: amount,
    }).nullable(),
    partitionReview: partitionReview.optional(), indexDrift: indexDrift.optional(),
    byIndex: z.strictObject({
      compared: amount.max(8192), changed: amount.max(8192), omitted: amount.max(8192),
      shortageBytes: amount, excessBytes: amount,
      changes: z.array(z.strictObject({ index: amount, deltaBytes: z.int(),
        result: z.enum(["shortage", "excess"]) })).max(64),
    }).nullable().optional(),
    pairs: z.array(z.strictObject({ start: amount, end: amount, expectedRow: amount.nullable(),
      observedRow: amount.nullable(), expectedBytes: amount.nullable(), observedBytes: amount.nullable(),
      deltaBytes: z.int().nullable(), result: z.enum(["overlap", "unmatched", "missing_bytes", "equal", "shortage", "excess"]),
    })).max(64) }),
  async collect({ ref, bucket, expected, observed, boundaries, bucketId }, io) {
    if (bucketId) {
      observed = await storageMetadata(io, ref, bucket, bucketId, expected);
      expected = { ...observed, coverage: expected.coverage, objects: expected.objects };
    } else check([expected, observed].every(m => m.ref === ref && m.bucket === bucket) &&
      expected.at === observed.at && expected.at <= io.now && expected.ordering === observed.ordering);
    const expectedObjects = expected, observedObjects = observed;
    if (boundaries) {
      expected = partitionObjects(expected, boundaries);
      observed = partitionObjects(observed, boundaries);
    }
    const expectedOverlaps = overlaps(expected.parts), observedOverlaps = overlaps(observed.parts);
    const used = new Set();
    function pair(expectedRow, observedRow) {
      const a = expected.parts[expectedRow], b = observed.parts[observedRow];
      const { start, end } = a ?? b;
      const expectedBytes = a?.bytes ?? null, observedBytes = b?.bytes ?? null;
      const overlap = expectedOverlaps.includes(expectedRow) || observedOverlaps.includes(observedRow);
      const deltaBytes = overlap || expectedBytes === null || observedBytes === null ? null : observedBytes - expectedBytes;
      const result = overlap ? "overlap" : !a || !b ? "unmatched" : deltaBytes === null ? "missing_bytes"
        : deltaBytes < 0 ? "shortage" : deltaBytes > 0 ? "excess" : "equal";
      return { start, end, expectedRow, observedRow, expectedBytes, observedBytes, deltaBytes, result };
    }
    const pairs = expected.parts.map((a, i) => {
      const j = observed.parts.findIndex((b, pos) => !used.has(pos) && a.start === b.start && a.end === b.end);
      if (j !== -1) used.add(j);
      return pair(i, j === -1 ? null : j);
    });
    observed.parts.forEach((_, j) => { if (!used.has(j)) pairs.push(pair(null, j)); });
    const coverage = [expected.coverage, observed.coverage];
    const totals = coverage.includes("partial") || !pairs.length || pairs.some(p => p.deltaBytes === null) ? null : {
      expectedBytes: pairs.reduce((n, p) => n + p.expectedBytes, 0),
      observedBytes: pairs.reduce((n, p) => n + p.observedBytes, 0),
      shortageBytes: pairs.reduce((n, p) => n + Math.max(0, -p.deltaBytes), 0),
      excessBytes: pairs.reduce((n, p) => n + Math.max(0, p.deltaBytes), 0),
    };
    return { bucket, at: expected.at, ordering: expected.ordering, unit: expected.unit,
      coverage, expectedOverlaps, observedOverlaps, totals, pairs,
      partitionReview: reviewPartitions(totals, pairs),
      ...(boundaries && (totals ? compareObjects(expectedObjects, observedObjects, pairs) : { byIndex: null })) };
  },
};

export const collectors = {
  "supabase/edge_deploy_readiness": build,
  "supabase/jwt_rotation_scope": jwt,
  "supabase/network_threat_view": network,
  "supabase/replica_scale_readiness": scaling,
  "supabase/session_compromise_assessment": auth,
  "supabase/storage_compliance_snapshot": storage,
};
