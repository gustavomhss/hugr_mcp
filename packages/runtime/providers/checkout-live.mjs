// Host-only, bounded GET/metric readers. Recipe inputs never select a URL,
// credentials, account, query expression or page cursor.
import { z } from "zod";
import { connectionSchema, prepareConnection } from "./transport.mjs";
import { rows as sentryRows } from "./sentry.mjs";
import { need } from "./candidates/01-data/composer.mjs";
import { MAX_BYTES } from "./candidates/01-data/cohort.mjs";
import { createIO } from "./candidates/02-delivery/transport.mjs";
import {
  prepareCommerceIO,
  collectRows,
} from "./candidates/03-commerce/reads.mjs";

const obj = z.strictObject,
  numeric = z.string().regex(/^[1-9]\d{0,19}$/);
const unique = (schema, max) =>
  z
    .array(schema)
    .min(1)
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length);
const charge = /^ch_[A-Za-z0-9]+$/;
const api = {
  revenue: { stripe: obj({}), abacatepay: obj({}) },
  deploy: {
    github: obj({
      repository: z
        .string()
        .regex(/^[a-zA-Z0-9-]{1,39}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$/),
      public: z.boolean(),
      deploymentIds: unique(numeric, 6),
    }),
    vercel: obj({
      teamId: z.string().regex(/^team_[a-zA-Z0-9]{1,80}$/),
      projectId: z.string().regex(/^prj_[a-zA-Z0-9]{1,80}$/),
      deploymentIds: unique(z.string().regex(/^dpl_[a-zA-Z0-9]{1,80}$/), 8),
    }),
  },
  latency: {
    sentry: connectionSchema("sentry").extend({
      organization: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
      projectId: numeric,
      transaction: z.string().regex(/^[A-Za-z0-9_./:{} -]{1,150}$/),
    }),
    cloudwatch: connectionSchema("aws").extend({
      namespace: z.string().regex(/^[a-zA-Z0-9_./-]{1,128}$/),
      metric: z.string().regex(/^[a-zA-Z0-9_.-]{1,128}$/),
    }),
  },
  failures: {
    stripe: obj({ dedicatedCheckoutAttested: z.literal(true) }),
    mercadopago: obj({
      collectorId: numeric,
      dedicatedCheckoutAttested: z.literal(true),
    }),
  },
};
export const apiSource = obj({
  provider: z.string(),
  coverage: z.enum(["complete", "partial"]),
  api: z.record(z.string(), z.unknown()),
});

// Validate every binding, including IDs and service limits, before opening IO.
export function liveBudget(host) {
  let requests = 0;
  const duration = host.after[1] - host.before[0];
  need(duration <= 31 * 86400, "invalid_window");
  for (const [key, { provider, api: config }] of Object.entries(host.sources)) {
    need(
      Object.hasOwn(api[key], provider) &&
        api[key][provider].safeParse(config).success,
      "invalid_host",
    );
    if (key === "revenue") {
      const pattern = provider === "stripe" ? charge : /^bill_[A-Za-z0-9_-]+$/;
      need(
        host.ledger.orders.length <= 32 &&
          host.ledger.orders.every((o) => pattern.test(o.ids[provider])),
        "invalid_host",
      );
      requests += host.ledger.orders.length;
    } else if (key === "deploy") {
      requests += config.deploymentIds.length * (provider === "github" ? 5 : 1);
    } else if (provider === "cloudwatch") {
      need(
        host.asOf - host.before[0] < 10800 &&
          duration <= 1440 &&
          host.before[0] % 60 === 0,
        "invalid_window",
      );
      requests += 2;
    } else {
      if (provider === "sentry") need(duration <= 14 * 86400, "invalid_window");
      requests += 8;
    }
  }
  return {
    requests,
    bytes: requests * 2 * MAX_BYTES,
    millis: 60000,
    chargeMinor: null,
  };
}

const iso = (t) => new Date(t * 1000).toISOString();
const valid = (ok) => need(ok, "invalid_response");
const scope = (ok) => need(ok, "scope_mismatch");
const picks = (row, fields) =>
  Object.fromEntries(fields.map((field) => [field, row[field]]));
const full = (rows) => ({ coverage: "complete", rows });
const stamp = z.iso.datetime({ offset: true });
function numberId(value) {
  valid(
    (Number.isSafeInteger(value) && value > 0) ||
      numeric.safeParse(value).success,
  );
  return String(value);
}
// Only use Link to decide whether to keep reading. Page URLs must never
// control the request destination or replace the operator's selection.
function githubNext(link, page, size) {
  if (link === null) return size === 100;
  const seen = new Set();
  for (const part of link.split(/,\s*(?=<)/)) {
    const rel = part
      .trim()
      .match(/^<[^<>]+>;\s*rel="(next|prev|first|last)"$/)?.[1];
    need(rel && !seen.has(rel), "incomplete_evidence");
    seen.add(rel);
  }
  need(
    page > 1 || !(seen.has("prev") || seen.has("first")),
    "incomplete_evidence",
  );
  need(!seen.has("last") || seen.has("next"), "incomplete_evidence");
  need(size > 0, "incomplete_evidence");
  return seen.has("next");
}

async function deployments(io, host, { provider, api: c }) {
  const rows = [];
  for (const id of c.deploymentIds) {
    if (provider === "vercel") {
      const { body: d } = await io.get("/v13/deployments/" + id, {
        teamId: c.teamId,
        withGitRepoInfo: "true",
      });
      scope(
        d?.id === id &&
          d.projectId === c.projectId &&
          d.ownerId === c.teamId &&
          d.target === host.environment,
      );
      need(d.gitSource?.sha, "incomplete_evidence");
      rows.push({
        ...picks(d, ["id", "ready", "readyState", "target"]),
        gitSource: { sha: d.gitSource.sha },
      });
      continue;
    }
    const path = "/repos/" + c.repository + "/deployments/" + id;
    const { body: d } = await io.get(path);
    scope(numberId(d?.id) === id && d.environment === host.environment);
    valid(typeof d.sha === "string" && /^[a-f0-9]{40}$/.test(d.sha));
    const statusIds = new Set();
    let probing = false;
    for (let page = 1; ; page++) {
      need(page <= 4, "read_limit");
      const { body, headers } = await io.get(path + "/statuses", {
        per_page: "100",
        page: String(page),
      });
      valid(
        Array.isArray(body) &&
          body.length <= 100 &&
          (page === 1 || probing || body.length > 0),
      );
      for (const s of body) {
        const statusId = numberId(s?.id);
        need(!statusIds.has(statusId), "conflicting_evidence");
        statusIds.add(statusId);
        scope(
          s.environment === undefined || s.environment === host.environment,
        );
        valid(
          stamp.safeParse(s.created_at).success &&
            [
              "success",
              "error",
              "failure",
              "queued",
              "pending",
              "inactive",
              "in_progress",
              "waiting",
            ].includes(s.state),
        );
        const at = Date.parse(s.created_at) / 1000;
        if (s.state === "success" && at >= host.before[0] && at < host.after[1])
          rows.push({
            id: statusId,
            created_at: s.created_at,
            state: s.state,
            sha: d.sha,
            environment: d.environment,
          });
      }
      const link = headers.get("link");
      if (!githubNext(link, page, body.length)) break;
      probing = link === null;
    }
  }
  return full(rows);
}

async function latency(io, host, { provider, api: c }) {
  const {
    route,
    environment,
    before: [start],
    after: [, end],
  } = host;
  if (provider === "cloudwatch") {
    const body = await io.aws("cloudwatch", "get-metric-statistics", {
      Namespace: c.namespace,
      MetricName: c.metric,
      StartTime: iso(start),
      EndTime: iso(end),
      Period: 1,
      Dimensions: [
        { Name: "Route", Value: route },
        { Name: "Environment", Value: environment },
      ],
      Unit: "Milliseconds",
      Statistics: ["Sum", "SampleCount"],
    });
    valid(
      Array.isArray(body?.Datapoints) && body.Datapoints.length <= end - start,
    );
    return full(
      body.Datapoints.map((p) => {
        valid(stamp.safeParse(p.Timestamp).success);
        return {
          ...picks(p, ["Timestamp", "SampleCount", "Sum", "Unit"]),
          route,
          id: String(Math.floor(Date.parse(p.Timestamp) / 1000)),
        };
      }),
    );
  }
  const batch = await sentryRows(
    io,
    { ...c, environment, start, end },
    "events",
    {
      project: c.projectId,
      dataset: "spans",
      query:
        'span.op:http.server is_transaction:true transaction:"' +
        c.transaction +
        '"',
      field: [
        "timestamp",
        "environment",
        "transaction",
        "transaction.span_id",
        "span.op",
        "span.duration",
      ],
    },
    800,
  );
  return full(
    batch.map((r) => {
      scope(
        r.environment === environment &&
          r.transaction === c.transaction &&
          r["span.op"] === "http.server",
      );
      const id = r["transaction.span_id"];
      valid(
        typeof id === "string" &&
          /^[a-f0-9]{16,32}$/i.test(id) &&
          stamp.safeParse(r.timestamp).success,
      );
      return {
        id: id.toLowerCase(),
        transaction: route,
        at: Math.floor(Date.parse(r.timestamp) / 1000),
        "span.duration": r["span.duration"],
      };
    }),
  );
}

async function failures(io, host, { provider, api: c }) {
  const start = host.before[0],
    end = host.after[1],
    rows = [];
  let total;
  for (let page = 0; page < 8; page++) {
    if (provider === "stripe") {
      const b = await io.get("/v1/charges", {
        "created[gte]": String(start),
        "created[lt]": String(end),
        limit: "100",
        ...(page ? { starting_after: rows.at(-1).id } : {}),
      });
      valid(
        b?.object === "list" &&
          typeof b.has_more === "boolean" &&
          Array.isArray(b.data) &&
          b.data.length <= 100 &&
          (b.data.length || (!page && !b.has_more)),
      );
      for (const r of b.data) {
        valid(typeof r.id === "string" && charge.test(r.id));
        rows.push(picks(r, ["id", "created", "object", "livemode", "status"]));
      }
      if (!b.has_more) return full(rows);
    } else {
      const b = await io.get("/v1/payments/search", {
        range: "date_created",
        begin_date: iso(start),
        end_date: new Date(end * 1000 - 1).toISOString(),
        sort: "date_created",
        criteria: "asc",
        limit: "50",
        offset: String(rows.length),
      });
      valid(
        Array.isArray(b?.results) &&
          b.results.length <= 50 &&
          b.paging?.offset === rows.length &&
          Number.isSafeInteger(b.paging.total),
      );
      total ??= b.paging.total;
      valid(
        total === b.paging.total && rows.length + b.results.length <= total,
      );
      need(total <= 400, "read_limit");
      for (const r of b.results) {
        scope(numberId(r.collector_id) === c.collectorId);
        rows.push({
          id: numberId(r.id),
          ...picks(r, ["date_created", "live_mode", "status"]),
        });
      }
      if (rows.length === total) return full(rows);
      valid(b.results.length);
    }
  }
  throw Error("read_limit");
}

async function revenue(io, sales, { provider }) {
  const result = await collectRows(
    provider,
    { ...sales.options, source: "direct" },
    io,
  );
  return {
    ...result,
    rows: result.rows.map((r) =>
      provider === "stripe"
        ? {
            ...picks(r, [
              "id",
              "object",
              "created",
              "livemode",
              "status",
              "currency",
              "amount",
              "amount_captured",
              "amount_refunded",
              "paid",
              "captured",
              "disputed",
            ]),
            metadata: { order_alias: r.metadata?.order_alias },
          }
        : picks(r, [
            "id",
            "createdAt",
            "devMode",
            "status",
            "amount",
            "paidAmount",
            "customerFee",
            "externalId",
          ]),
    ),
  };
}

const commerce = {
  stripe: "STRIPE_SECRET_KEY",
  mercadopago: "MERCADOPAGO_ACCESS_TOKEN",
  abacatepay: "ABACATEPAY_API_KEY",
};
function connect({ provider, api: c }, { scope, asOf: now }, signal, deps) {
  const { env = process.env, fetchImpl } = deps;
  if (provider === "github") {
    const io = createIO(
      "github",
      {
        signal,
        publicGitHub: c.public,
        token: c.public ? undefined : env.GITHUB_TOKEN,
      },
      { fetchImpl, now },
    );
    return () => io;
  }
  if (Object.hasOwn(commerce, provider)) {
    const io = prepareCommerceIO(provider, {
      host: "api." + provider + ".com",
      token: env[commerce[provider]],
      scope,
      now,
      signal,
      fetchImpl,
    });
    return () => io;
  }
  const config =
    provider === "cloudwatch"
      ? { region: c.region, accountId: c.accountId }
      : provider === "sentry"
        ? { region: c.region }
        : {};
  const open = prepareConnection(
    (provider === "cloudwatch" ? "aws-cloudwatch" : provider) + "/checkout",
    config,
    deps,
  );
  return () => open(now, signal);
}
const readersByRole = { deploy: deployments, latency, failures };
export function prepareLive({ host, sales }, deps) {
  const { scope, environment, route, before, after, asOf, live } = host;
  const signal = AbortSignal.timeout(60000);
  const readers = new Map();
  for (const [key, source] of Object.entries(host.sources)) {
    const open = connect(source, host, signal, deps);
    readers.set(key, async () => {
      const io = await open();
      const result =
        key === "revenue"
          ? await revenue(io, sales, source)
          : await readersByRole[key](io, host, source);
      const bytes = Buffer.from(
        JSON.stringify({
          scope,
          environment,
          route,
          before,
          after,
          asOf,
          live,
          provider: source.provider,
          ...result,
        }),
      );
      need(bytes.length <= MAX_BYTES, "response_too_large");
      return bytes;
    });
  }
  return (key) => readers.get(key)();
}
