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
