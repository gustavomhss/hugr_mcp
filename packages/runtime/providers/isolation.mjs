import { collectBatch, evidenceTemplates } from "./session.mjs";
import { tasks } from "./tasks/index.mjs";
import { CollectionFailure, providerFor } from "./transport.mjs";

// Never interpolate provider replies, paths, aliases, IDs or arbitrary errors.
const reasons = new Set([
  "access_denied", "evidence_mismatch", "evidence_stale", "history_required",
  "invalid_config", "invalid_evidence", "invalid_observation", "invalid_request",
  "invalid_response", "not_configured", "not_found", "rate_limited", "read_limit",
  "response_too_large", "scope_mismatch", "timeout", "upstream_failed",
]);

function groupFor(source) {
  const provider = providerFor(source.id);
  const entry = tasks.get(source.id);
  let kind = entry?.kind;
  if (entry?.kindFor) {
    // A file may change the chosen mode. Keep ambiguous sources with the
    // network group. Only collectBatch can open files and authorize a read.
    if (source.artifacts || source.evidence) return provider;
    const parsed = entry.config.safeParse(source.options);
    if (!parsed.success) return provider;
    kind = entry.kindFor(parsed.data);
  }
  return kind === "local" ? provider + " (local)" : provider;
}

export async function collectIsolated(raw, dependencies = {}) {
  // Run the shared selection, catalog and evidence-binding checks before
  // partitioning. In particular the 38-source cap applies across all groups.
  evidenceTemplates(raw);
  if (raw.history) throw new CollectionFailure("invalid_config");
  const groups = new Map();
  for (const source of raw.sources) {
    const group = groupFor(source);
    if (!groups.has(group)) groups.set(group, { group, sources: [] });
    groups.get(group).sources.push(source);
  }

  // At most three active sources in total. A failed batch aborts only its
  // own requests, while a common deadline bounds the entire selection.
  const deadline = AbortSignal.timeout(180000);
  const signal = dependencies.signal ? AbortSignal.any([deadline, dependencies.signal]) : deadline;
  const queue = [...groups.values()];
  let next = 0;
  async function worker() {
    while (next < queue.length) {
      const item = queue[next++];
      try {
        if (signal.aborted) throw new CollectionFailure("timeout");
        const batch = await collectBatch({ ...raw, sources: item.sources }, {
          ...dependencies, signal, maxWorkers: 1,
        });
        item.registry = batch.registry;
      } catch (error) {
        if (!(error instanceof CollectionFailure)) throw error;
        item.reason = reasons.has(error.code) ? error.code : "collection_failed";
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(queue.length, 3) }, worker));
  if (dependencies.signal?.aborted) throw new CollectionFailure("timeout");
  const registry = new Map();
  const now = Math.floor((dependencies.clock ?? Date.now)() / 1000);
  const warn = dependencies.warn ?? (message => process.stderr.write(message + "\n"));
  for (const item of queue) {
    // Early groups may have expired while waiting for slower providers.
    if (item.registry && [...item.registry.values()].some(tool => now >= tool.snapshot.validUntil)) {
      item.reason = "evidence_stale";
    }
    if (item.reason) {
      warn("Provider group " + item.group + " unavailable (" + item.reason + "). Tools omitted.");
      continue;
    }
    for (const [name, tool] of item.registry) {
      if (registry.has(name)) throw new CollectionFailure("invalid_config");
      registry.set(name, tool);
    }
  }
  if (!registry.size) throw new CollectionFailure("all_providers_failed");
  return { registry, seeded: [] };
}
