// Browser-safe selection builder. Only map fields for the active sources.
import { bindingsFor } from "./model.mjs";
import { roles } from "../providers/coincidence.mjs";

export const liveName = (k) => ({ csv: "rest", json: "graphql" })[k] ?? k;
export const fields = {
  github: ["repository", "deploymentIds", "public"],
  vercel: ["teamId", "projectId", "deploymentIds"],
  sentry: ["region", "organization", "projectId", "transaction"],
  cloudwatch: ["region", "accountId", "namespace", "metric"],
  mercadopago: ["collectorId"],
  aws: ["region", "accountId", "bucket", "key", "versionId"],
  azure: ["storageAccount", "container", "key", "etag"],
};
export function sourcesFor(c) {
  if (c.metric === "checkout")
    return (c.selected ?? roles).map((k) => [k, c.choices[k]]);
  const ids = new Set(Object.values(bindingsFor(c)).map(([k]) => liveName(k)));
  return [...ids].map((k) => [k, k]);
}

const list = (s) => s.split(/[\s,]+/).filter(Boolean);
const utc = (s) => Date.parse(s + "Z") / 1000;
export function selection(c, data) {
  const value = (k) => data.get(k)?.trim() ?? "";
  const checked = (k) => value(k) === "on";
  const end = utc(value("end")),
    width = Number(value("minutes")) * 60;
  const entries = sourcesFor(c);
  const host = {
    version: c.metric === "checkout" ? 2 : 1,
    scope: value("scope"),
    before: [end - 2 * width, end - width],
    after: [end - width, end],
    asOf: "now",
    synthetic: false,
    sources: {},
  };
  for (const [k, p] of entries) {
    const prefix = k + "." + p + ".";
    const api = {};
    for (const f of fields[p] ?? []) {
      const raw = value(prefix + f);
      api[f] =
        f === "deploymentIds"
          ? list(raw)
          : f === "public"
            ? checked(prefix + f)
            : raw;
    }
    if (k === "failures")
      api.dedicatedCheckoutAttested = checked(prefix + "dedicated");
    const src = (host.sources[k] = {
      coverage: checked(prefix + "complete") ? "complete" : "partial",
      api,
    });
    if (host.version === 2) src.provider = p;
    if (c.metric === "cloud")
      Object.assign(src, {
        account: value(prefix + "account"),
        resource: value(prefix + "resource"),
        confirmedZero: [],
      });
  }
  if (host.version === 1)
    host.bindings = Object.fromEntries(
      Object.entries(bindingsFor(c)).map(([role, [src, period]]) => [
        role,
        [liveName(src), period],
      ]),
    );
  if (c.metric === "shop") host.cohorts = list(value("cohorts"));
  if (c.metric === "cloud")
    Object.assign(host, {
      profile: "focus",
      currency: value("currency"),
      equivalentWorkloadAttested: checked("equivalent"),
    });
  if (c.metric === "checkout")
    Object.assign(host, {
      profile: "checkout",
      environment: value("environment"),
      route: value("route"),
      sameCheckoutAttested: checked("same"),
    });
  if (c.metric === "orders") host.profile = "payments";
  if (c.metric === "orders" || c.metric === "checkout")
    host.live = value("mode") === "live";
  if (host.profile === "payments" || host.sources.revenue) {
    const ledger = host.sources.revenue
      ? (host.ledger = { postings: [] })
      : host;
    ledger.brlAttested = checked("brl");
    ledger.oneTimeAttested = checked("oneTime");
    ledger.noAdjustmentsAttested = checked("unadjusted");
    const providers = host.sources.revenue
      ? [host.sources.revenue.provider]
      : Object.keys(host.sources);
    ledger.orders = data.getAll("row").map((i) => {
      const get = (k) => value("order." + i + "." + k),
        alias = get("alias");
      if (ledger.postings)
        ledger.postings.push({
          order: alias,
          at: utc(get("at")),
          postedMinor: Number(get("posted")),
        });
      return {
        alias,
        created: utc(get("created")),
        expectedMinor: Number(get("amount")),
        reference: "paid",
        ids: Object.fromEntries(providers.map((p) => [p, get(p)])),
      };
    });
  }
  return host;
}

// Rebuild only the controls represented by the private, validated profile.
// Every value is assigned via a field's value/checked property, never HTML.
export function restoreSelection(c, host) {
  const form = new FormData();
  const iso = (t) => new Date(t * 1000).toISOString().slice(0, 19);
  const set = (k, v) => {
    if (v == null || v === false) return;
    form.set(
      k,
      v === true ? "on" : Array.isArray(v) ? v.join(", ") : String(v),
    );
  };
  if (host.version === 2) {
    for (const [k, src] of Object.entries(host.sources))
      c.choices[k] = src.provider;
  } else {
    const provider = (k) => {
      const name = host.bindings[k][0];
      return name === "rest" ? "csv" : name === "graphql" ? "json" : name;
    };
    const [a, b] =
      c.op === "reconcile"
        ? ["left", "right"]
        : c.verify
          ? ["baseline", "recent"]
          : ["before", "after"];
    c.first = provider(a);
    c.second = provider(b);
  }
  for (const k of ["scope", "currency", "cohorts", "environment", "route"])
    set(k, host[k]);
  set("same", host.sameCheckoutAttested);
  set("equivalent", host.equivalentWorkloadAttested);
  set("mode", host.live ? "live" : "test");
  set("end", iso(host.after[1]));
  set("minutes", (host.after[1] - host.after[0]) / 60);
  for (const [k, p] of sourcesFor(c)) {
    const src = host.sources[k];
    const prefix = k + "." + p + ".";
    for (const f of fields[p] ?? []) set(prefix + f, src.api[f]);
    for (const f of ["account", "resource"]) set(prefix + f, src[f]);
    set(prefix + "complete", src.coverage === "complete");
    set(prefix + "dedicated", src.api.dedicatedCheckoutAttested);
  }
  const ledger = host.ledger ?? host;
  set("brl", ledger.brlAttested);
  set("oneTime", ledger.oneTimeAttested);
  set("unadjusted", ledger.noAdjustmentsAttested);
  for (const [i, order] of (ledger.orders ?? []).entries()) {
    const prefix = "order." + (i + 1) + ".";
    form.append("row", String(i + 1));
    set(prefix + "alias", order.alias);
    set(prefix + "amount", order.expectedMinor);
    set(prefix + "created", iso(order.created));
    for (const [k, id] of Object.entries(order.ids)) set(prefix + k, id);
    const posting = ledger.postings?.find((p) => p.order === order.alias);
    if (posting) {
      set(prefix + "posted", posting.postedMinor);
      set(prefix + "at", iso(posting.at));
    }
  }
  return form;
}
