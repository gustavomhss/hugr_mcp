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
  version: z.literal(1),
  sources: z.array(z.strictObject({
    id: z.string(), connection: z.unknown().optional(), options: z.unknown(),
  })).min(1).max(catalog.size),
});

export function providerSchemas() {
  const schema = input => z.toJSONSchema(input, { io: "input" });
  return [...catalog].map(([id, entry]) => ({
    id, connection: schema(connectionSchema(providerFor(id))), options: schema(entry.config),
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

// Validate the entire selection before the first request. No partially initialized
// registry escapes. Only the normalized decision data survives this function.
export async function collectDecisions(raw, dependencies = {}) {
  let plan;
  try {
    const seen = new Set();
    plan = selection.parse(raw).sources.map(({ id, connection = {}, options }) => {
      const entry = catalog.get(id);
      if (!entry || seen.has(id)) throw Error("selection");
      seen.add(id);
      return { id, entry, options: entry.config.parse(options), open: prepareConnection(id, connection, dependencies) };
    });
  } catch (e) {
    if (e instanceof CollectionFailure) throw e;
    throw new CollectionFailure("invalid_config");
  }
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(180000)]);
  const registry = new Map();
  let next = 0;
  async function worker() {
    while (next < plan.length && !signal.aborted) {
      const { id, entry, open, options } = plan[next++];
      try {
        const now = Math.floor((dependencies.clock ?? Date.now)() / 1000);
        const scope = entry.scope?.(options, now) ?? {};
        const io = await open(now, signal);
        const data = await entry.collect(options, io);
        const [tool] = bindDecisions({ version: 1, sources: [{ id, data }] }).values();
        registry.set(tool.descriptor.name, restrict(tool, scope, now));
      } catch (err) {
        const failure = err instanceof CollectionFailure ? err : new CollectionFailure("invalid_observation");
        failure.id = id; // Fixed catalog ID, never a host-supplied string outside the allowlist.
        throw failure;
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(3, plan.length) }, worker));
    if (signal.aborted || registry.size !== plan.length) throw new CollectionFailure("timeout");
    return registry;
  } finally {
    controller.abort();
  }
}
