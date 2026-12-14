import { z } from "zod";
import { resolve } from "node:path";
import { defineObservationTool } from "../src/observation-tool.ts";
import { bindTask, collectTask } from "./tasks/bind.mjs";
import { apiSource, liveBudget, prepareLive } from "./checkout-live.mjs";
import { loadBytes } from "./files.mjs";
import { paymentHost, paymentSource } from "./recipe-payments.mjs";
import { need } from "./candidates/01-data/composer.mjs";
import { parseUniqueJSON } from "./candidates/01-data/json.mjs";
import { MAX_BYTES, digest } from "./candidates/01-data/cohort.mjs";
import {
  signals,
  roles,
  compileCoincidence,
  evaluateCoincidence,
} from "./coincidence.mjs";

const obj = z.strictObject,
  alias = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_./:-]{0,95}$/);
const role = z.enum(roles),
  time = z.int().min(0).max(4102444799),
  range = z.tuple([time, time]);
const hash = z.string().regex(/^[a-f0-9]{64}$/),
  coverage = z.enum(["complete", "partial", "absent"]);
const queryId = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,31}$/)
  .refine((id) => !["constructor", "prototype"].includes(id));
export const coincidenceSchema = obj({
  version: z.literal(2),
  id: queryId,
  op: z.literal("coincide"),
  inputs: z.partialRecord(
    role,
    obj({
      capability: alias,
      test: z.enum(["increased", "decreased", "occurred"]),
    }),
  ),
});
const context = {
  scope: alias,
  environment: alias,
  route: alias,
  before: range,
  after: range,
  asOf: time,
  live: z.boolean(),
};
const source = obj({
  file: z.string().min(1).max(4096),
  provider: alias,
  coverage,
});
const hostSchema = obj({
  version: z.literal(2),
  profile: z.literal("checkout"),
  synthetic: z.boolean(),
  ...context,
  sameCheckoutAttested: z.literal(true),
  sources: z.partialRecord(role, source),
  ledger: obj({
    brlAttested: z.literal(true),
    oneTimeAttested: z.literal(true),
    noAdjustmentsAttested: z.literal(true),
    orders: paymentHost.shape.orders,
    postings: z
      .array(
        obj({
          order: alias,
          at: time,
          postedMinor: z.int().positive().max(1000000000000),
        }),
      )
      .min(1)
      .max(64),
  }).optional(),
});
const apiHostSchema = hostSchema.extend({
  asOf: z.literal("now"),
  synthetic: z.literal(false),
  sources: z.partialRecord(role, apiSource),
});
const rollingHostSchema = apiHostSchema
  .omit({ before: true, after: true })
  .extend({
    windowMinutes: z
      .int()
      .min(1)
      .max(31 * 720),
    lagMinutes: z
      .int()
      .min(0)
      .max(31 * 1440),
  });
const idFor = (key, provider) => "coincide/" + key + "_" + provider;
export const coincidenceCatalog = roles.flatMap((key) =>
  signals[key].providers.map((provider) => ({
    id: idFor(key, provider),
    provider,
    name: "sq_" + key + "_" + provider,
    capability: signals[key].capability,
    unit: signals[key].unit,
  })),
);
export function selectedHost(selection, now) {
  const online = selection?.asOf === "now";
  const parsed = (
    online ? z.union([apiHostSchema, rollingHostSchema]) : hostSchema
  ).safeParse(selection);
  need(parsed.success, "invalid_host");
  const host = parsed.data;
  if (online) host.asOf = now;
  if ("windowMinutes" in host) {
    const end = Math.floor(now / 60) * 60 - host.lagMinutes * 60,
      width = host.windowMinutes * 60;
    need(end >= 2 * width, "invalid_window");
    host.before = [end - 2 * width, end - width];
    host.after = [end - width, end];
  }
  const { before, after, asOf, sources, ledger } = host;
  need(
    before[0] < before[1] &&
      before[1] === after[0] &&
      before[1] - before[0] === after[1] - after[0],
    "window_mismatch",
  );
  for (const [key, s] of Object.entries(sources))
    need(signals[key].providers.includes(s.provider), "capability_mismatch");
  need(
    after[1] <= asOf && asOf <= now && asOf - after[1] <= 31 * 86400,
    "window_mismatch",
  );
  need(!!sources.revenue === !!ledger, "invalid_host");
  let sales;
  if (ledger) {
    const { orders, postings } = ledger;
    const provider = sources.revenue.provider;
    const byOrder = new Map(orders.map((o) => [o.alias, o]));
    need(
      postings.length === orders.length &&
        new Set(postings.map((p) => p.order)).size === orders.length &&
        postings.every((p) => {
          const order = byOrder.get(p.order);
          return (
            order &&
            order.reference === "paid" &&
            p.at >= order.created &&
            p.at < after[1] &&
            p.at >= before[0] &&
            p.postedMinor <= order.expectedMinor
          );
        }),
      "invalid_host",
    );
    sales = paymentSource(
      provider,
      { ...host, ...ledger, sources: { [provider]: sources.revenue } },
      now,
    );
  }
  const budget = online ? liveBudget(host) : undefined;
  return { host, online, sales, budget };
}

// One explicitly selected source, without evaluating a multi-source question.
export async function probeLive(
  selection,
  deps = {},
  now = Math.floor(Date.now() / 1000),
) {
  const plan = selectedHost(selection, now);
  const keys = Object.keys(plan.host.sources);
  need(plan.online && keys.length === 1, "invalid_host");
  const [key] = keys;
  const read = prepareLive(plan, deps);
  const observation = await projectCheckout(plan, key, await read(key));
  return {
    key,
    kind: key === "revenue" ? "hybrid" : "direct",
    asOf: now,
    before: plan.host.before,
    after: plan.host.after,
    observation,
  };
}

export function planCheckout(raw, selection, now) {
  const r = coincidenceSchema.safeParse(raw);
  need(r.success, "invalid_recipe");
  const recipe = r.data;
  const { host, online, sales, budget } = selectedHost(selection, now);
  const {
    scope,
    environment,
    route,
    live,
    before,
    after,
    asOf,
    sources,
    ledger,
  } = host;
  const bindings = Object.fromEntries(
    Object.entries(sources).map(([k, s]) => [k, s.provider]),
  );
  const plan = compileCoincidence(recipe, bindings, before, after);
  const reads = plan.length;
  return {
    recipe,
    host,
    plan,
    sales,
    online,
    summary: {
      id: recipe.id,
      bindings,
      synthetic: host.synthetic,
      scope,
      before,
      after,
      recipeSha256: digest(recipe),
      populationSha256: digest({
        scope,
        environment,
        route,
        live,
        before,
        after,
        asOf,
        postings: ledger?.postings ?? [],
      }),
      reads,
      ...(online ? { collection: "api", asOf } : {}),
      budgetUpperBound: budget ?? {
        requests: reads,
        bytes: MAX_BYTES * reads,
        chargeMinor: 0,
      },
    },
  };
}

const projection = obj({
  ...context,
  provider: alias,
  coverage,
  rows: z.array(z.unknown()).max(2048),
});
const sha = z.string().regex(/^[a-f0-9]{40}$/),
  duration = z.number().finite().nonnegative().max(86400000);
const iso = z.iso.datetime({ offset: true });
const seconds = (s) => Math.floor(Date.parse(s) / 1000);
// Only selected local fields. CloudWatch points must be individual requests,
// never period averages or percentiles of aggregated series.
const adapters = {
  deploy: {
    github: [
      obj({
        id: alias,
        created_at: iso,
        state: z.enum(["success", "failure", "pending"]),
        sha,
        environment: alias,
      }),
      (r) => [
        r.id,
        seconds(r.created_at),
        r.state === "success",
        r.environment,
      ],
    ],
    vercel: [
      obj({
        id: alias,
        ready: z.int().min(0).max(4102444799999),
        readyState: z.literal("READY"),
        target: alias,
        gitSource: obj({ sha }),
      }),
      (r) => [r.id, Math.floor(r.ready / 1000), true, r.target],
    ],
  },
  latency: {
    sentry: [
      obj({
        id: alias,
        at: time,
        transaction: alias,
        "span.duration": duration,
      }),
      (r) => [r.id, r.at, r["span.duration"], r.transaction],
    ],
    cloudwatch: [
      obj({
        id: alias,
        Timestamp: iso,
        Unit: z.literal("Milliseconds"),
        SampleCount: z.literal(1),
        Sum: duration,
        route: alias,
      }),
      (r) => [r.id, seconds(r.Timestamp), r.Sum, r.route],
    ],
  },
  failures: {
    stripe: [
      obj({
        id: alias,
        created: time,
        object: z.literal("charge"),
        livemode: z.boolean(),
        status: z.enum(["succeeded", "failed", "pending"]),
      }),
      (r) => [
        r.id,
        r.created,
        r.status === "pending" ? null : r.status === "failed",
        r.livemode,
      ],
    ],
    mercadopago: [
      obj({
        id: alias,
        date_created: iso,
        live_mode: z.boolean(),
        status: z.enum([
          "approved",
          "rejected",
          "pending",
          "in_process",
          "authorized",
          "cancelled",
          "refunded",
          "charged_back",
        ]),
      }),
      (r) => [
        r.id,
        seconds(r.date_created),
        ["approved", "rejected"].includes(r.status)
          ? r.status === "rejected"
          : null,
        r.live_mode,
      ],
    ],
  },
};
const gap = z
  .enum([
    "coverage",
    "missing_period",
    "unresolved",
    "small_sample",
    "unverified_orders",
  ])
  .nullable();
const observation = obj({
  capability: alias,
  provider: alias,
  unit: alias,
  before: z.number().nullable(),
  after: z.number().nullable(),
  beforeCount: z.int().nonnegative(),
  afterCount: z.int().nonnegative(),
  firstAt: time.nullable(),
  gap,
  evidence: hash,
});
function series(key, provider, host, rows) {
  const [schema, map] = adapters[key][provider];
  const expected =
    key === "deploy"
      ? host.environment
      : key === "latency"
        ? host.route
        : host.live;
  const seen = new Set(),
    buckets = [[], []];
  for (const raw of rows) {
    const r = schema.safeParse(raw);
    need(r.success, "invalid_response");
    const [id, at, value, identity] = map(r.data);
    need(identity === expected, "scope_mismatch");
    need(at >= host.before[0] && at < host.after[1], "window_mismatch");
    need(!seen.has(id), "conflicting_evidence");
    seen.add(id);
    buckets[at < host.after[0] ? 0 : 1].push({ at, value });
  }
  return buckets;
}
const total = (key, items) => {
  if (key === "deploy") return items.filter((x) => x.value).length;
  if (!items.length || items.some((x) => x.value === null)) return null;
  if (key === "latency")
    return items.length < 20
      ? null
      : items.map((x) => x.value).sort((a, b) => a - b)[
          Math.ceil(0.95 * items.length) - 1
        ];
  if (key === "failures") return items.filter((x) => x.value).length;
  return items.reduce((a, x) => a + x.value, 0);
};
export async function projectCheckout(plan, key, bytes) {
  const { host, sales } = plan,
    source = host.sources[key],
    { provider } = source;
  const parsed = projection.safeParse(
    parseUniqueJSON(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
  );
  need(parsed.success, "invalid_response");
  const data = parsed.data;
  for (const field of Object.keys(context))
    need(digest(data[field]) === digest(host[field]), "scope_mismatch");
  need(data.provider === provider, "scope_mismatch");
  need(data.coverage !== "absent" || !data.rows.length, "invalid_response");
  let reason =
      data.coverage === "complete" && source.coverage === "complete"
        ? null
        : "coverage",
    buckets;
  if (key === "revenue") {
    const { scope, asOf, rows, coverage } = data;
    const result = await sales.entry.collect(
      sales.options,
      sales.input(
        Buffer.from(JSON.stringify({ provider, scope, asOf, rows, coverage })),
      ),
    );
    if (result.coverage !== "complete" || result.decision !== "comparable")
      reason ??= "unverified_orders";
    buckets = [host.before, host.after].map(([start, end]) =>
      host.ledger.postings
        .filter((p) => p.at >= start && p.at < end)
        .map((p) => ({ at: p.at, value: p.postedMinor })),
    );
  } else buckets = series(key, provider, host, data.rows);
  const [a, b] = buckets;
  if (
    key === "failures" &&
    data.rows.length &&
    buckets.some((xs) => xs.some((x) => x.value === null))
  )
    reason ??= "unresolved";
  if (key !== "deploy" && (!a.length || !b.length)) reason ??= "missing_period";
  if (key === "latency" && Math.min(a.length, b.length) < 20)
    reason ??= "small_sample";
  const events =
    key === "deploy" ? b.filter((x) => x.value).map((x) => x.at) : [];
  return observation.parse({
    provider,
    capability: signals[key].capability,
    unit: signals[key].unit,
    before: reason ? null : total(key, a),
    after: reason ? null : total(key, b),
    beforeCount: a.length,
    afterCount: b.length,
    firstAt: events.length ? Math.min(...events) : null,
    gap: reason,
    evidence: digest({
      data,
      ...(plan.online ? { selection: source.api } : {}),
      coverage: source.coverage,
      ledger: key === "revenue" ? host.ledger : null,
    }),
  });
}
const findings = obj({
  collection: obj({
    mode: z.literal("api"),
    asOf: time,
    ledger: z.boolean(),
  }).optional(),
  synthetic: z.boolean(),
  scope: alias,
  recipeSha256: hash,
  populationSha256: hash,
  status: z.enum(["coincided", "not_coincident", "inconclusive"]),
  before: range,
  after: range,
  checks: z
    .array(
      observation.extend({
        key: role,
        test: z.enum(["occurred", "increased", "decreased"]),
        state: z.enum(["met", "not_met", "unknown"]),
      }),
    )
    .min(2)
    .max(4),
  nextCheck: z.string().max(180),
  limitation: z.literal("window_overlap_only_no_causal_or_onset_inference"),
});
export async function checkoutSnapshot(plan, directory, deps) {
  need(plan.online === (deps !== undefined), "collection_mode_mismatch");
  const read = plan.online ? prepareLive(plan, deps) : undefined;
  const { host, recipe, summary } = plan,
    observations = {};
  for (const { key, provider } of plan.plan) {
    const id = idFor(key, provider);
    const kind = read ? (key === "revenue" ? "hybrid" : "direct") : "local";
    const entry = {
      kind,
      name: "sq_" + key + "_" + provider,
      description: "Selected checkout evidence.",
      answer: observation,
      collect: async (_, io) => projectCheckout(plan, key, io.bytes),
    };
    const bytes = read
      ? await read(key)
      : await loadBytes(resolve(directory, host.sources[key].file), MAX_BYTES);
    const data = await collectTask(
      { id, entry, options: {}, connection: {}, kind },
      { bytes, now: host.asOf },
    );
    const response = await bindTask(id, entry, data).invoke(
      {},
      new AbortController().signal,
    );
    need(!response.isError, "source_failed");
    observations[key] = response.structuredContent.findings.answer;
  }
  const decision = evaluateCoincidence(
    recipe,
    observations,
    host.before,
    host.after,
  );
  const result = findings.parse({
    scope: host.scope,
    synthetic: host.synthetic,
    recipeSha256: summary.recipeSha256,
    populationSha256: summary.populationSha256,
    ...(read
      ? { collection: { mode: "api", asOf: host.asOf, ledger: !!host.ledger } }
      : {}),
    ...decision,
  });
  return bindCheckout(recipe, result);
}

export function bindCheckout(recipe, result) {
  return defineObservationTool({
    id: "recipes/" + recipe.id,
    name: "sq_" + recipe.id,
    input: obj({}),
    findings,
    description:
      (result.synthetic ? "Synthetic example. " : "") +
      "Check whether selected checkout signals coincided within the same window. No attribution or onset claim.",
    run: async () => result,
  });
}
