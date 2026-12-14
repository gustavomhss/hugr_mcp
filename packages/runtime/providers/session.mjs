import { createHash } from "node:crypto";
import { Bootstrap, canonical, createUpgradeSelection, inspectHistory, settings, withHistory } from "./history.mjs";
import { evidenceConfig, mergeOptions, migrationConfig, template } from "./evidence.mjs";
import { artifactConfig } from "./artifacts.mjs";
import { z } from "zod";
import { bindDecisions } from "../src/candidates/operational-decisions.ts";
import { errorResult } from "../src/registry.ts";
import { CollectionFailure, connectionSchema, prepareConnection, providerFor } from "./transport.mjs";
import { collectors as awsMetrics } from "./aws-metrics.mjs";
import { collectors as awsRecords } from "./aws-records.mjs";
import { collectors as cloudflare } from "./cloudflare.mjs";
import { collectors as stripe } from "./stripe.mjs";
import { collectors as vercel } from "./vercel.mjs";
import { collectors as pagerduty } from "./pagerduty.mjs";
import { collectors as sentry } from "./sentry.mjs";
import { collectors as supabase } from "./supabase.mjs";
import { reviewSchema, reviewBinding } from "./composition/review.mjs";
import { tasks } from "./tasks/index.mjs";
import { bindTask, collectTask, taskKinds } from "./tasks/bind.mjs";

const catalog = new Map();
for (const group of [awsMetrics, awsRecords, cloudflare, stripe, vercel, pagerduty, sentry, supabase, Object.fromEntries(tasks)]) {
  for (const [id, definition] of Object.entries(group)) {
    if (catalog.has(id)) throw Error("duplicate provider definition");
    catalog.set(id, definition);
  }
}

const selection = z.strictObject({
  version: z.literal(1), bindScope: z.boolean().optional(), history: settings.optional(),
  sources: z.array(z.strictObject({
    review: reviewSchema.optional(),
    evidence: evidenceConfig.optional(), migrations: migrationConfig.optional(), artifacts: artifactConfig.optional(),
    id: z.string(), connection: z.unknown().optional(), options: z.unknown(),
  })).min(1).max(38), // Keep the existing batch cap even as the catalog grows.
});

function localConnection(id, entry) {
  return entry.kind === "local" ? z.strictObject({}) : connectionSchema(providerFor(id));
}

function connectionFor(id, entry) {
  const remote = connectionSchema(providerFor(id));
  if (entry.kind !== "local") return remote;
  const local = localConnection(id, entry);
  return entry.kindFor ? z.union([local, remote]) : local;
}

function bindObservation(id, data) {
  const task = tasks.get(id);
  if (task) return bindTask(id, task, data);
  return bindDecisions({ version: 1, sources: [{ id, data }] }).values().next().value;
}

export function providerSchemas() {
  const schema = input => z.toJSONSchema(input, { io: "input" });
  return [...catalog].map(([id, entry]) => ({
    id, evidenceFields: entry.evidenceFields ?? [], supportsHistory: Boolean(entry.historyKey),
    ...(tasks.has(id) ? { name: entry.name, kind: entry.kind, question: entry.description,
      supportsArtifacts: Boolean(entry.evidenceFields?.length),
      ...(entry.kindFor && { modes: taskKinds(entry) }),
      ...(entry.kindFor && taskKinds(entry).includes("local") && { supportsLocalInputs: true }) } : {}),
    connection: schema(connectionFor(id, entry)), options: schema(entry.config),
  }));
}

function restrict(tool, scope, now, { bindScope, replay, sourceKind, review, validUntil = Infinity }) {
  const descriptor = structuredClone(tool.descriptor);
  const kind = tasks.has(tool.id) ? sourceKind : undefined;
  descriptor.description = (kind === "local" ? "Local snapshot started " : "Provider snapshot started ") + new Date(now * 1000).toISOString()
    + (replay ? ". Saved copy, expires " + new Date(replay.expiresAt * 1000).toISOString() + ". "
      : ". Restart to refresh. ")
    + (kind ? "" : "Host records may supplement API data. ")
    + descriptor.description.replace(/^Local export only\. /, "");
  const { properties, required = [] } = descriptor.inputSchema;
  for (const [key, value] of Object.entries(scope)) {
    if (!Object.hasOwn(properties, key) || !["string", "number", "boolean"].includes(typeof value)) {
      throw Error("invalid provider scope");
    }
    properties[key].const = value;
    if (!required.includes(key)) required.push(key);
  }
  const fixed = Object.keys(scope);
  if (bindScope && fixed.length) {
    // Publish the same non-secret scope values the original schema exposes.
    descriptor.description += " Fixed by host " + JSON.stringify(scope) + ".";
    for (const key of fixed) delete properties[key];
    descriptor.inputSchema.required = required.filter(key => !Object.hasOwn(scope, key));
  } else {
    descriptor.inputSchema.required = required;
  }
  return {
    id: tool.id, descriptor,
    snapshot: { startedAt: now, scope, validUntil, ...(review && { review }), description: tool.descriptor.description, kind },
    async invoke(raw, signal) {
      if (replay) {
        const time = replay.clock();
        if (time < now || time >= replay.expiresAt) return errorResult("snapshot_expired");
      }
      if (bindScope && fixed.length) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw) || fixed.some(k => Object.hasOwn(raw, k))) {
          return errorResult("invalid_arguments");
        }
        return tool.invoke({ ...raw, ...scope }, signal);
      }
      if (fixed.some(key => raw?.[key] !== scope[key])) return errorResult("invalid_arguments");
      return tool.invoke(raw, signal);
    },
  };
}

function parseSelection(raw) {
  const parsed = selection.safeParse(raw);
  if (!parsed.success || new Set(parsed.data.sources.map(s => s.id)).size !== parsed.data.sources.length) {
    throw new CollectionFailure("invalid_config");
  }
  return parsed.data;
}

// Runtime policy is host-only. Do not include it in a saved selection digest
// or quietly apply a scheduled refresh to historical evidence.
const interactive = selection.extend({
  isolateProviders: z.boolean().optional(),
  refreshSeconds: z.number().int().min(30).max(86400).optional(),
});

export function interactiveSelection(raw) {
  const parsed = interactive.safeParse(raw);
  if (!parsed.success) throw new CollectionFailure("invalid_config");
  const { isolateProviders = false, refreshSeconds, ...config } = parsed.data;
  if ((refreshSeconds && !config.bindScope) || ((isolateProviders || refreshSeconds) && config.history)) {
    throw new CollectionFailure("invalid_config");
  }
  return { isolateProviders, refreshSeconds, config: parseSelection(config) };
}

export function evidenceTemplates(raw) {
  return parseSelection(raw).sources.map(source => template(source, catalog.get(source.id))).filter(Boolean);
}

const digest = config => createHash("sha256").update(JSON.stringify(canonical(config))).digest("hex");

// Prepare transport closures only. No HTTP, CLI execution, state writes or
// provider discovery is permitted in this phase.
async function prepare({ history, sources }, dependencies) {
  const clock = () => Math.floor((dependencies.clock ?? Date.now)() / 1000);
  const plan = [];
  for (const source of sources) {
    const { id, connection = {} } = source;
    const entry = catalog.get(id);
    try {
      const { options, validUntil } = await mergeOptions(source, entry, clock());
      const key = entry.historyKey?.(options) ?? null;
      // Never compare checkpoints from distinct export scopes. Rotating
      // filenames are allowed without losing the previous observation.
      const historyKey = key && source.artifacts
        ? [key, source.artifacts.map(({ match, fields }) => ({ match, fields }))] : key;
      if (historyKey && !history) throw new CollectionFailure("history_required");
      let open;
      const kind = entry.kindFor?.(options) ?? entry.kind;
      if (tasks.has(id) && !taskKinds(entry).includes(kind)) throw new CollectionFailure("invalid_config");
      if (kind === "local") {
        // An AWS export can still require an account and region for identity
        // comparison. Do not prepare credentials or pass any transport.
        const context = localConnection(id, entry).parse(connection);
        open = now => ({ ...context, now });
      } else {
        open = prepareConnection(id, connection, dependencies);
      }
      plan.push({ id, entry, kind, options, validUntil, historyKey, connection, open, review: source.review });
    } catch (err) {
      const failure = err instanceof CollectionFailure ? err : new CollectionFailure("invalid_config");
      if (entry) failure.id = id;
      throw failure;
    }
  }
  if (history && !history.snapshotTtlSeconds && !plan.some(item => item.historyKey)) {
    throw new CollectionFailure("history_unused");
  }
  return { clock, plan };
}

export async function preflight(raw, dependencies = {}) {
  const config = parseSelection(raw);
  const { plan } = await prepare(config, dependencies);
  if (config.history) await inspectHistory(config.history, dependencies, true);
  return {
    status: "configuration_valid", providerAccess: "not_checked",
    sources: plan.map(({ id, historyKey, validUntil, kind }) => ({
      id, ...(kind && { kind }), history: Boolean(historyKey), evidence: Number.isFinite(validUntil),
    })),
    snapshotTtlSeconds: config.history?.snapshotTtlSeconds ?? null,
  };
}

// Recreate the original fixed arguments and typed tools without running a
// collector, reopening independent files or loading any provider credentials.
async function checkSnapshot(config, dependencies, planning = false) {
  if (!config.history?.snapshotTtlSeconds) throw new CollectionFailure("snapshot_disabled");
  const snapshot = await inspectHistory(config.history, dependencies);
  if (snapshot.selection !== digest(config)) throw new CollectionFailure("snapshot_mismatch");
  const { records, expiresAt, seeded } = snapshot;
  const clock = () => Math.floor((dependencies.clock ?? Date.now)() / 1000);
  const now = clock();
  const expired = now >= expiresAt;
  if (expired && !planning) throw new CollectionFailure("snapshot_expired");
  if (records.some(r => r.at > now)) throw new CollectionFailure("history_clock");
  const expected = new Set(config.sources.map(s => s.id));
  for (const id of [...seeded, ...records.map(r => r.id)]) {
    if (!catalog.has(id) || !expected.delete(id)) throw new CollectionFailure("snapshot_mismatch");
  }
  if (expected.size) throw new CollectionFailure("snapshot_mismatch");
  const registry = new Map(), incompatible = [];
  if (!expired) {
    for (const { id, data, scope, at } of records) {
      try {
        const tool = bindObservation(id, data);
        if (registry.has(tool.descriptor.name)) throw new CollectionFailure("snapshot_invalid");
        registry.set(tool.descriptor.name, restrict(tool, scope, at, {
          sourceKind: data.kind, bindScope: config.bindScope, replay: { clock, expiresAt },
        }));
      } catch {
        if (!planning) throw new CollectionFailure("snapshot_invalid");
        incompatible.push(id);
      }
    }
  }
  const reason = expired ? "snapshot_expired" : !records.length ? "snapshot_unseeded"
    : incompatible.length ? "snapshot_invalid" : null;
  return { registry, seeded, expiresAt, incompatible, reason };
}

export async function replayBatch(raw, dependencies = {}) {
  const { registry, seeded, reason } = await checkSnapshot(parseSelection(raw), dependencies);
  if (reason) throw new CollectionFailure(reason);
  return { registry, seeded };
}

// Older batches have no writer-version marker. Test the saved records against
// the actual replay contract and never expose a partially bound registry.
export async function upgradePlan(raw, destination, dependencies = {}) {
  const config = parseSelection(raw);
  const { registry, seeded, expiresAt, incompatible, reason } = await checkSnapshot(config, dependencies, true);
  if (destination !== undefined) await createUpgradeSelection(raw, destination);
  return {
    status: reason ? "recollect_required" : "replay_ready", reason,
    ready: [...registry.values()].map(tool => tool.id).sort(),
    incompatible: incompatible.sort(), seeded, expiresAt, selectionCreated: destination !== undefined,
  };
}

export async function collectBatch(raw, dependencies = {}) {
  const config = parseSelection(raw);
  const { history } = config;
  const { plan, clock } = await prepare(config, dependencies);
  return withHistory(history, dependencies, async scoped => {
    const controller = new AbortController();
    const signals = [controller.signal, AbortSignal.timeout(180000)];
    if (dependencies.signal) signals.push(dependencies.signal);
    const signal = AbortSignal.any(signals);
    const workers = dependencies.maxWorkers ?? 3;
    if (!Number.isInteger(workers) || workers < 1 || workers > 3) throw new CollectionFailure("invalid_config");
    const registry = new Map(), seeded = [];
    const capture = history?.snapshotTtlSeconds ? {
      selection: digest(config), records: [], seeded,
      expiresAt: Math.min(clock() + history.snapshotTtlSeconds, ...plan.map(s => s.validUntil)),
    } : null;
    let next = 0;
    async function worker() {
      while (next < plan.length && !signal.aborted) {
        const item = plan[next++];
        const { id, entry, open, options, historyKey } = item;
        try {
          const now = clock();
          if (now >= item.validUntil) throw new CollectionFailure("evidence_stale");
          const state = historyKey ? scoped(item, now) : null;
          const io = await open(now, signal);
          if (state) io.history = state;
          const data = tasks.has(id) ? await collectTask(item, io) : await entry.collect(options, io);
          const scope = entry.scope?.(options, now, data) ?? {};
          const tool = bindObservation(id, data);
          // Private host-only projection for candidate compositions; never exposed in JSON or MCP.
          // Only validated normalized records, not provider replies or credentials, are retained.
          if (dependencies.onValidatedObservation) dependencies.onValidatedObservation(id, structuredClone(data));
          registry.set(tool.descriptor.name, restrict(tool, scope, now, {
            sourceKind: data.kind, bindScope: config.bindScope, validUntil: item.validUntil,
            review: item.review && reviewBinding(id, item.review, options, item.connection, data),
          }));
          capture?.records.push({ id, at: now, scope, data });
        } catch (err) {
          if (err instanceof Bootstrap) {
            seeded.push(id);
            continue;
          }
          const failure = err instanceof CollectionFailure ? err : new CollectionFailure("invalid_observation");
          failure.id = id;
          throw failure;
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(workers, plan.length) }, worker));
      if (signal.aborted || registry.size + seeded.length !== plan.length) throw new CollectionFailure("timeout");
      if (capture && clock() >= capture.expiresAt) throw new CollectionFailure("snapshot_expired");
      if (!capture && plan.some(item => Number.isFinite(item.validUntil) && clock() >= item.validUntil)) {
        throw new CollectionFailure("evidence_stale");
      }
      seeded.sort();
      return capture ? { registry, seeded, capture } : { registry, seeded };
    } finally {
      controller.abort();
    }
  });
}

export async function collectDecisions(raw, dependencies = {}) {
  return (await collectBatch(raw, dependencies)).registry;
}
