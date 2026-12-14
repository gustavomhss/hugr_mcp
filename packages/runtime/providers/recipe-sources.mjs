// Live v1 bindings are private, read-only and disjoint from file hosts.
// Only credential names and fixed API operations live in this module.
import { z } from "zod";
import { paymentHost } from "./recipe-payments.mjs";
import { focusHost } from "./recipe-focus.mjs";
import { objectSchemas, prepareFocusRead } from "./recipe-focus-live.mjs";
import { need } from "./candidates/01-data/composer.mjs";
import { MAX_BYTES } from "./candidates/01-data/cohort.mjs";
import { prepareCommerceIO } from "./candidates/03-commerce/reads.mjs";

export const workProviders = z.enum(["rest", "graphql"]);
const provider = z.enum(["stripe", "abacatepay"]);
const common = { asOf: z.literal("now"), synthetic: z.literal(false) };
const simple = z.strictObject({
  api: z.strictObject({}),
  coverage: z.enum(["complete", "partial"]),
});
const objectSource = (api) =>
  focusHost.shape.sources.valueType
    .omit({ file: true })
    .extend({
      api,
      confirmedZero: z.tuple([]),
    })
    .optional();
export function liveSchema(work, role) {
  return z.union([
    work.extend({
      ...common,
      sources: z.partialRecord(workProviders, simple),
      bindings: z.record(
        role,
        z.tuple([workProviders, z.enum(["before", "after"])]),
      ),
    }),
    paymentHost.extend({
      ...common,
      sources: z.partialRecord(provider, simple),
    }),
    focusHost.extend({
      ...common,
      sources: z.strictObject({
        aws: objectSource(objectSchemas.aws),
        azure: objectSource(objectSchemas.azure),
      }),
    }),
  ]);
}

const paymentEnv = {
  stripe: "STRIPE_SECRET_KEY",
  abacatepay: "ABACATEPAY_API_KEY",
};
export function liveCosts(host, sources) {
  need(host.after[1] <= host.asOf, "window_mismatch");
  if (host.profile === "payments") {
    need(host.orders.length <= 32, "read_limit");
    for (const [p, s] of sources) {
      const pattern =
        p === "stripe" ? /^ch_[A-Za-z0-9]+$/ : /^bill_[A-Za-z0-9_-]+$/;
      need(
        host.orders.every((o) => pattern.test(o.ids[p])),
        "invalid_host",
      );
      s.options.source = "api";
      s.decl.cost = {
        requests: host.orders.length,
        bytes: 2 * MAX_BYTES,
        millis: 60000,
        chargeMinor: 0,
      };
    }
    return {
      requests: 64,
      bytes: 4 * MAX_BYTES,
      millis: 120000,
      chargeMinor: 0,
    };
  }
  if (host.profile === "focus") {
    for (const s of sources.values()) {
      s.entry = { ...s.entry, kind: "hybrid" };
      s.decl.cost.millis = 15000;
    }
    return { requests: 2, bytes: 2 * MAX_BYTES, millis: 30000, chargeMinor: 0 };
  }
  if (sources.has("graphql"))
    need(host.after[1] <= 2147483647, "invalid_window");
  return { requests: 8, bytes: 2 * MAX_BYTES, millis: 20000, chargeMinor: 0 };
}

function workConnection(provider, options, env, fetchImpl) {
  const prefix = "HUGR_WORK_" + provider.toUpperCase();
  const raw = env[prefix + "_URL"],
    token = env[prefix + "_TOKEN"];
  need(
    raw &&
      URL.canParse(raw) &&
      typeof token === "string" &&
      /^[!-~]{1,4096}$/.test(token),
    "not_configured",
  );
  const url = new URL(raw);
  need(
    url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.hash &&
      !url.search,
    "invalid_config",
  );
  return {
    provider,
    selection: options,
    readOnly: true,
    operation: "cohortEvidence",
    endpoint: url.href,
    headers: { authorization: "Bearer " + token },
    fetchImpl,
  };
}

export function prepareSources(host, sources, deps) {
  const { env = process.env, fetchImpl } = deps;
  const signal = AbortSignal.timeout(60000),
    now = host.asOf;
  const readers = new Map(),
    endpoints = new Set();
  for (const [provider, { input, options }] of sources) {
    if (host.profile === "payments") {
      const io = prepareCommerceIO(provider, {
        host: "api." + provider + ".com",
        scope: host.scope,
        token: env[paymentEnv[provider]],
        now,
        signal,
        fetchImpl,
      });
      readers.set(provider, () => io);
    } else if (host.profile === "focus") {
      const read = prepareFocusRead(provider, host, deps, signal);
      readers.set(provider, async () => input(await read()));
    } else {
      const source = workConnection(provider, options, env, fetchImpl);
      need(!endpoints.has(source.endpoint), "same_source");
      endpoints.add(source.endpoint);
      readers.set(provider, () => ({ now, signal, source }));
    }
  }
  return (provider) => readers.get(provider)();
}
