// Generate a private draft, never a runnable authorization. Keep placeholders
// and attestations visibly incomplete until the operator supplies a selection.
import { bindingsFor, metrics, readRecipe } from "../studio/model.mjs";
import { need } from "./candidates/01-data/composer.mjs";
import { coincidenceSchema } from "./recipe-checkout.mjs";
import { compileCoincidence } from "./coincidence.mjs";

const binding = (api = {}) => ({ coverage: "partial", api });
function payments() {
  return {
    brlAttested: false,
    oneTimeAttested: false,
    noAdjustmentsAttested: false,
    orders: [
      {
        alias: "",
        created: null,
        expectedMinor: null,
        reference: "unknown",
        ids: { stripe: "", abacatepay: "" },
      },
    ],
  };
}
export function liveTemplate(recipe, now = Math.floor(Date.now() / 1000)) {
  const end = Math.floor(now / 86400) * 86400;
  const base = {
    version: recipe?.version,
    synthetic: true,
    scope: "",
    asOf: "now",
    before: [end - 172800, end - 86400],
    after: [end - 86400, end],
  };
  if (recipe?.version === 2) {
    need(coincidenceSchema.safeParse(recipe).success, "invalid_recipe");
    const defaults = {
      revenue: { provider: "stripe", ...binding() },
      deploy: {
        provider: "github",
        ...binding({ repository: "", public: false, deploymentIds: [] }),
      },
      latency: {
        provider: "sentry",
        ...binding({
          region: "global",
          organization: "",
          projectId: "",
          transaction: "",
        }),
      },
      failures: {
        provider: "stripe",
        ...binding({ dedicatedCheckoutAttested: false }),
      },
    };
    const keys = Object.keys(recipe.inputs);
    compileCoincidence(
      recipe,
      Object.fromEntries(keys.map((k) => [k, defaults[k].provider])),
      base.before,
      base.after,
    );
    const host = {
      ...base,
      profile: "checkout",
      live: false,
      environment: "",
      route: "",
      sameCheckoutAttested: false,
      sources: Object.fromEntries(keys.map((k) => [k, defaults[k]])),
    };
    if (keys.includes("revenue"))
      host.ledger = {
        ...payments(),
        postings: [{ order: "", at: null, postedMinor: null }],
      };
    return host;
  }
  const config = readRecipe(JSON.stringify(recipe));
  const [first, second] = metrics[config.metric].sources;
  const bindings = bindingsFor({ ...config, first, second });
  if (config.metric === "orders")
    return {
      ...base,
      profile: "payments",
      live: false,
      ...payments(),
      sources: { stripe: binding(), abacatepay: binding() },
      bindings,
    };
  if (config.metric === "cloud") {
    const resource = (api) => ({
      account: "",
      resource: "",
      confirmedZero: [],
      ...binding(api),
    });
    return {
      ...base,
      profile: "focus",
      equivalentWorkloadAttested: false,
      currency: "",
      sources: {
        aws: resource({
          region: "",
          accountId: "",
          bucket: "",
          key: "",
          versionId: "",
        }),
        azure: resource({
          storageAccount: "",
          container: "",
          key: "",
          etag: "",
        }),
      },
      bindings,
    };
  }
  for (const b of Object.values(bindings))
    b[0] = b[0] === "csv" ? "rest" : "graphql";
  return {
    ...base,
    cohorts: [],
    sources: { rest: binding(), graphql: binding() },
    bindings,
  };
}
