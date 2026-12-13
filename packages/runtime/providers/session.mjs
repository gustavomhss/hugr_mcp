import { Bootstrap, settings, withHistory } from "./history.mjs";
import { evidenceConfig, mergeOptions, migrationConfig, template } from "./evidence.mjs";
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

const catalog = new Map();
for (const group of [awsMetrics, awsRecords, cloudflare, stripe, vercel, pagerduty, sentry, supabase]) {
  for (const [id, definition] of Object.entries(group)) {
    if (catalog.has(id)) throw Error("duplicate provider definition");
    catalog.set(id, definition);
  }
}

const selection = z.strictObject({
  version: z.literal(1), history: settings.optional(),
  sources: z.array(z.strictObject({
    evidence: evidenceConfig.optional(), migrations: migrationConfig.optional(),
    id: z.string(), connection: z.unknown().optional(), options: z.unknown(),
  })).min(1).max(catalog.size),
});

export function providerSchemas() {
  const schema = input => z.toJSONSchema(input, { io: "input" });
  return [...catalog].map(([id, entry]) => ({
    id, evidenceFields: entry.evidenceFields ?? [], supportsHistory: Boolean(entry.historyKey),
    connection: schema(connectionSchema(providerFor(id))), options: schema(entry.config),
  }));
}

function restrict(tool, scope, now) {
  const descriptor = structuredClone(tool.descriptor);
  descriptor.description = "Provider snapshot started " + new Date(now * 1000).toISOString()
    + ". Host records may supplement API data. Restart to refresh. "
    + descriptor.description.replace(/^Local export only\. /, "");
  const { properties, required = [] } = descriptor.inputSchema;
  for (const [key, value] of Object.entries(scope)) {
    if (!Object.hasOwn(properties, key) || !["string", "number", "boolean"].includes(typeof value)) {
      throw Error("invalid provider scope");
    }
    properties[key].const = value;
    if (!required.includes(key)) required.push(key);
  }
  descriptor.inputSchema.required = required;
  return {
    id: tool.id, descriptor,
    async invoke(raw, signal) {
      if (Object.keys(scope).some(key => raw?.[key] !== scope[key])) return errorResult("invalid_arguments");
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

export function evidenceTemplates(raw) {
  return parseSelection(raw).sources.map(source => template(source, catalog.get(source.id))).filter(Boolean);
}

// Finish validating all files, credentials and selectors before the first read.
export async function collectBatch(raw, dependencies = {}) {
  const { history, sources } = parseSelection(raw);
  const clock = () => Math.floor((dependencies.clock ?? Date.now)() / 1000);
  const plan = [];
  for (const source of sources) {
    const { id, connection = {} } = source;
    const entry = catalog.get(id);
    try {
      const options = await mergeOptions(source, entry, clock());
      const historyKey = entry.historyKey?.(options) ?? null;
      if (historyKey && !history) throw new CollectionFailure("history_required");
      plan.push({ id, entry, options, historyKey, connection, open: prepareConnection(id, connection, dependencies) });
    } catch (err) {
      const failure = err instanceof CollectionFailure ? err : new CollectionFailure("invalid_config");
      if (entry) failure.id = id;
      throw failure;
    }
  }
  if (history && !plan.some(item => item.historyKey)) throw new CollectionFailure("history_unused");
  return withHistory(history, dependencies, async scoped => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(180000)]);
    const registry = new Map(), seeded = [];
    let next = 0;
    async function worker() {
      while (next < plan.length && !signal.aborted) {
        const item = plan[next++];
        const { id, entry, open, options, historyKey } = item;
        try {
          const now = clock();
          const scope = entry.scope?.(options, now) ?? {};
          const state = historyKey ? scoped(item, now) : null;
          const io = await open(now, signal);
          if (state) io.history = state;
          const data = await entry.collect(options, io);
          const [tool] = bindDecisions({ version: 1, sources: [{ id, data }] }).values();
          registry.set(tool.descriptor.name, restrict(tool, scope, now));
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
      await Promise.all(Array.from({ length: Math.min(3, plan.length) }, worker));
      if (signal.aborted || registry.size + seeded.length !== plan.length) throw new CollectionFailure("timeout");
      return { registry, seeded: seeded.sort() };
    } finally {
      controller.abort();
    }
  });
}

export async function collectDecisions(raw, dependencies = {}) {
  return (await collectBatch(raw, dependencies)).registry;
}
