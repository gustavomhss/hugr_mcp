import { isDeepStrictEqual } from "node:util";
import { errorResult } from "../src/registry.ts";

// Recollecting the same host selection may advance a window, never an
// identity, threshold, or caller-visible argument. Discovery stays stable
// even when a client caches the tool list for the entire session.
const timeFields = new Set(["asOf", "start", "end", "windowStart", "windowEnd",
  "cutoff", "baselineStart", "recentStart", "transitionAt"]);

function contract(tool, seconds) {
  const { kind, description, scope } = tool.snapshot;
  const fixed = { ...scope };
  for (const [key, value] of Object.entries(scope)) {
    if (Object.hasOwn(tool.descriptor.inputSchema.properties, key)) throw Error("unbound_scope");
    if (timeFields.has(key) && Number.isSafeInteger(value)) fixed[key] = "<host time>";
  }
  const source = kind === "local" ? "Local" : "Provider";
  const text = source + " snapshot. Refresh on demand after " + seconds + " seconds. "
    + (kind ? "" : "Host records may supplement API data. ")
    + description.replace(/^Local export only\. /, "")
    + (Object.keys(fixed).length ? " Fixed by host " + JSON.stringify(fixed) + "." : "");
  return { id: tool.id, descriptor: { ...tool.descriptor, description: text } };
}

// Only --providers supplies reload, closing over the original host selection.
// No client arguments, paths or credentials are forwarded to collection.
export function refreshingRegistry(initialRegistry, reload, seconds, clock = Date.now) {
  if (!Number.isSafeInteger(seconds) || seconds < 30 || seconds > 86400) throw Error("invalid_config");
  const now = () => Math.floor(clock() / 1000);
  const registry = new Map(), contracts = new Map();
  let current = new Map(initialRegistry), pending, retryAt = 0;

  function fresh(tool) {
    if (!tool) return false;
    const { startedAt, validUntil } = tool.snapshot;
    const at = now();
    return at >= startedAt && at < Math.min(startedAt + seconds, validUntil);
  }

  async function refresh() {
    const next = new Map();
    try {
      const collected = await reload();
      for (const [name, expected] of contracts) {
        const tool = collected.get(name);
        if (!tool) continue;
        try {
          if (fresh(tool) && isDeepStrictEqual(contract(tool, seconds), expected)) next.set(name, tool);
        } catch {
          // An incompatible binding must not disable unrelated providers.
        }
      }
    } catch {
      // A failed batch invalidates the old observations. Never expose a
      // provider exception, which could include credentials or identifiers.
      next.clear();
    }
    current = next;
    retryAt = next.size < contracts.size ? now() + 30 : 0;
  }

  for (const [name, initial] of initialRegistry) {
    const expected = contract(initial, seconds);
    contracts.set(name, expected);
    registry.set(name, {
      ...expected,
      async invoke(raw, signal) {
        if (signal.aborted) return errorResult("cancelled");
        const { properties, required = [] } = expected.descriptor.inputSchema;
        if (!raw || typeof raw !== "object" || Array.isArray(raw)
          || Object.keys(raw).some(key => !Object.hasOwn(properties, key))
          || required.some(key => !Object.hasOwn(raw, key))) return errorResult("invalid_arguments");
        if (!fresh(current.get(name))) {
          if (!pending && now() >= retryAt) pending = refresh().finally(() => { pending = undefined; });
          await pending;
        }
        if (signal.aborted) return errorResult("cancelled");
        const selected = current.get(name);
        if (!fresh(selected)) return errorResult("snapshot_refresh_failed");
        const result = await selected.invoke(raw, signal);
        if (!fresh(selected)) return errorResult("snapshot_expired");
        return result;
      },
    });
  }
  return registry;
}
