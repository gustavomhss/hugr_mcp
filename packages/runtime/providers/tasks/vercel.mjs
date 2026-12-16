import { createHash } from "node:crypto";
import { z } from "zod";

// Local records use aliases. Native IDs stay in the host and in scoped GETs.
const object = z.strictObject;
const alias = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/);
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
const teamId = id.regex(/^team_.+/), projectId = id.regex(/^prj_.+/), deploymentId = id.regex(/^dpl_.+/);
const scope = { teamId, projectId };
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const time = z.int().min(0).max(4102444799);
const ms = z.int().min(1000000000000).max(4102444799999);
const boolean = z.boolean(), count = z.int().nonnegative();
const hash = value => "ref_" + createHash("sha256").update(value).digest("hex").slice(0, 24);
const distinct = values => new Set(values).size === values.length;
const byName = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const unique = (rows, field) => distinct(rows.map(r => r[field]));
const list = (schema, max = 24, min = 0) => z.array(schema).min(min).max(max);
const keyed = (schema, field, max, min) => list(schema, max, min).refine(rows => unique(rows, field));
const union = (...sets) => [...new Set(sets.flat())].sort();
const index = (rows, field) => new Map(rows.map(row => [row[field], row]));
function requireEvidence(ok) {
  if (!ok) throw new Error("Incompatible or incomplete Vercel evidence");
}
async function read(io, o, path, schema, query = {}) {
  const { body, headers } = await io.get(path, { teamId: o.teamId, ...query });
  const result = schema.safeParse(body);
  requireEvidence(result.success && !headers?.link && !headers?.get?.("link"));
  return result.data;
}

const versions = { project: alias, before: alias, after: alias };
// Only a fully validated new observation may replace a prior one. Keep the
// host's project, environment and stream fixed across deployments.
const track = object({ environment: alias, series: alias });
function withPrevious(entry, releases = false) {
  const current = object({ ...entry.config.shape, baseline: z.never().optional(), track,
    ...(releases && { capturedAt: time }) }).refine(o => o.revised.project === o.project &&
      (!o.manifest || o.revised.manifest === o.manifest) &&
      (!o.plan || (o.plan.project === o.project && o.plan.after === o.revised.release &&
        o.plan.before !== o.plan.after && o.plan.convention === o.revised.convention)));
  return { ...entry, config: entry.config.or(current),
    evidenceFields: [...entry.evidenceFields, ...(releases ? ["capturedAt"] : [])],
    historyKey: o => o.track ? { project: o.project, track: o.track,
      ...(o.manifest && { manifest: o.manifest, routes: o.approved }),
      ...(o.revised.convention && { convention: o.revised.convention }) } : null,
    async collect(o, io) {
      if (!o.track) return entry.collect(o, io);
      const { track, capturedAt, ...fields } = o;
      const at = capturedAt ?? fields.revised.at;
      requireEvidence(io.history && at <= io.now);
      const previous = io.history.previous;
      const next = { at, revised: fields.revised };
      if (!previous) {
        io.history.save(next);
        return io.history.bootstrap();
      }
      requireEvidence(previous.value.at < at && previous.value.at <= previous.at);
      const pair = entry.config.parse({ ...fields, baseline: previous.value.revised });
      const result = await entry.collect(pair, io);
      io.history.save(next);
      return result;
    },
  };
}
const bytes = count.max(10 ** 13);
const release = { project: alias, release: alias, complete: boolean };
// Even at the per-file maximum, each directional total fits a safe integer.
const maxFiles = 512;
const assetManifest = object({ ...release, rows: keyed(object({ key: alias, label: alias, bytes }), "key", maxFiles) });
// Stable output names only. Never infer a logical chunk by stripping a hash.
const assets = keyed(object({ name: z.string().min(1).max(512), size: bytes }), "name", maxFiles);
const webpackManifest = object({ ...release, stableNames: z.literal(true), assets })
  .transform(({ stableNames, assets, ...meta }) => ({ ...meta, rows: assets.map(({ name, size }) => ({
    key: hash(name), label: /\.(js|mjs|css|wasm|json|map|html|svg|png|jpg|webp|woff2)$/.exec(name)?.[1] ?? "other", bytes: size,
  })) })).pipe(assetManifest);
function pair(manifest) {
  return object({ project: alias, baseline: manifest, revised: manifest })
    .refine(o => o.baseline.project === o.project && o.revised.project === o.project &&
      o.baseline.release !== o.revised.release);
}
function compare(o, evaluate) {
  const left = index(o.baseline.rows, "key"), right = index(o.revised.rows, "key");
  const rows = union([...left.keys()], [...right.keys()]).map(key => {
    const a = left.get(key), b = right.get(key);
    const state = !a ? o.baseline.complete ? "added" : "unknown_origin"
      : !b ? o.revised.complete ? "removed" : "unknown_destination" : "paired";
    return evaluate(key, a, b, state);
  });
  return { project: o.project, before: o.baseline.release, after: o.revised.release,
    complete: o.baseline.complete && o.revised.complete, rows };
}
const changes = z.enum(["added", "removed", "changed", "unchanged", "unknown_origin", "unknown_destination"]);
// Reset an entire label, including the savings it contains. The largest
// signed deltas first give a minimum-cardinality set for a nonpositive net.
function sizeScenarios(summary, byLabel, netBytes) {
  if (!summary.complete) return null;
  const restoreLabels = [];
  let residualBytes = netBytes;
  for (const group of byLabel) {
    if (residualBytes <= 0) break;
    restoreLabels.push(group.label);
    residualBytes -= group.knownDelta;
  }
  const addedBytes = summary.rows.reduce((sum, r) => sum + (r.state === "added" ? r.delta : 0), 0);
  return { restoreLabels, residualBytes, withoutAdditionsBytes: netBytes - addedBytes,
    afterLargestLabelBytes: netBytes - Math.max(0, byLabel[0]?.knownDelta ?? 0) };
}
const artifact = {
  name: "vercel_artifact_growth_by_label", kind: "local",
  description: "Which logical artifacts explain a release size change? Only comparable, supplied manifests count.",
  config: pair(assetManifest),
  evidenceFields: ["baseline", "revised"],
  answer: object({ ...versions, complete: boolean, netBytes: z.int().nullable(),
    knownGrowth: count, knownShrinkage: count,
    sizeScenarios: object({ restoreLabels: list(alias, 48), residualBytes: z.int().nonpositive(),
      withoutAdditionsBytes: z.int(), afterLargestLabelBytes: z.int() }).nullable().optional(),
    byLabel: list(object({ label: alias, knownDelta: z.int(), knownGrowth: count, knownShrinkage: count }), 48),
    remainder: object({ files: count, unknown: count, knownDelta: z.int(), netBytes: z.int().nullable() }).optional(),
    rows: list(object({ key: alias, state: changes, label: alias, beforeBytes: count.nullable(),
      afterBytes: count.nullable(), delta: z.int().nullable() }), 48) }),
  async collect(o) {
    const summary = compare(o, (key, a, b, state) => {
      // A label is a stable grouping, not a second artifact identifier.
      requireEvidence(!a || !b || a.label === b.label);
      const delta = state.startsWith("unknown") ? null : (b?.bytes ?? 0) - (a?.bytes ?? 0);
      return { key, label: (a ?? b).label, beforeBytes: a?.bytes ?? null, afterBytes: b?.bytes ?? null,
        delta, state: state === "paired" ? delta === 0 ? "unchanged" : "changed" : state };
    });
    const labels = new Map();
    let knownGrowth = 0, knownShrinkage = 0;
    for (const { label, delta } of summary.rows) {
      const group = labels.get(label) ?? { label, knownDelta: 0, knownGrowth: 0, knownShrinkage: 0 };
      labels.set(label, group);
      if (delta === null) continue;
      group.knownDelta += delta;
      group.knownGrowth += Math.max(delta, 0);
      group.knownShrinkage += Math.max(-delta, 0);
      if (delta > 0) knownGrowth += delta;
      else knownShrinkage -= delta;
    }
    requireEvidence(labels.size <= 48);
    const byLabel = [...labels.values()].sort((a, b) => b.knownDelta - a.knownDelta);
    const size = sizeScenarios(summary, byLabel, knownGrowth - knownShrinkage);
    if (summary.rows.length > 48) {
      // Stable sort preserves key order on ties. Unknowns never outrank measured deltas.
      const magnitude = row => row.delta === null ? -1 : Math.abs(row.delta);
      const rest = summary.rows.sort((a, b) => magnitude(b) - magnitude(a)).splice(24);
      const knownDelta = rest.reduce((total, r) => total + (r.delta ?? 0), 0);
      summary.remainder = { files: rest.length, unknown: rest.filter(r => r.delta === null).length,
        knownDelta, netBytes: summary.complete ? knownDelta : null };
    }
    return { ...summary, byLabel, knownGrowth, knownShrinkage, sizeScenarios: size,
      netBytes: summary.complete ? knownGrowth - knownShrinkage : null };
  },
};

// A flat assets field lets the host select columns directly from stats.json.
// Keep this naming scheme separate from manually aliased artifact streams.
const trackedArtifacts = withPrevious(artifact, true);
const webpack = object({ ...release, stableNames: z.literal(true), assets, capturedAt: time,
  track })
  .transform(({ track, capturedAt, ...manifest }) => ({ track, capturedAt, project: manifest.project, revised: manifest }))
  .pipe(object({ project: alias, track, capturedAt: time, revised: webpackManifest }))
  .transform(o => ({ ...o, webpack: true }));
// The cache API identifies an object by team and hash only. CI must bind
// each object to the logical key and release before we read its size.
const cacheManifest = object({ ...release, teamId, rows: keyed(object({
  key: alias, label: alias, hash: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
}), "key", 16).refine(rows => unique(rows, "hash")) });
const cachePair = object({ source: z.literal("remote_cache"), teamId, project: alias,
  baseline: cacheManifest, revised: cacheManifest })
  .refine(o => [o.baseline, o.revised].every(m => m.teamId === o.teamId && m.project === o.project) &&
    o.baseline.release !== o.revised.release && o.baseline.rows.length + o.revised.rows.length > 0);
async function measureCache(o, io) {
  const sizes = new Map();
  async function measure({ project, release, complete, rows }) {
    const measured = [];
    for (const { key, label, hash } of rows) {
      if (!sizes.has(hash)) {
        const { headers } = await io.head("/v8/artifacts/" + hash, { teamId: o.teamId });
        const length = headers.get("content-length");
        const mime = headers.get("content-type")?.split(";")[0].trim().toLowerCase();
        requireEvidence((mime === undefined || mime === "application/octet-stream") && /^(0|[1-9]\d{0,13})$/.test(length) && bytes.safeParse(Number(length)).success &&
          [null, "identity"].includes(headers.get("content-encoding")) &&
          !headers.has("content-range") && !headers.has("link") && !headers.has("transfer-encoding"));
        sizes.set(hash, Number(length));
      }
      measured.push({ key, label, bytes: sizes.get(hash) });
    }
    return { project, release, complete, rows: measured };
  }
  return { project: o.project, baseline: await measure(o.baseline), revised: await measure(o.revised) };
}
const artifactOptions = { ...trackedArtifacts,
  kinds: ["local", "hybrid"], kindFor: o => o.source === "remote_cache" ? "hybrid" : "local",
  config: trackedArtifacts.config.or(pair(webpackManifest)).or(webpack).or(cachePair),
  evidenceFields: [...trackedArtifacts.evidenceFields, "release", "complete", "assets"],
  historyKey: o => o.webpack ? { ...trackedArtifacts.historyKey(o), webpack: true } : trackedArtifacts.historyKey(o),
  async collect({ webpack, ...o }, io) {
    return trackedArtifacts.collect(o.source === "remote_cache" ? await measureCache(o, io) : o, io);
  },
};

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const edgeManifest = object({ project: alias, release: alias, convention: alias, complete: boolean,
  rows: keyed(object({ key: alias, fingerprint: digest }), "key") });
const operation = z.enum(["added", "removed", "changed"]);
const edgePlan = object({ ...versions, convention: alias,
  changes: keyed(object({ key: alias, operation }), "key") });
// Reserve same-key matches first. A remaining copy can explain only one
// other key, even when several candidate keys share the same digest.
function contentBalance({ baseline, revised }) {
  const right = index(revised.rows, "key");
  const fixed = new Set(baseline.rows.filter(r => right.get(r.key)?.fingerprint === r.fingerprint).map(r => r.key));
  const groups = new Map();
  for (const [side, manifest] of [["before", baseline], ["after", revised]]) {
    for (const { key, fingerprint } of manifest.rows) {
      if (fixed.has(key)) continue;
      const group = groups.get(fingerprint) ?? { before: [], after: [] };
      group[side].push(key);
      groups.set(fingerprint, group);
    }
  }
  const candidates = [];
  let otherKeyMatches = 0;
  for (const { before, after } of groups.values()) {
    const matches = Math.min(before.length, after.length);
    if (!matches) continue;
    otherKeyMatches += matches;
    candidates.push({ before: before.sort(), after: after.sort(), matches });
  }
  candidates.sort((a, b) => byName(a.before[0], b.before[0]));
  const matched = fixed.size + otherKeyMatches;
  // A partial opposite side may be hiding another copy.
  const unmatchedBefore = revised.complete ? baseline.rows.length - matched : null;
  const unmatchedAfter = baseline.complete ? revised.rows.length - matched : null;
  const sameMultiset = unmatchedBefore || unmatchedAfter ? false : baseline.complete && revised.complete ? true : null;
  return { sameMultiset, sameKeyMatches: fixed.size, otherKeyMatches, unmatchedBefore, unmatchedAfter, candidates };
}
const edge = {
  name: "vercel_edge_config_release_diff", kind: "local",
  description: "Which anonymized Edge Config keys differ across two manifests? No content or cause is returned.",
  config: object({ project: alias, baseline: edgeManifest, revised: edgeManifest, plan: edgePlan.optional() })
    .refine(o => o.baseline.project === o.project && o.revised.project === o.project &&
      o.baseline.release !== o.revised.release && o.baseline.convention === o.revised.convention &&
      (!o.plan || (o.plan.project === o.project && o.plan.before === o.baseline.release &&
        o.plan.after === o.revised.release && o.plan.convention === o.revised.convention))),
  evidenceFields: ["baseline", "revised", "plan"],
  answer: object({ ...versions, complete: boolean, netKeys: z.int().nullable(), convention: alias,
    contentBalance: object({ sameMultiset: boolean.nullable(), sameKeyMatches: count.max(24), otherKeyMatches: count.max(24),
      unmatchedBefore: count.max(24).nullable(), unmatchedAfter: count.max(24).nullable(),
      candidates: list(object({ before: list(alias, 24, 1), after: list(alias, 24, 1), matches: count.positive().max(24) })) }).optional(),
    assessment: list(object({ key: alias, expected: operation.nullable(),
      result: z.enum(["planned", "unexpected", "unverified", "not_applied"]) }), 72).optional(),
    rows: list(object({ key: alias, state: changes }), 48) }),
  async collect(o) {
    const summary = compare(o, (key, a, b, state) => ({ key, state: state === "paired"
      ? a.fingerprint === b.fingerprint ? "unchanged" : "changed" : state }));
    if (o.plan) {
      const planned = index(o.plan.changes, "key"), observed = index(summary.rows, "key");
      summary.assessment = [];
      for (const key of union([...planned.keys()], [...observed.keys()])) {
        const expected = planned.get(key)?.operation ?? null;
        const state = observed.get(key)?.state ?? (summary.complete ? "unchanged" : "unknown_origin");
        if (!expected && state === "unchanged") continue;
        const result = state.startsWith("unknown") ? "unverified" : state === "unchanged" ? "not_applied"
          : expected === state ? "planned" : "unexpected";
        summary.assessment.push({ key, expected, result });
      }
    }
    return { ...summary, convention: o.baseline.convention, contentBalance: contentBalance(o),
      netKeys: summary.complete ? o.revised.rows.length - o.baseline.rows.length : null };
  },
};

// The metadata digest identifies a whole config, never an individual
// key. Select a complete sanitized release by both digest and update time.
const trackedEdge = withPrevious(edge, true);
const configId = id.regex(/^[ie]cfg_.+/);
const configVersion = object({ release: alias, digest: id, updatedAt: ms, complete: z.literal(true),
  rows: edgeManifest.shape.rows });
const edgeSelection = object({ source: z.literal("global_config"), teamId, project: alias, edgeConfigId: configId,
  baselineRelease: alias.optional(), track: track.optional(), plan: edgePlan.optional(),
  inventory: object({ teamId, project: alias, edgeConfigId: configId, convention: alias,
    manifests: keyed(configVersion, "release", 32, 1).refine(rows => unique(rows, "updatedAt")) }),
}).refine(o => o.inventory.teamId === o.teamId && o.inventory.project === o.project &&
  o.inventory.edgeConfigId === o.edgeConfigId && Boolean(o.baselineRelease) !== Boolean(o.track) &&
  (!o.baselineRelease || o.inventory.manifests.some(m => m.release === o.baselineRelease)));
const edgeOptions = { ...trackedEdge,
  kinds: ["local", "hybrid"], kindFor: o => o.source === "global_config" ? "hybrid" : "local",
  config: trackedEdge.config.or(edgeSelection),
  evidenceFields: [...trackedEdge.evidenceFields, "inventory"],
  historyKey: o => o.source !== "global_config" ? trackedEdge.historyKey(o) : o.track ? {
    teamId: o.teamId, edgeConfigId: o.edgeConfigId, project: o.project, track: o.track, convention: o.inventory.convention,
  } : null,
  async collect(o, io) {
    if (o.source !== "global_config") return trackedEdge.collect(o, io);
    const { project, inventory: { manifests, convention }, plan } = o;
    const current = await read(io, o, "/v1/global-config/" + o.edgeConfigId, z.object({
      ...noPages, ownerId: z.literal(o.teamId), id: z.literal(o.edgeConfigId), digest: id, itemCount: count.max(24),
      createdAt: ms, updatedAt: ms,
    }));
    const selected = manifests.find(m => m.digest === current.digest && m.updatedAt === current.updatedAt);
    const capturedAt = Math.floor(current.updatedAt / 1000);
    requireEvidence(selected && selected.rows.length === current.itemCount && current.createdAt <= current.updatedAt &&
      capturedAt <= io.now);
    const manifest = ({ release, rows }) => ({ project, release, convention, complete: true, rows });
    const fields = { project, revised: manifest(selected), ...(plan && { plan }) };
    if (o.track) return trackedEdge.collect(trackedEdge.config.parse({ ...fields, track: o.track, capturedAt }), io);
    const prior = manifests.find(m => m.release === o.baselineRelease);
    requireEvidence(current.createdAt <= prior.updatedAt && prior.updatedAt < current.updatedAt);
    return trackedEdge.collect(edge.config.parse({ ...fields, baseline: manifest(prior) }), io);
  },
};

const stageLimit = 24, groupLimit = 88, flagLimit = 96;
const groupStates = ["planned", "unexpected", "unverified", "not_applied", "difference"];
const flagStates = ["planned", "unexpected", "unverified", "not_applied"];
function rowSummary(states) {
  return object({ totalRows: count, omittedRows: count.positive(),
    ...(states && { byState: object(Object.fromEntries(states.map(state => [state, count]))) }) }).optional();
}
function boundedRows(rows, limit, states) {
  if (rows.length <= limit) return { rows };
  const byState = states && Object.fromEntries(states.map(state => [state, rows.filter(r => r.state === state).length]));
  return { rows: rows.slice(0, limit), rowSummary: {
    totalRows: rows.length, omittedRows: rows.length - limit, ...(states && { byState }),
  } };
}

const cache = z.enum(["hit", "miss", "unknown"]);
const build = object({ project: alias, revision: alias, build: alias, at: time, command: alias,
  environment: alias, profile: alias, cache,
  stages: keyed(object({ stage: alias, seconds: count.max(86400) }), "stage", 12, 1) });
const instant = z.iso.datetime({ offset: true }).refine(s => Number.isFinite(Date.parse(s)));
const timing = { started_at: instant, completed_at: instant, status: z.literal("completed"), conclusion: z.literal("success") };
const job = object({ id: z.int().positive(), head_sha: sha, ...timing,
  steps: keyed(object({ name: z.string().min(1).max(256), number: z.int().positive().optional(), ...timing }), "name", 12, 1) })
  .refine(j => Date.parse(j.started_at) <= Date.parse(j.completed_at) && j.steps.every(s =>
    Date.parse(s.started_at) >= Date.parse(j.started_at) && Date.parse(s.completed_at) <= Date.parse(j.completed_at) &&
    Date.parse(s.completed_at) >= Date.parse(s.started_at) && (Date.parse(s.completed_at) - Date.parse(s.started_at)) % 1000 === 0));
const jobs = object({ project: alias, command: alias, environment: alias, profile: alias,
  jobId: z.int().positive(), jobs: keyed(job, "id", 32, 1) }).transform(({ jobId, jobs, ...scope }) => ({
    project: scope.project, build: hash(String(jobId)), records: jobs.map(j => ({ ...scope, build: hash(String(j.id)),
      at: Math.floor(Date.parse(j.completed_at) / 1000), revision: hash(j.head_sha), cache: "unknown",
      stages: j.steps.map(s => ({ stage: hash(s.name), seconds: (Date.parse(s.completed_at) - Date.parse(s.started_at)) / 1000 })),
    })),
  }));
const buildOptions = object({ project: alias, build: alias, records: keyed(build, "build", 32, 1) });
function median(values) {
  values.sort((a, b) => a - b);
  const n = values.length;
  return (values[Math.floor((n-1)/2)] + values[Math.floor(n/2)]) / 2;
}
// Removing the fastest or slowest sample bounds every single omission.
function stageSensitivity(samples, seconds) {
  if (samples.length < 4) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const minDeltaSeconds = seconds - median(sorted.slice(1));
  const maxDeltaSeconds = seconds - median(sorted.slice(0, -1));
  return { minDeltaSeconds, maxDeltaSeconds, alwaysSlower: minDeltaSeconds > 0 };
}
const selectedBuilds = object({ source: z.literal("deployments"), ...scope, project: alias,
  deploymentId, compareIds: list(deploymentId, 31, 1) }).refine(o => distinct([o.deploymentId, ...o.compareIds]));
const buildCommand = z.string().min(1).max(4096).refine(v => v.trim().length > 0);
const buildRuntime = z.string().regex(/^\d{1,2}\.x$/);
const elapsed = count.max(86400000);
// Both native measurements begin at BUILDING. They can overlap and must
// never be summed or substituted with the rounded billing duration.
async function deploymentTimings(o, io) {
  const records = [];
  for (const key of [o.deploymentId, ...o.compareIds]) {
    const d = await read(io, o, "/v13/deployments/" + key, z.object({
      ...noPages, ...owner(o), id: z.literal(key), deletedAt: z.null().optional(), buildSkipped: z.literal(false),
      readyState: z.literal("READY"), target: z.enum(["production", "staging"]).nullable(),
      customEnvironment: z.null().optional(), gitSource: z.object({ sha }),
      projectSettings: z.object({ buildCommand, installCommand: buildCommand.nullable(),
        framework: id.nullable(), nodeVersion: buildRuntime }),
      nodeVersion: buildRuntime.optional(), resourceConfig: z.object({ buildMachine: id }),
      createdAt: ms, buildingAt: ms, ready: ms, buildContainerFinishedAt: ms.optional(), prebuilt: z.literal(false).optional(),
      duration: z.object({ startTime: ms, endTime: ms, timeToReady: elapsed, timeToContainerExit: elapsed }),
    }), { withGitRepoInfo: "true" });
    const { startTime, endTime, timeToReady, timeToContainerExit } = d.duration;
    const at = Math.floor(Math.max(endTime, d.ready) / 1000);
    requireEvidence(d.createdAt <= startTime && startTime === d.buildingAt && startTime + timeToReady === d.ready &&
      startTime + timeToContainerExit === endTime && at <= io.now &&
      (d.buildContainerFinishedAt === undefined || d.buildContainerFinishedAt === endTime));
    const settings = d.projectSettings;
    records.push({ project: o.project, build: hash(key), revision: hash(d.gitSource.sha), at,
      command: hash(JSON.stringify([settings.buildCommand, settings.installCommand])),
      environment: d.target ?? "preview", cache: "unknown",
      profile: hash(JSON.stringify([d.resourceConfig.buildMachine, settings.framework, d.nodeVersion ?? settings.nodeVersion])),
      stages: [{ stage: "building_to_ready", seconds: Math.floor(timeToReady / 1000) },
        { stage: "building_to_exit", seconds: Math.floor(timeToContainerExit / 1000) }],
    });
  }
  return buildOptions.parse({ project: o.project, build: hash(o.deploymentId), records });
}
const builds = {
  name: "vercel_build_stage_regression", kind: "local",
  kinds: ["local", "direct"], kindFor: o => o.source === "deployments" ? "direct" : "local",
  description: "Which timed stage slowed versus earlier comparable builds? Cache observations are independent.",
  config: buildOptions.or(jobs.pipe(buildOptions)).or(selectedBuilds),
  evidenceFields: ["records", "jobs"],
  answer: object({ project: alias, revision: alias, build: alias, cache, excluded: count, rowSummary: rowSummary(),
    cohort: list(object({ build: alias, revision: alias, cache }), 31),
    sensitivity: list(object({ stage: alias, basis: z.enum(["same_cache", "all"]),
      samples: count.max(31), leaveOneOut: object({ minDeltaSeconds: z.number().min(-86400).max(86400),
        maxDeltaSeconds: z.number().min(-86400).max(86400), alwaysSlower: boolean }).nullable() }), 12).optional(),
    rows: list(object({ stage: alias, seconds: count.nullable(), samples: count,
      medianSeconds: z.number().nullable(), deltaSeconds: z.number().nullable(),
      sameCache: object({ samples: count, medianSeconds: z.number().nullable(), deltaSeconds: z.number().nullable() }).optional() }), stageLimit) }),
  async collect(o, io) {
    if (o.source === "deployments") o = await deploymentTimings(o, io);
    const current = o.records.find(b => b.build === o.build);
    requireEvidence(current && o.records.every(b => b.project === o.project && b.at <= io.now));
    const cohort = o.records.filter(b => b.at < current.at && b.command === current.command &&
      b.profile === current.profile && b.environment === current.environment);
    const stages = union(...[current, ...cohort].map(b => b.stages.map(s => s.stage)));
    const sensitivity = [];
    const rows = stages.map(stage => {
      const value = b => b.stages.find(s => s.stage === stage)?.seconds;
      const samples = cohort.map(value).filter(n => n !== undefined);
      const medianSeconds = samples.length >= 3 ? median(samples) : null;
      const seconds = value(current) ?? null;
      const matched = cohort.filter(b => b.cache === current.cache).map(value).filter(n => n !== undefined);
      const typical = matched.length >= 3 ? median(matched) : null;
      if (seconds !== null) {
        const sameCache = current.cache !== "unknown";
        const baseline = sameCache ? matched : samples;
        sensitivity.push({ stage, basis: sameCache ? "same_cache" : "all", samples: baseline.length,
          leaveOneOut: stageSensitivity(baseline, seconds) });
      }
      return { stage, seconds, samples: samples.length, medianSeconds,
        ...(current.cache !== "unknown" && { sameCache: { samples: matched.length, medianSeconds: typical,
          deltaSeconds: typical === null || seconds === null ? null : seconds - typical } }),
        deltaSeconds: medianSeconds === null || seconds === null ? null : seconds - medianSeconds };
    }).sort((a, b) => (b.deltaSeconds ?? -Infinity) - (a.deltaSeconds ?? -Infinity));
    // Keep every current stage when sparse historical observations tie on a null delta.
    if (rows.length > stageLimit) rows.sort((a, b) => Number(a.seconds === null) - Number(b.seconds === null));
    return { project: o.project, revision: current.revision, build: current.build, cache: current.cache,
      excluded: o.records.length - 1 - cohort.length,
      sensitivity: sensitivity.sort((a, b) => (b.leaveOneOut?.minDeltaSeconds ?? -Infinity) -
        (a.leaveOneOut?.minDeltaSeconds ?? -Infinity)),
      cohort: cohort.map(({ revision, build, cache }) => ({ revision, build, cache })), ...boundedRows(rows, stageLimit) };
  },
};

const exception = object({ exception: alias, revision: alias.optional(), reference: z.enum(["known", "missing", "unknown"]) });
const approval = object({ project: alias, exception: alias, revision: alias.optional(), owner: alias.nullable(), approvedAt: time,
  expiresAt: time.nullable() }).refine(a => a.expiresAt === null || a.expiresAt > a.approvedAt);
const termApproval = object({ project: alias, exception: alias, revision: alias.optional(), owner: alias.nullable(), approvedAt: time,
  validSeconds: z.int().positive() }).transform(({ validSeconds, ...a }) => ({
    ...a, expiresAt: a.approvedAt + validSeconds,
  })).pipe(approval);
// A tie remains ambiguous in the register. Ask separately whether every
// choice at that timestamp would produce the same review decision.
function approvalHistory(row, matches, at, complete) {
  const latestAt = matches[0]?.approvedAt;
  const latest = matches.filter(a => a.approvedAt === latestAt);
  const variants = new Set(latest.map(a => JSON.stringify([a.revision, a.owner, a.expiresAt])));
  const qualifies = a => !!row.revision && a.revision === row.revision && !!a.owner &&
    a.expiresAt !== null && a.expiresAt > at;
  const eligible = latest.filter(qualifies).length;
  const reviewIfTieResolved = row.reference !== "known" || !row.revision ? true : !complete ? null
    : !eligible ? true : eligible === latest.length ? false : null;
  const older = matches.slice(latest.length);
  const priorTerms = new Set(older.filter(a => a.approvedAt === older[0].approvedAt).map(a => a.expiresAt));
  const [priorEnd] = priorTerms;
  return { exception: row.exception, latestCount: latest.length, distinctLatest: variants.size,
    reviewIfTieResolved, lastSupersededMatchAt: older.find(qualifies)?.approvedAt ?? null,
    priorTermGapSeconds: complete && priorTerms.size === 1 && priorEnd !== null ? Math.max(0, latestAt - priorEnd) : null };
}
const exceptions = {
  name: "vercel_exception_approval_review", kind: "local",
  description: "Which documented project exceptions lack a current approval, owner or reference? No enforcement claims.",
  config: object({ project: alias, capture: object({ project: alias, at: time,
    complete: boolean, exceptions: keyed(exception, "exception") }),
    approvals: list(approval.or(termApproval), 128), approvalsComplete: boolean }),
  evidenceFields: ["capture", "approvals", "approvalsComplete"],
  answer: object({ project: alias, at: time, complete: boolean, review: list(alias),
    approvalHistory: list(object({ exception: alias, latestCount: count.max(128), distinctLatest: count.max(128),
      reviewIfTieResolved: boolean.nullable(), lastSupersededMatchAt: time.nullable(), priorTermGapSeconds: time.nullable() })).optional(),
    rows: list(exception.extend({ approvalRevision: alias.nullable(),
      scopeMatch: boolean.nullable(), owner: alias.nullable(), approvedAt: time.nullable(), expiresAt: time.nullable(),
      approval: z.enum(["current", "expired", "missing", "unknown_expiry", "incomplete_history", "ambiguous"]) })) }),
  async collect(o, io) {
    const { at, project } = o.capture;
    requireEvidence(project === o.project && at <= io.now);
    const history = [];
    const rows = o.capture.exceptions.map(row => {
      const matches = o.approvals.filter(a => a.project === project && a.exception === row.exception &&
        a.approvedAt <= at).sort((a, b) => b.approvedAt - a.approvedAt);
      const tied = matches.length > 1 && matches[0].approvedAt === matches[1].approvedAt;
      history.push(approvalHistory(row, matches, at, o.approvalsComplete));
      const a = tied ? null : matches[0];
      const approval = tied ? "ambiguous" : !o.approvalsComplete ? "incomplete_history" : !a ? "missing"
        : a.expiresAt === null ? "unknown_expiry" : a.expiresAt <= at ? "expired" : "current";
      const scopeMatch = row.revision && a?.revision ? row.revision === a.revision : null;
      return { ...row, approval, approvalRevision: a?.revision ?? null, scopeMatch,
        owner: a?.owner ?? null, approvedAt: a?.approvedAt ?? null, expiresAt: a?.expiresAt ?? null };
    });
    return { project, at, complete: o.capture.complete && o.approvalsComplete, rows, approvalHistory: history,
      review: rows.filter(r => r.approval !== "current" || r.scopeMatch !== true || !r.owner || r.reference !== "known").map(r => r.exception) };
  },
};

const switches = keyed(object({ control: alias, project: alias, value: boolean.nullable() }), "control");
const capture = object({ project: alias, at: time, controls: switches });
const policy = object({ project: alias, revision: alias, start: time, end: time, controls: switches })
  .refine(p => p.start < p.end);
const reading = object({ observed: boolean.nullable(), required: boolean.nullable(), policy: alias.nullable() });
// Include both capture seconds, even when a new policy starts exactly at
// the second review. Only interval boundaries can change the active set.
function policyTimeline({ project, baseline, revised, policies }, keys) {
  const start = baseline.at, end = revised.at + 1;
  const windows = policies.filter(p => p.project === project && p.start < end && p.end > start);
  const boundaries = [...new Set([start, end, ...windows.flatMap(p =>
    [Math.max(start, p.start), Math.min(end, p.end)])])].sort((a, b) => a - b);
  const spans = [];
  let gapSeconds = 0, overlapSeconds = 0, firstGapAt = null, firstOverlapAt = null;
  for (let i = 0; i + 1 < boundaries.length; i++) {
    const at = boundaries[i], seconds = boundaries[i + 1] - at;
    const active = windows.filter(p => p.start <= at && at < p.end);
    if (!active.length) {
      gapSeconds += seconds;
      firstGapAt ??= at;
    } else if (active.length > 1) {
      overlapSeconds += seconds;
      firstOverlapAt ??= at;
    }
    spans.push({ at, values: index(active.length === 1 ? active[0].controls : [], "control") });
  }
  // Intermediate revisions can mention controls absent from both captures.
  const controls = union(keys, ...windows.map(p => p.controls.map(c => c.control)));
  const changed = [];
  let minimumChanges = 0, controlsWithUnknowns = 0;
  for (const control of controls) {
    let previous = null, changes = 0, firstDifferentAt = null;
    const values = spans.map(({ at, values }) => {
      const row = values.get(control);
      const value = row?.project === project ? row.value : null;
      // Unknown spans cannot erase a difference between known observations.
      if (value !== null) {
        if (previous !== null && previous !== value) {
          changes++;
          firstDifferentAt ??= at;
        }
        previous = value;
      }
      return value;
    });
    if (values.includes(null)) controlsWithUnknowns++;
    if (!changes) continue;
    minimumChanges += changes;
    const returned = values[0] === null || values.at(-1) === null ? null : values[0] === values.at(-1);
    changed.push({ control, minimumChanges: changes, firstDifferentAt, returned });
  }
  changed.sort((a, b) => Number(b.returned) - Number(a.returned) ||
    b.minimumChanges - a.minimumChanges || byName(a.control, b.control));
  return { gapSeconds, overlapSeconds, firstGapAt, firstOverlapAt, controlsWithUnknowns,
    minimumChanges, changedControls: changed.length, returnedControls: changed.filter(c => c.returned).length,
    examples: changed.slice(0, 8) };
}
const controls = {
  name: "vercel_control_policy_history", kind: "local",
  description: "Which configuration changes followed the policy effective at each review? No incident attribution.",
  config: object({ project: alias, baseline: capture, revised: capture, policies: list(policy, 24) }),
  evidenceFields: ["baseline", "revised", "policies"],
  answer: object({ project: alias, from: time, through: time,
    policyTimeline: object({ gapSeconds: count.max(4102444800), overlapSeconds: count.max(4102444800),
      firstGapAt: time.nullable(), firstOverlapAt: time.nullable(), controlsWithUnknowns: count.max(624),
      minimumChanges: count.max(624 * 48), changedControls: count.max(624), returnedControls: count.max(624),
      examples: list(object({ control: alias, minimumChanges: count.positive().max(48),
        firstDifferentAt: time, returned: boolean.nullable() }), 8) }).optional(),
    rows: list(object({ control: alias, before: reading, after: reading,
      resolution: z.enum(["control_changed", "requirement_changed"]).optional(), state: z.enum([
      "identity_mismatch", "inconclusive", "planned_change", "aligned", "new_deviation",
      "persistent_deviation", "resolved", "deviation_without_history"]) }), 48) }),
  async collect(o, io) {
    const { project, baseline, revised } = o;
    requireEvidence(baseline.project === project && revised.project === project &&
      baseline.at < revised.at && revised.at <= io.now);
    function resolve(c) {
      const applicable = o.policies.filter(p => p.project === project && p.start <= c.at && c.at < p.end);
      const policy = applicable.length === 1 ? applicable[0] : null;
      return { policy, actual: index(c.controls, "control"), wanted: index(policy?.controls ?? [], "control") };
    }
    const a = resolve(baseline), b = resolve(revised);
    const keys = union(...[a, b].flatMap(s => [[...s.actual.keys()], [...s.wanted.keys()]]));
    requireEvidence(keys.length <= 48);
    const rows = keys.map(control => {
      let mismatch = false;
      function sample(s) {
        function scoped(row) {
          if (row && row.project !== project) { mismatch = true; return null; }
          return row?.value ?? null;
        }
        return { observed: scoped(s.actual.get(control)), required: scoped(s.wanted.get(control)),
          policy: s.policy?.revision ?? null };
      }
      const before = sample(a), after = sample(b);
      const known = r => r.observed !== null && r.required !== null;
      const deviated = r => r.observed !== r.required;
      const state = mismatch ? "identity_mismatch" : !known(after) ? "inconclusive"
        : !known(before) ? deviated(after) ? "deviation_without_history" : "inconclusive"
        : deviated(after) ? deviated(before) ? "persistent_deviation" : "new_deviation"
        : deviated(before) ? "resolved" : before.observed === after.observed ? "aligned" : "planned_change";
      return { control, before, after, state, ...(state === "resolved" && {
        resolution: before.observed !== after.observed ? "control_changed" : "requirement_changed",
      }) };
    });
    return { project, from: baseline.at, through: revised.at, rows, policyTimeline: policyTimeline(o, keys) };
  },
};

const method = z.enum(["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"]);
const methods = list(method, 7).refine(distinct);
const route = object({ route: alias, methods, destination: alias, type: alias });
const report = object({ project: alias, manifest: alias, at: time, complete: boolean.optional(), rows: keyed(object({
  route: alias, methods: methods.nullable(), destination: alias.nullable(), type: alias.nullable(),
}), "route") });
const comparison = z.enum(["new", "persistent", "without_history", "resolved", "aligned", "unknown"]);
const reportState = z.enum(["matches", "differs", "absent", "unknown"]);
const sameField = (a, b) => Array.isArray(a) ? a.length === b.length && a.every(m => b.includes(m)) : a === b;
// Can we reproduce the approved records without mixing fields from
// different captures? A known difference rules out that whole record.
function reportFit(o, left, right) {
  const all = values => values.includes(false) ? false : values.includes(null) ? null : true;
  const either = (a, b) => a || b ? true : a === null || b === null ? null : false;
  const records = o.approved.map(expected => {
    function compareFields(row, complete) {
      const fields = ["methods", "type", "destination"].map(field => !row && complete ? false
        : row?.[field] == null ? null : sameField(row[field], expected[field]));
      const matches = all(fields);
      return { fields, matches, state: !row && complete ? "absent"
        : matches === null ? "unknown" : matches ? "matches" : "differs" };
    }
    const a = compareFields(left.get(expected.route), o.baseline.complete);
    const b = compareFields(right.get(expected.route), o.revised.complete);
    return { route: expected.route, baseline: a.state, revised: b.state,
      eitherRecord: either(a.matches, b.matches), byField: all(a.fields.map((m, i) => either(m, b.fields[i]))) };
  });
  const fits = side => all(records.map(r => r[side] === "unknown" ? null : r[side] === "matches"));
  return { oneReport: either(fits("baseline"), fits("revised")), byRoute: all(records.map(r => r.eitherRecord)),
    byField: all(records.map(r => r.byField)), records };
}
const routes = {
  name: "vercel_route_manifest_history", kind: "local",
  description: "Which route fields diverge and which routes fall outside the manifest? Configuration records only.",
  config: object({ project: alias, manifest: alias, approved: keyed(route, "route", 24, 1),
    baseline: report, revised: report }),
  evidenceFields: ["approved", "baseline", "revised"],
  answer: object({ project: alias, manifest: alias, from: time, through: time,
    baselineComplete: boolean.optional(), revisedComplete: boolean.optional(),
    outsideManifest: list(object({ route: alias, state: comparison.exclude(["aligned"]) }), 48).optional(),
    reportFit: object({ oneReport: boolean.nullable(), byRoute: boolean.nullable(), byField: boolean.nullable(),
      records: list(object({ route: alias, baseline: reportState, revised: reportState,
        eitherRecord: boolean.nullable(), byField: boolean.nullable() })) }).optional(),
    rows: list(object({ route: alias, methods: comparison, destination: comparison, type: comparison,
      missing: methods.nullable(), extra: methods.nullable() })) }),
  async collect(o, io) {
    requireEvidence([o.baseline, o.revised].every(c => c.project === o.project && c.manifest === o.manifest) &&
      o.baseline.at < o.revised.at && o.revised.at <= io.now);
    const rows = o.approved.map(expected => {
      const a = o.baseline.rows.find(r => r.route === expected.route);
      const b = o.revised.rows.find(r => r.route === expected.route);
      function assess(field) {
        const matches = r => sameField(r[field], expected[field]);
        if (b?.[field] == null) return "unknown";
        if (a?.[field] == null) return matches(b) ? "aligned" : "without_history";
        return matches(b) ? matches(a) ? "aligned" : "resolved" : matches(a) ? "new" : "persistent";
      }
      return { route: expected.route, methods: assess("methods"), destination: assess("destination"), type: assess("type"),
        missing: b?.methods ? expected.methods.filter(m => !b.methods.includes(m)) : null,
        extra: b?.methods?.filter(m => !expected.methods.includes(m)) ?? null };
    });
    // A report without a coverage statement establishes presence only.
    const baselineComplete = o.baseline.complete === true, revisedComplete = o.revised.complete === true;
    const approved = index(o.approved, "route");
    const left = index(o.baseline.rows, "route"), right = index(o.revised.rows, "route");
    const outsideManifest = union([...left.keys()], [...right.keys()]).filter(key => !approved.has(key))
      .map(route => ({ route, state: !left.has(route) ? baselineComplete ? "new" : "without_history"
        : right.has(route) ? "persistent" : revisedComplete ? "resolved" : "unknown" }));
    return { project: o.project, manifest: o.manifest, from: o.baseline.at, through: o.revised.at,
      baselineComplete, revisedComplete, outsideManifest, rows, reportFit: reportFit(o, left, right) };
  },
};

const noPages = { pagination: z.never().optional() };
const owner = o => ({ ownerId: z.literal(o.teamId), projectId: z.literal(o.projectId) });
async function deployment(o, io, key) {
  return read(io, o, "/v13/deployments/" + key, z.object({
    ...owner(o), id: z.literal(key), target: z.enum(["production", "staging"]).nullable(),
    customEnvironment: z.null().optional(), gitSource: z.object({ sha: sha.optional() }).optional(),
  }), { withGitRepoInfo: "true" });
}

// These reads describe the deployment record at creation. READY is a build
// state, not proof that this release was promoted or served any traffic.
const releaseScope = { ...scope, project: alias, target: z.enum(["production", "staging"]).nullable() };
const releaseModes = { kinds: ["local", "hybrid"], kindFor: o => o.projectId ? "hybrid" : "local" };
async function releaseRecord(o, io, key, fields) {
  const record = await read(io, o, "/v13/deployments/" + key, z.object({
    ...owner(o), id: z.literal(key), target: z.literal(o.target), customEnvironment: z.null().optional(),
    readyState: z.literal("READY"), createdAt: ms, ready: ms.optional(), deletedAt: z.null().optional(),
    ...noPages, ...fields,
  }));
  const at = Math.floor(record.createdAt / 1000);
  requireEvidence(at <= io.now && (record.ready === undefined ||
    (record.createdAt <= record.ready && Math.floor(record.ready / 1000) <= io.now)));
  return { ...record, at };
}

// Deployment metadata is operator-authored. A missing register must never
// become an empty list. Use aliases from the independent ledger only.
const declaredExceptions = z.tuple([boolean, list(z.tuple([alias, alias.nullable(), exception.shape.reference]))]);
const releaseExceptions = {
  ...exceptions, ...releaseModes,
  config: exceptions.config.or(object({ ...releaseScope, deploymentId,
    approvals: exceptions.config.shape.approvals, approvalsComplete: boolean,
  }).refine(o => o.approvals.every(a => a.project === o.project &&
    !a.exception.startsWith("ref_") && !a.revision?.startsWith("ref_")))),
  async collect(o, io) {
    if (!o.deploymentId) return exceptions.collect(o, io);
    const { at, meta } = await releaseRecord(o, io, o.deploymentId, {
      meta: z.object({ releaseExceptionsV1: z.string().min(1).max(4096) }),
    });
    let declaration;
    try { declaration = JSON.parse(meta.releaseExceptionsV1); }
    catch { throw new Error("Invalid exception register"); }
    const [complete, rows] = declaredExceptions.parse(declaration);
    const capture = { project: o.project, at, complete, exceptions: rows.map(([key, revision, reference]) => {
      const linked = o.approvals.filter(a => a.exception === key);
      return { exception: linked[0]?.exception ?? hash(key), reference,
        ...(revision && { revision: linked.find(a => a.revision === revision)?.revision ?? hash(revision) }) };
    }) };
    return exceptions.collect(exceptions.config.parse({
      project: o.project, capture, approvals: o.approvals, approvalsComplete: o.approvalsComplete,
    }), io);
  },
};

// Reuse the local capture and checkpoint contracts. API histories are scoped
// to the exact account, project, target and selected comparison fields.
function releaseHistory(entry, selection, projectRecord) {
  const local = withPrevious(entry);
  const api = object({ ...releaseScope, ...selection, revisedId: deploymentId,
    baselineId: deploymentId.optional(), track: track.optional(),
  }).refine(o => !!o.baselineId !== !!o.track && o.baselineId !== o.revisedId);
  return { ...local, ...releaseModes,
    config: local.config.or(api),
    historyKey(o) {
      if (!o.projectId) return local.historyKey(o);
      const { revisedId, policies, ...stream } = o;
      return o.track ? stream : null;
    },
    async collect(o, io) {
      if (!o.projectId) return local.collect(o, io);
      const pair = { project: o.project, ...(o.policies ? { policies: o.policies } : {
        manifest: o.manifest, approved: o.approved.map(({ route, methods, type, dest }) =>
          ({ route, methods, type, destination: hash(dest) })),
      }) };
      if (o.track) pair.track = o.track;
      else pair.baseline = await projectRecord(o, io, o.baselineId);
      pair.revised = await projectRecord(o, io, o.revisedId);
      return local.collect(local.config.parse(pair), io);
    },
  };
}

const releaseSwitch = z.enum(["prebuilt", "previewCommentsEnabled", "connectBuildsEnabled"]);
const releaseControls = releaseHistory(controls, {
  settings: list(releaseSwitch, 3, 1).refine(distinct), policies: controls.config.shape.policies,
}, async (o, io, key) => {
  const fields = Object.fromEntries(o.settings.map(name => [name, boolean.optional()]));
  const record = await releaseRecord(o, io, key, fields);
  return { project: o.project, at: record.at, controls: o.settings.map(control =>
    ({ project: o.project, control, value: record[control] ?? null })) };
});

// A handler changes the phase of following Source records. Compare exact src
// strings only, never evaluate a pattern or follow a destination.
const handler = z.enum(["rewrite", "filesystem", "resource", "miss", "hit", "error"]);
const expression = z.string().min(1).max(4096);
const routingRule = z.union([
  z.object({ handle: handler, src: expression.optional(), dest: expression.optional(), methods: z.never().optional() }),
  z.object({ handle: z.never().optional(), src: expression, dest: expression.optional(), methods: methods.optional() }),
]);
const releaseRoutes = releaseHistory(routes, {
  manifest: alias, approved: keyed(object({ route: alias.refine(s => !s.startsWith("ref_")),
    src: expression, dest: expression, type: handler.or(z.literal("initial")), methods,
  }), "route", 24, 1).refine(rows => unique(rows, "src")),
}, async (o, io, key) => {
  const record = await releaseRecord(o, io, key, { routes: list(routingRule, 128) });
  const approved = index(o.approved, "src"), rows = [];
  let type = "initial";
  for (const rule of record.routes) {
    if (rule.handle) { type = rule.handle; continue; }
    rows.push({ route: approved.get(rule.src)?.route ?? hash(rule.src), type,
      destination: rule.dest === undefined ? null : hash(rule.dest), methods: rule.methods ?? null });
  }
  // The REST schema does not promise a complete project route inventory.
  return { project: o.project, manifest: o.manifest, at: record.at, complete: false, rows };
});

const roles = z.enum(["ADMIN", "PROJECT_DEVELOPER", "PROJECT_GUEST", "PROJECT_VIEWER"]);
const teamRoles = z.enum(["BILLING", "CONTRIBUTOR", "DEVELOPER", "MEMBER", "OWNER", "SECURITY", "VIEWER", "VIEWER_FOR_PLUS"]);
const role = z.union([roles, teamRoles]);
const category = z.enum(["members", "projects"]);
async function assignments(io, o, groupId) {
  const path = "/v1/access-groups/" + groupId;
  const group = await read(io, o, path, z.object({ accessGroupId: z.literal(groupId), teamId: z.literal(o.teamId),
    membersCount: count, projectsCount: count }));
  const result = {};
  for (const type of ["members", "projects"]) {
    const row = type === "members" ? z.object({ uid: id, teamRole: teamRoles }) : z.object({ projectId, role: roles });
    const items = new Map(), seen = new Set();
    let next = null;
    for (let page = 0; page < 3; page++) {
      const response = await read(io, o, path + "/" + type, z.object({
        [type]: list(row, 10), pagination: z.object({ count, next: z.string().min(1).max(512).nullable() }),
      }), { limit: "10", ...(next ? { next } : {}) });
      requireEvidence(response[type].length === response.pagination.count);
      for (const r of response[type]) {
        const key = r.uid ?? r.projectId;
        requireEvidence(!items.has(key));
        items.set(key, r.teamRole ?? r.role);
      }
      next = response.pagination.next;
      if (!next) break;
      requireEvidence(!seen.has(next) && response[type].length > 0);
      seen.add(next);
    }
    result[type] = { items, complete: !next && items.size === group[type + "Count"] };
  }
  return result;
}
const planItem = object({ type: category, id, from: role.nullable(), to: role.nullable() })
  .refine(row => row.from !== row.to && [row.from, row.to].every(value => value === null ||
    (row.type === "members" ? teamRoles : roles).safeParse(value).success));
// Compute exact planned transitions from two explicitly complete approved
// inventories. Live observations never stand in for either side of a plan.
function transitions(left, right, key, value, absent) {
  const a = index(left, key), b = index(right, key);
  return union([...a.keys()], [...b.keys()]).map(k => ({
    [key]: k, from: a.has(k) ? value(a.get(k)) : absent, to: b.has(k) ? value(b.get(k)) : absent,
  })).filter(row => row.from !== row.to);
}
const groupState = object({ complete: z.literal(true),
  members: keyed(object({ id, role: teamRoles }), "id", 30),
  projects: keyed(object({ id: projectId, role: roles }), "id", 30) });
const groupPlan = list(planItem, 32);
const approvedGroups = object({ teamId, sourceId: id, destinationId: id, before: groupState, after: groupState });
// Model only the member × project rows contributed by each group. A team
// role is not a project role and other sources of access are out of scope.
function assignmentImpact(a, b) {
  const complete = [a, b].every(g => g.members.complete && g.projects.complete);
  const members = union([...a.members.items.keys()], [...b.members.items.keys()]);
  const projects = union([...a.projects.items.keys()], [...b.projects.items.keys()]);
  const result = { complete, added: 0, removed: 0, roleChanged: 0, examples: [],
    differencesIfMembersMatched: null, differencesIfProjectsMatched: null };
  for (const member of members) for (const project of projects) {
    function assignment(g) {
      if ((!g.members.items.has(member) && g.members.complete) ||
          (!g.projects.items.has(project) && g.projects.complete)) return null;
      return g.members.items.has(member) ? g.projects.items.get(project) : undefined;
    }
    const from = assignment(a), to = assignment(b);
    if (from === undefined || to === undefined || from === to) continue;
    result[from === null ? "added" : to === null ? "removed" : "roleChanged"]++;
    if (result.examples.length < 3) result.examples.push({ member: hash(member), project: hash(project), from, to });
  }
  if (complete) {
    result.differencesIfMembersMatched = a.members.items.size *
      projects.filter(k => a.projects.items.get(k) !== b.projects.items.get(k)).length;
    result.differencesIfProjectsMatched = a.projects.items.size *
      members.filter(k => a.members.items.has(k) !== b.members.items.has(k)).length;
  }
  return result;
}
const groups = {
  name: "vercel_group_assignment_plan", kind: "hybrid", evidenceFields: ["plan", "approvedGroups"],
  description: "Which assignments differ between groups or from each complete approved inventory?",
  config: object({ teamId, sourceId: id, destinationId: id, plan: groupPlan.optional(), approvedGroups: approvedGroups.optional() })
    .refine(o => !o.approvedGroups || (!o.plan && ["teamId", "sourceId", "destinationId"].every(k => o[k] === o.approvedGroups[k])))
    .transform(({ approvedGroups: approved, ...o }) => !approved ? o : ({ ...o, approvedGroups: approved,
      plan: ["members", "projects"].flatMap(type => transitions(approved.before[type], approved.after[type],
        "id", r => r.role, null).map(row => ({ type, ...row }))),
    })).pipe(object({ teamId, sourceId: id, destinationId: id, plan: groupPlan.optional(), approvedGroups: approvedGroups.optional() }))
    .refine(o => o.sourceId !== o.destinationId && distinct((o.plan ?? []).map(r => r.type + ":" + r.id))),
  answer: object({ coverage: list(object({ type: category, sourceComplete: boolean, destinationComplete: boolean }), 2),
    stateDifferences: list(object({ group: z.enum(["source", "destination"]), type: category, subject: alias,
      expected: role.nullable(), observed: role.nullable().or(z.literal("unknown")) }), 240).optional(),
    assignmentImpact: object({ complete: boolean, added: count.max(900), removed: count.max(900),
      roleChanged: count.max(900), differencesIfMembersMatched: count.max(1800).nullable(),
      differencesIfProjectsMatched: count.max(1800).nullable(),
      examples: list(object({ member: alias, project: alias, from: roles.nullable(), to: roles.nullable() }), 3) }).optional(),
    rowSummary: rowSummary(groupStates),
    rows: list(object({ type: category, subject: alias, from: role.nullable(), to: role.nullable(),
      state: z.enum(groupStates) }), groupLimit) }),
  async collect(o, io) {
    const a = await assignments(io, o, o.sourceId), b = await assignments(io, o, o.destinationId);
    const coverage = [], rows = [], stateDifferences = [];
    for (const type of ["members", "projects"]) {
      const left = a[type], right = b[type], plan = index((o.plan ?? []).filter(r => r.type === type), "id");
      coverage.push({ type, sourceComplete: left.complete, destinationComplete: right.complete });
      if (o.approvedGroups) {
        for (const [group, snapshot, actual] of [["source", o.approvedGroups.before, left],
          ["destination", o.approvedGroups.after, right]]) {
          const approved = index(snapshot[type], "id");
          for (const key of union([...approved.keys()], [...actual.items.keys()])) {
            const expected = approved.get(key)?.role ?? null;
            const observed = actual.items.get(key) ?? (actual.complete ? null : "unknown");
            if (expected !== observed) stateDifferences.push({ group, type, subject: hash(key), expected, observed });
          }
        }
      }
      for (const key of union([...left.items.keys()], [...right.items.keys()], [...plan.keys()])) {
        const from = left.items.get(key) ?? null, to = right.items.get(key) ?? null, change = plan.get(key);
        if (from === to && !change) continue;
        const unknown = (from === null && !left.complete) || (to === null && !right.complete);
        const state = unknown ? "unverified" : !o.plan ? "difference" : from === to ? "not_applied"
          : change?.from === from && change?.to === to ? "planned" : "unexpected";
        rows.push({ type, subject: hash(key), from, to, state });
      }
    }
    return { coverage, assignmentImpact: assignmentImpact(a, b), ...boundedRows(rows, groupLimit, groupStates),
      ...(o.approvedGroups && { stateDifferences }) };
  },
};

const target = z.enum(["stage", "alias"]);
async function references(o, io) {
  const { rollingRelease: roll } = await read(io, o, "/v1/projects/" + o.projectId + "/rolling-release",
    z.object({ rollingRelease: z.object({ state: z.literal("ACTIVE"),
      activeStage: z.object({ index: count, targetPercentage: z.number().min(0).max(100) }),
      canaryDeployment: z.object({ id: deploymentId }), currentDeployment: z.object({ id: deploymentId }) }) }));
  const record = await read(io, o, "/v4/aliases/" + o.aliasId, z.object({ uid: z.literal(o.aliasId),
    projectId: z.literal(o.projectId), deploymentId: deploymentId.nullable(), deletedAt: z.null().optional(),
    redirect: z.null().optional(), microfrontends: z.never().optional() }), { projectId: o.projectId });
  return { stage: roll.activeStage.index, configuredPercent: roll.activeStage.targetPercentage,
    canary: roll.canaryDeployment.id, stable: roll.currentDeployment.id, alias: record.deploymentId };
}
// Replacing one reference with a fully verified approval leaves the other
// reference as the only remaining constraint. An unknown is never a pass.
function referenceScenarios(first, changed, rows) {
  if (changed.length) return { topology: "changed_during_read", ifStageMatched: null, ifAliasMatched: null,
    differentBuildSameRevision: [] };
  const topology = !first.alias ? "alias_unassigned" : first.alias === first.canary ? "alias_to_canary"
    : first.alias === first.stable ? "shared_stable" : "split";
  const outcome = ({ state }) => state === "inconclusive" ? null : state === "matches";
  return {
    topology, ifStageMatched: outcome(rows[1]), ifAliasMatched: outcome(rows[0]),
    differentBuildSameRevision: rows.filter(r => r.sameDeployment === false &&
      r.sameRevision && r.sameEnvironment).map(r => r.target),
  };
}
const rollback = {
  name: "vercel_canary_stable_references", kind: "hybrid",
  description: "Do the active rollout and alias still reference the approved stable deployment? No rollback is performed.",
  config: object({ ...scope, canaryId: deploymentId.or(z.literal("active")), aliasId: id,
    approved: object({ projectId, deploymentId, revision: sha, environment: z.enum(["production", "staging"]) }) })
    .refine(o => o.approved.projectId === o.projectId && o.approved.deploymentId !== o.canaryId),
  evidenceFields: ["approved"],
  answer: object({ stage: count, configuredPercent: z.number().min(0).max(100), conflicts: list(target, 2).nullable(),
    stability: z.enum(["stable", "unstable"]), changed: list(z.enum(["stage", "configuredPercent", "canary", "stable", "alias"]), 5),
    agreement: boolean.nullable(), initialCanary: alias,
    scenarios: object({
      topology: z.enum(["changed_during_read", "alias_unassigned", "alias_to_canary", "shared_stable", "split"]),
      ifStageMatched: boolean.nullable(), ifAliasMatched: boolean.nullable(),
      differentBuildSameRevision: list(target, 2),
    }).optional(),
    final: object({ stage: count, configuredPercent: z.number().min(0).max(100),
      canary: alias, stable: alias, alias: alias.nullable() }),
    rows: list(object({ target, deployment: alias.nullable(), sameDeployment: boolean.nullable(),
      sameRevision: boolean.nullable(), sameEnvironment: boolean.nullable(),
      state: z.enum(["matches", "conflict", "inconclusive"]) }), 2) }),
  async collect(o, io) {
    const first = await references(o, io);
    requireEvidence((o.canaryId === "active" || first.canary === o.canaryId) &&
      first.stable !== first.canary && first.canary !== o.approved.deploymentId);
    const rows = [], cache = new Map();
    for (const [target, key] of [["stage", first.stable], ["alias", first.alias]]) {
      if (key && !cache.has(key)) cache.set(key, await deployment(o, io, key));
      const d = cache.get(key);
      const sameDeployment = key === null ? null : key === o.approved.deploymentId;
      const sameRevision = d?.gitSource?.sha ? d.gitSource.sha === o.approved.revision : null;
      const sameEnvironment = d ? d.target === o.approved.environment : null;
      const facts = [sameDeployment, sameRevision, sameEnvironment];
      rows.push({ target, deployment: key && hash(key), sameDeployment, sameRevision, sameEnvironment,
        state: facts.includes(false) ? "conflict" : facts.includes(null) ? "inconclusive" : "matches" });
    }
    const last = await references(o, io);
    const changed = Object.keys(first).filter(k => first[k] !== last[k]);
    const conflicts = rows.filter(r => r.state === "conflict").map(r => r.target);
    return { stage: first.stage, configuredPercent: first.configuredPercent, rows, changed,
      scenarios: referenceScenarios(first, changed, rows),
      initialCanary: hash(first.canary), final: { stage: last.stage, configuredPercent: last.configuredPercent,
        canary: hash(last.canary), stable: hash(last.stable), alias: last.alias && hash(last.alias) },
      stability: changed.length ? "unstable" : "stable", conflicts: changed.length ? null : conflicts,
      agreement: changed.length ? null : conflicts.length ? false : rows.every(r => r.state === "matches") ? true : null };
  },
};

const conclusion = z.enum(["canceled", "failed", "neutral", "skipped", "succeeded", "timeout"]);
const required = keyed(object({ checkId: id, check: alias, budgetSeconds: count.max(86400) }), "checkId", 24, 1)
  .refine(rows => unique(rows, "check"));
// A result that completed after the latest creation cannot establish the
// outcome that was available when that attempt was created.
function attemptHistory(matches, latest, result, budgetMs, age) {
  if (!latest || matches.length < 2) return null;
  const prior = matches.slice(1);
  const settled = prior.filter(r => r.completedAt !== undefined && r.completedAt <= latest.createdAt);
  const earlierSuccess = settled.some(r => r.conclusion === "succeeded");
  const earlierFailure = settled.some(r => ["failed", "timeout"].includes(r.conclusion));
  const knownExecutionMs = matches.reduce((sum, r) => {
    if (r.startedAt === undefined) return sum;
    if (r.completedAt !== undefined) return sum + r.completedAt - r.startedAt;
    return r.status === "running" ? sum + age(r.startedAt) : sum;
  }, 0);
  const complete = matches.every(r => r.startedAt && r.completedAt);
  return {
    priorUnsettledOrUndated: prior.length - settled.length,
    outcome: result === "succeeded" && earlierFailure ? "recovered"
      : ["failed", "timeout"].includes(result) && earlierSuccess ? "regressed"
      : ["failed", "timeout"].includes(result) && earlierFailure ? "repeated_failure"
      : "no_proven_reversal",
    beforeLatestMs: latest.createdAt - matches.at(-1).createdAt,
    knownExecutionMs, complete,
    combinedExceedsOneBudget: knownExecutionMs > budgetMs ? true : complete ? false : null,
  };
}
const checks = {
  name: "vercel_required_check_attempts", kind: "hybrid",
  description: "Which required checks failed, are missing or exceeded budget on this deployment revision? No promotion.",
  config: object({ ...scope, deploymentId, revision: sha.optional(),
    policy: object({ projectId, revision: sha.or(z.literal("all")), required }) }).refine(o =>
      o.policy.projectId === o.projectId && (o.policy.revision === "all" || o.policy.revision === o.revision)),
  evidenceFields: ["policy"],
  answer: object({ unresolved: list(alias), late: list(alias),
    unresolvedIfActiveSucceeded: list(alias).optional(),
    rows: list(object({ check: alias, attempts: count, latest: alias.nullable(),
      result: z.union([conclusion, z.enum(["queued", "running", "ambiguous", "missing", "unknown"])]),
      budgetSeconds: count, elapsedMs: count.nullable(), overBudget: boolean.nullable(),
      history: object({ priorUnsettledOrUndated: count.max(127), beforeLatestMs: count,
        outcome: z.enum(["recovered", "regressed", "repeated_failure", "no_proven_reversal"]),
        knownExecutionMs: count, complete: boolean, combinedExceedsOneBudget: boolean.nullable() }).nullable().optional(),
      minimumQueueMs: count.optional(), minimumElapsedMs: count.optional(), minimumOverrunMs: count.optional() })) }),
  async collect(o, io) {
    const d = await deployment(o, io, o.deploymentId);
    requireEvidence(d.gitSource?.sha && (!o.revision || d.gitSource.sha === o.revision));
    const { runs } = await read(io, o, "/v2/deployments/" + o.deploymentId + "/check-runs",
      z.object({ ...noPages, runs: keyed(z.object({ ...owner(o), projectId: z.literal(o.projectId).optional(),
        deploymentId: z.literal(o.deploymentId), id, checkId: id.optional(), createdAt: ms, startedAt: ms.optional(),
        completedAt: ms.optional(), status: z.enum(["completed", "queued", "running"]),
        conclusion: conclusion.optional() }), "id", 128) }));
    for (const r of runs) {
      requireEvidence((r.startedAt ?? r.createdAt) >= r.createdAt &&
        (r.completedAt ?? io.now * 1000 + 999) >= (r.startedAt ?? r.createdAt) &&
        (r.completedAt ?? r.createdAt) <= io.now * 1000 + 999 &&
        (r.status === "completed" || (!r.completedAt && !r.conclusion)));
    }
    // The host clock has second precision. Never round up to infer a breach.
    const age = at => Math.max(0, io.now * 1000 - at);
    const rows = o.policy.required.map(({ checkId, check, budgetSeconds }) => {
      const matches = runs.filter(r => r.checkId === checkId).sort((a, b) => b.createdAt - a.createdAt);
      const tied = matches.length > 1 && matches[0].createdAt === matches[1].createdAt;
      const r = tied ? null : matches[0];
      const result = tied ? "ambiguous" : !r ? "missing" : r.status === "completed" ? r.conclusion ?? "unknown" : r.status;
      const elapsedMs = r?.startedAt && r.completedAt ? r.completedAt - r.startedAt : null;
      const budgetMs = budgetSeconds * 1000;
      const row = { check, attempts: matches.length, latest: r ? hash(r.id) : null, result, budgetSeconds, elapsedMs,
        overBudget: elapsedMs === null ? null : elapsedMs > budgetMs,
        history: attemptHistory(matches, r, result, budgetMs, age) };
      if (result === "queued") row.minimumQueueMs = age(r.createdAt);
      if (result === "running" && r.startedAt !== undefined) {
        row.minimumElapsedMs = age(r.startedAt);
        row.minimumOverrunMs = Math.max(0, row.minimumElapsedMs - budgetMs);
        if (row.minimumOverrunMs > 0) row.overBudget = true;
      }
      return row;
    });
    return { rows, unresolved: rows.filter(r => r.result !== "succeeded").map(r => r.check),
      unresolvedIfActiveSucceeded: rows.filter(r => !["succeeded", "queued", "running"].includes(r.result)).map(r => r.check),
      late: rows.filter(r => r.overBudget).map(r => r.check) };
  },
};

const slug = z.string().min(1).max(128);
const setting = z.enum(["on", "off", "absent"]);
async function manifest(o, io, key) {
  const d = await deployment(o, io, key);
  requireEvidence(d.target === o.environment);
  const response = await read(io, o, "/v1/deployments/" + key + "/feature-flags", z.object({
    ...noPages, flags: keyed(z.object({ slug, projectMismatch: boolean.optional(),
      defaultValue: z.unknown().optional() }), "slug", 48),
    status: z.object({ deploymentId: z.literal(key), projectId: z.literal(o.projectId),
      flagCount: count, responseStatus: count }).nullable(),
  }));
  const flags = new Map();
  const ok = response.status?.responseStatus === 200;
  if (ok) for (const f of response.flags) {
    flags.set(f.slug, f.projectMismatch || typeof f.defaultValue !== "boolean" ? "unknown" : f.defaultValue ? "on" : "off");
  }
  const complete = ok && response.status.flagCount === response.flags.length;
  return { flags, complete, lookup: name => flags.get(name) ?? (complete ? "absent" : "unknown") };
}
const flagState = object({ complete: z.literal(true), defaults: keyed(object({ slug, defaultValue: boolean }), "slug", 48) });
const changesPlan = keyed(object({ slug, from: setting, to: setting }).refine(r => r.from !== r.to), "slug");
const defaultSetting = row => row.defaultValue ? "on" : "off";
const approvedDefaults = object({ before: flagState, after: flagState }).transform(({ before, after }) => ({
  before, after, changes: transitions(before.defaults, after.defaults, "slug", defaultSetting, "absent"),
})).pipe(object({ before: flagState, after: flagState, changes: changesPlan }));
const observedSetting = setting.or(z.literal("unknown"));
// Compare destinations independently of transition provenance. A plan of
// changes holds unlisted defaults at their observed baseline. Full snapshots
// instead give a fixed target even where baseline discovery is incomplete.
function defaultScenarios(keys, a, b, plan, approved, rows) {
  const unexpected = new Set(rows.filter(r => r.state === "unexpected").map(r => r.flag));
  const incomplete = !b.complete || (!approved && !a.complete);
  function compare(revert) {
    const conflicts = [];
    let unknown = incomplete;
    for (const key of keys) {
      const before = a.lookup(key);
      const target = approved ? (approved.has(key) ? defaultSetting(approved.get(key)) : "absent")
        : plan.get(key)?.to ?? before;
      const actual = revert && unexpected.has(hash(key)) ? before : b.lookup(key);
      if (target === "unknown" || actual === "unknown") unknown = true;
      else if (actual !== target) conflicts.push(hash(key));
    }
    return { matches: conflicts.length ? false : unknown ? null : true,
      conflicts: conflicts.length, examples: conflicts.slice(0, 4) };
  }
  return { revised: compare(false), ifUnexpectedReverted: compare(true) };
}
const defaultScenario = object({ matches: boolean.nullable(), conflicts: count.max(192), examples: list(alias, 4) });
const flags = {
  name: "vercel_release_flag_plan", kind: "hybrid",
  description: "Which boolean defaults changed unexpectedly or diverged from approved release snapshots? No runtime evaluation.",
  config: object({ ...scope, environment: z.enum(["production", "staging"]), baselineId: deploymentId,
    revisedId: deploymentId, plan: object({ projectId, environment: z.enum(["production", "staging"]),
      baselineId: deploymentId, revisedId: deploymentId,
      changes: changesPlan.or(approvedDefaults) }) })
    .refine(o => o.baselineId !== o.revisedId &&
      ["projectId", "environment", "baselineId", "revisedId"].every(k => o[k] === o.plan[k])),
  evidenceFields: ["plan"],
  answer: object({ environment: alias, baselineComplete: boolean, revisedComplete: boolean,
    stateDifferences: list(object({ flag: alias, expectedBefore: setting, expectedAfter: setting,
      before: observedSetting, after: observedSetting, state: z.enum(["persistent", "new", "resolved", "unverified"]) }), 192).optional(),
    defaultScenarios: object({ revised: defaultScenario, ifUnexpectedReverted: defaultScenario }).optional(),
    rowSummary: rowSummary(flagStates),
    unexpected: list(alias, flagLimit), rows: list(object({ flag: alias,
      before: observedSetting, after: observedSetting,
      state: z.enum(flagStates) }), flagLimit) }),
  async collect(o, io) {
    const a = await manifest(o, io, o.baselineId), b = await manifest(o, io, o.revisedId);
    const approved = Array.isArray(o.plan.changes) ? null : o.plan.changes;
    const plan = index(approved?.changes ?? o.plan.changes, "slug"), rows = [], stateDifferences = [];
    const left = index(approved?.before.defaults ?? [], "slug"), right = index(approved?.after.defaults ?? [], "slug");
    const expected = (map, key) => map.has(key) ? defaultSetting(map.get(key)) : "absent";
    const keys = union([...a.flags.keys()], [...b.flags.keys()], [...plan.keys()], [...left.keys()], [...right.keys()]);
    for (const key of keys) {
      const before = a.lookup(key), after = b.lookup(key), change = plan.get(key);
      if (approved) {
        const expectedBefore = expected(left, key), expectedAfter = expected(right, key);
        if (before !== expectedBefore || after !== expectedAfter) {
          const state = before === "unknown" || after === "unknown" ? "unverified"
            : before === expectedBefore ? "new" : after === expectedAfter ? "resolved" : "persistent";
          stateDifferences.push({ flag: hash(key), expectedBefore, expectedAfter, before, after, state });
        }
      }
      if (before === after && before !== "unknown" && !change) continue;
      const state = before === "unknown" || after === "unknown" ? "unverified" : before === after ? "not_applied"
        : before === change?.from && after === change?.to ? "planned" : "unexpected";
      rows.push({ flag: hash(key), before, after, state });
    }
    return { environment: o.environment, baselineComplete: a.complete, revisedComplete: b.complete,
      ...boundedRows(rows, flagLimit, flagStates),
      defaultScenarios: defaultScenarios(keys, a, b, plan, approved && right, rows),
      ...(approved && { stateDifferences }),
      unexpected: rows.filter(r => r.state === "unexpected").map(r => r.flag) };
  },
};

const certificate = object({ id, validFrom: time.nullable() });
const inventory = object({ teamId, at: time, services: keyed(object({ service: alias, boundId: id.nullable(),
  certificates: keyed(certificate, "id", 8) }), "service", 16, 1) });
const bindings = object({ teamId, at: time, certificates: keyed(certificate, "id", 32),
  bindings: keyed(object({ service: alias, boundId: id.nullable(), registered: list(id, 8).refine(distinct) }), "service", 16, 1) })
  .transform(({ certificates, bindings, ...meta }) => {
    const byId = index(certificates, "id");
    return { ...meta, services: bindings.map(({ registered, ...service }) => ({
      ...service, certificates: registered.map(id => byId.get(id)),
    })) };
  }).pipe(inventory);
// Half-open validity windows may touch. Advancing to the furthest
// reachable expiry gives a shortest continuous cover of the shift.
function shiftCoverage(candidates, start, by) {
  const chain = [];
  let cursor = start;
  while (cursor <= by) {
    const next = candidates.filter(c => c.validFrom !== null && c.validFrom * 1000 <= cursor && c.expiresAt > cursor)
      .sort((a, b) => b.expiresAt - a.expiresAt || byName(a.ref, b.ref))[0];
    if (!next) break;
    chain.push(next.ref);
    cursor = next.expiresAt;
  }
  if (cursor > by) return { covers: true, chain, firstUnverifiedMs: null };
  // An unknown start could bridge the first hole but still fall short of
  // the cutoff. Retry with every such window available from capture.
  let best = cursor;
  for (const c of candidates) if (c.validFrom === null) best = Math.max(best, c.expiresAt);
  for (const c of candidates.filter(c => c.validFrom !== null).sort((a, b) => a.validFrom - b.validFrom)) {
    if (c.validFrom * 1000 <= best) best = Math.max(best, c.expiresAt);
  }
  return { covers: best > by ? null : false, chain, firstUnverifiedMs: cursor };
}
const certificates = {
  name: "vercel_service_certificate_review", kind: "hybrid",
  description: "Which services had a bound certificate due by the next shift? Requires independent binding and start times.",
  config: object({ teamId, by: time.optional(), shiftSeconds: z.int().positive().optional(), inventory: inventory.or(bindings) })
    .refine(o => (o.by === undefined) !== (o.shiftSeconds === undefined))
    .transform(({ shiftSeconds, ...o }) => shiftSeconds ? { ...o, by: o.inventory.at + shiftSeconds } : o)
    .pipe(object({ teamId, by: time, inventory }))
    .refine(o => o.inventory.teamId === o.teamId && o.inventory.at <= o.by),
  evidenceFields: ["inventory"],
  answer: object({ at: time, by: time, review: list(alias, 16),
    rows: list(object({ service: alias, bound: alias.nullable(), registeredOnly: list(alias, 8),
      registeredCoverage: object({ covers: boolean.nullable(), chain: list(alias, 8),
        firstUnverifiedMs: count.max(4102444799999).nullable() }).nullable().optional(),
      alternatives: list(object({ gapMs: count.nullable(), overlap: boolean.nullable(),
        expiresAfterShift: boolean, coversThroughShift: boolean.nullable() }), 8),
      expiresAtMs: ms.nullable(), validFrom: time.nullable(),
      state: z.enum(["expired", "not_yet_valid", "due", "valid_through_shift", "unknown_binding", "unknown_start"]) }), 16) }),
  async collect(o, io) {
    const { at, services } = o.inventory;
    requireEvidence(at <= io.now);
    const rows = [], certs = new Map();
    for (const { service, boundId, certificates } of services) {
      const selected = certificates.find(c => c.id === boundId);
      requireEvidence(!boundId || selected);
      for (const c of certificates) {
        if (!certs.has(c.id)) {
          requireEvidence(certs.size < 32);
          const details = await read(io, o, "/v8/certs/" + c.id, z.object({ id: z.literal(c.id), expiresAt: ms }));
          requireEvidence(c.validFrom === null || c.validFrom * 1000 < details.expiresAt);
          certs.set(c.id, { validFrom: c.validFrom, expiresAt: details.expiresAt });
        }
        requireEvidence(certs.get(c.id).validFrom === c.validFrom);
      }
      const expiresAtMs = certs.get(boundId)?.expiresAt ?? null, validFrom = selected?.validFrom ?? null;
      const state = !boundId ? "unknown_binding" : expiresAtMs <= at * 1000 ? "expired"
        : validFrom !== null && validFrom > at ? "not_yet_valid" : expiresAtMs <= o.by * 1000 ? "due"
        : validFrom === null ? "unknown_start" : "valid_through_shift";
      const others = boundId ? certificates.filter(c => c !== selected) : [];
      const alternatives = others.map(c => {
        const end = certs.get(c.id).expiresAt;
        const start = c.validFrom === null ? null : c.validFrom * 1000;
        const gapMs = start === null ? null : Math.max(0, start - expiresAtMs);
        const overlap = start === null || validFrom === null ? null
          : start < expiresAtMs && validFrom * 1000 < end;
        // If expiry is past, review the remaining shift from capture onward.
        const handoff = Math.max(at * 1000, expiresAtMs);
        const coversThroughShift = end <= o.by * 1000 ? false : start === null ? null
          : start <= Math.min(handoff, o.by * 1000);
        return { gapMs, overlap, expiresAfterShift: end > o.by * 1000, coversThroughShift };
      });
      const registeredCoverage = !boundId ? null : shiftCoverage(certificates.map(c =>
        ({ ...certs.get(c.id), ref: hash(c.id) })), at * 1000, o.by * 1000);
      rows.push({ service, state, bound: boundId && hash(boundId), validFrom, expiresAtMs, registeredCoverage,
        registeredOnly: others.map(c => hash(c.id)), alternatives });
    }
    return { at, by: o.by, rows, review: rows.filter(r => r.state !== "valid_through_shift").map(r => r.service) };
  },
};

const event = z.string().regex(/^[a-z][a-z0-9_.-]{0,79}$/);
const events = list(event, 32).refine(distinct);
const confirmations = object({ validSeconds: time.min(1), checks: keyed(object({ event, checkedAt: time }), "event", 32, 1) });
const destinations = keyed(object({ webhookId: id, destination: alias,
  expected: events, confirmedAbsent: confirmations.or(events).optional() }), "webhookId", 12, 1).refine(rows => unique(rows, "destination"));
const eventProfiles = object({ profiles: keyed(object({ profile: alias, expected: events }), "profile", 12, 1),
  hooks: keyed(object({ webhookId: id, destination: alias, profile: alias, confirmedAbsent: confirmations.or(events).optional() }), "webhookId", 12, 1) })
  .transform(({ profiles, hooks }) => hooks.map(({ profile, ...row }) => ({
    ...row, expected: profiles.find(p => p.profile === profile)?.expected,
  }))).pipe(destinations);
// Only destinations expecting the event can back one another up. A
// subscription on an unrelated destination is visible separately.
function routingCoverage(rows) {
  const events = union(...rows.map(row => [...row.shared, ...row.missing, ...row.pending]));
  const single = new Map();
  const gaps = [], uncertain = [];
  let redundant = 0;
  for (const event of events) {
    const confirmed = rows.filter(r => r.shared.includes(event));
    const pending = rows.some(r => r.pending.includes(event));
    if (confirmed.length >= 2) redundant++;
    else if (confirmed.length === 1) {
      const { destination } = confirmed[0];
      const loss = single.get(destination) ?? { destination, wouldLose: 0, wouldNeedVerification: 0,
        lossExamples: [], pendingExamples: [] };
      const examples = pending ? loss.pendingExamples : loss.lossExamples;
      if (examples.length < 3) examples.push(event);
      if (pending) loss.wouldNeedVerification++;
      else loss.wouldLose++;
      single.set(destination, loss);
    } else {
      const extra = rows.filter(r => r.extra.includes(event)).map(r => r.destination).sort();
      (pending ? uncertain : gaps).push({ event, extra });
    }
  }
  const byRisk = [...single.values()].sort((a, b) => b.wouldLose - a.wouldLose ||
    b.wouldNeedVerification - a.wouldNeedVerification || byName(a.destination, b.destination));
  return { redundant, singleDestination: byRisk, confirmedGaps: gaps.length, uncertain: uncertain.length,
    gapExamples: gaps.slice(0, 4), uncertainExamples: uncertain.slice(0, 4) };
}
const eventExamples = list(object({ event, extra: list(alias, 12) }), 4);
const webhooks = {
  name: "vercel_project_webhook_events", kind: "hybrid",
  kindFor: o => o.snapshot ? "local" : "hybrid",
  evidenceFields: ["destinations", "snapshot"],
  description: "Which events differ on selected project webhooks? Omitted events stay pending unless a current independent check confirms absence, even for an omitted hook.",
  config: object({ ...scope, snapshot: object({ ...scope, at: time, subscriptions: keyed(object({
    webhookId: id, events: keyed(object({ event, status: z.enum(["present", "confirmed_absent", "unknown"]) }), "event", 32),
  }), "webhookId", 64) }).optional(),
    destinations: destinations.or(eventProfiles) }).refine(o => !o.snapshot ||
      (o.snapshot.projectId === o.projectId && o.snapshot.teamId === o.teamId && o.destinations.every(d => !d.confirmedAbsent))),
  answer: object({ at: time, unselected: count,
    routingCoverage: object({ redundant: count.max(192), confirmedGaps: count.max(384), uncertain: count.max(384),
      singleDestination: list(object({ destination: alias, wouldLose: count.max(32),
        wouldNeedVerification: count.max(32), lossExamples: list(event, 3), pendingExamples: list(event, 3) }), 12),
      gapExamples: eventExamples, uncertainExamples: eventExamples }).optional(),
    rows: list(object({ destination: alias, observed: boolean,
      shared: events, missing: events, extra: events, pending: events }), 12) }),
  async collect(o, io) {
    requireEvidence(!o.snapshot || o.snapshot.at <= io.now);
    const hooks = o.snapshot ? o.snapshot.subscriptions.map(s => ({
      id: s.webhookId, projectIds: [o.projectId],
      events: s.events.filter(e => e.status === "present").map(e => e.event),
      absent: s.events.filter(e => e.status === "confirmed_absent").map(e => e.event),
    })) : await read(io, o, "/v1/webhooks", keyed(z.object({ ownerId: z.literal(o.teamId), id,
      projectIds: list(projectId, 256).optional(), events }), "id", 64), { projectId: o.projectId });
    const rows = o.destinations.map(d => {
      const hook = hooks.find(h => h.id === d.webhookId);
      if (hook?.projectIds?.length) requireEvidence(hook.projectIds.includes(o.projectId));
      const observed = !!hook?.projectIds?.includes(o.projectId);
      const present = observed ? hook.events : [];
      const proof = d.confirmedAbsent;
      const checks = proof?.checks ?? [];
      requireEvidence(checks.every(c => c.checkedAt <= io.now && d.expected.includes(c.event)));
      // Undated legacy lists retain conflict checks but cannot certify a current absence.
      const fresh = checks.filter(c => io.now - c.checkedAt < proof.validSeconds).map(c => c.event);
      const asserted = Array.isArray(proof) ? proof : fresh;
      requireEvidence(asserted.every(e => d.expected.includes(e) && !hook?.events.includes(e)));
      const absent = hook?.absent ?? fresh;
      return { destination: d.destination, observed, shared: d.expected.filter(e => present.includes(e)),
        missing: d.expected.filter(e => absent.includes(e)), extra: present.filter(e => !d.expected.includes(e)),
        pending: d.expected.filter(e => !present.includes(e) && !absent.includes(e)) };
    });
    return { at: o.snapshot?.at ?? io.now, rows, routingCoverage: routingCoverage(rows),
      unselected: hooks.filter(h => !o.destinations.some(d => d.webhookId === h.id)).length };
  },
};

export const collectors = {
  "vercel/access_group_restructure_audit": groups,
  "vercel/artifact_storage_audit": artifactOptions,
  "vercel/build_cache_health": builds,
  "vercel/canary_rollback_context": rollback,
  "vercel/check_gated_promotion": checks,
  "vercel/edge_config_investigation": edgeOptions,
  "vercel/feature_flag_deployment_state": flags,
  "vercel/firewall_bypass_audit": releaseExceptions,
  "vercel/firewall_incident_state": releaseControls,
  "vercel/route_exposure_audit": releaseRoutes,
  "vercel/ssl_cert_health": certificates,
  "vercel/webhook_registration_check": webhooks,
};
