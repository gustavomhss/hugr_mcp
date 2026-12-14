import {
  checkoutRecipe,
  signals,
  roles,
  evaluateCoincidence,
} from "../providers/coincidence.mjs";
import { prepareQuery, decide } from "../providers/recipe-policy.mjs";
import { parseUniqueJSON } from "../providers/candidates/01-data/json.mjs";
import { need } from "../providers/candidates/01-data/composer.mjs";

export const metrics = {
  checkout: {
    name: "Checkout signals",
    sources: roles.map((k) => signals[k].providers[0]),
    cases: [
      "Signals align",
      "Earlier deploy",
      "Partial latency",
      "Flat failure rate",
    ],
  },
  cloud: {
    name: "Cloud usage cost",
    capability: "cost.selected_resource_usage_billed.v1",
    sources: ["aws", "azure"],
    cases: ["Complete exports", "Partial export", "Empty export"],
  },
  orders: {
    name: "Paid order value",
    capability: "commerce.order.fully_paid_face_value.v1",
    sources: ["stripe", "abacatepay"],
    cases: ["Fully paid", "Pending checkout", "Partial capture"],
  },
  shop: {
    name: "Completed work",
    capability: "work.completed.v1",
    sources: ["csv", "json"],
    cases: ["Matching counts", "Conflicting counts", "Partial coverage"],
  },
};
export const names = {
  github: "GitHub",
  vercel: "Vercel",
  cloudwatch: "CloudWatch",
  sentry: "Sentry",
  mercadopago: "Mercado Pago",
  aws: "AWS",
  azure: "Azure",
  stripe: "Stripe",
  abacatepay: "AbacatePay",
  csv: "CSV",
  json: "JSON",
};
export const library = [
  {
    id: "paid_orders",
    metric: "orders",
    op: "compare",
    verify: false,
    title: "How did paid order value change?",
    description:
      "Compare fully paid orders across two creation windows in BRL.",
  },
  {
    id: "verified_change",
    metric: "shop",
    op: "compare",
    verify: true,
    title: "Did completions fall?",
    description:
      "Check both exports before reporting the change in completed work.",
  },
  {
    id: "reconcile_orders",
    metric: "orders",
    op: "reconcile",
    verify: false,
    title: "Do payment records agree?",
    description:
      "Match the full value of the same selected orders at a common cutoff.",
  },
  {
    id: "reconcile_work",
    metric: "shop",
    op: "reconcile",
    verify: false,
    title: "Do the latest counts match?",
    description: "Check the same recent interval in two file formats.",
  },
  {
    id: "verified_orders",
    metric: "orders",
    op: "compare",
    verify: true,
    title: "Can we confirm the change in paid orders?",
    description: "Reconcile each creation window before comparing totals.",
  },
  {
    id: "work_change",
    metric: "shop",
    op: "compare",
    verify: false,
    title: "How much work was completed?",
    description:
      "Compare counts and inspect the rate at the original mix of cohorts.",
  },
  {
    id: "cloud_cost",
    metric: "cloud",
    op: "compare",
    verify: false,
    title: "How did billed usage change after a cloud move?",
    description:
      "Compare AWS and Azure usage charges for one mapped workload over two days.",
  },
];
export const checkout = {
  id: "checkout_overlap",
  metric: "checkout",
  op: "coincide",
  verify: false,
  title: "What coincided with the revenue drop?",
  description:
    "Check a deployment, route p95 and payment failures in the same checkout window.",
};
export const templates = [checkout, ...library];
export function recipeFor({ metric, op, verify, id, selected = roles }) {
  need(
    typeof id === "string" &&
      /^[a-z][a-z0-9_]{0,31}$/.test(id) &&
      !["constructor", "prototype"].includes(id),
    "invalid_id",
  );
  if (metric === "checkout") {
    need(
      selected.includes("revenue") &&
        selected.length >= 2 &&
        selected.every((k) => roles.includes(k)) &&
        new Set(selected).size === selected.length,
      "invalid_roles",
    );
    const recipe = checkoutRecipe(id);
    for (const k of roles) if (!selected.includes(k)) delete recipe.inputs[k];
    return recipe;
  }
  need(metric !== "cloud" || (op === "compare" && !verify), "invalid_step");
  const cap = metrics[metric].capability;
  const [left, right] =
    op === "reconcile"
      ? ["left", "right"]
      : verify
        ? ["baseline", "recent"]
        : ["before", "after"];
  const inputs = { [left]: cap, [right]: cap },
    steps = [];
  if (verify && op === "compare")
    for (const key of [left, right]) {
      inputs["audit_" + key] = cap;
      steps.push({
        op: "reconcile",
        left: key,
        right: "audit_" + key,
        as: key + "_check",
      });
    }
  const output = op === "compare" ? "change" : "difference";
  steps.push({ op, left, right, as: output });
  return { version: 1, id, inputs, steps, output };
}
export function readRecipe(text) {
  need(
    typeof text === "string" && new TextEncoder().encode(text).length <= 32768,
    "too_large",
  );
  const raw = parseUniqueJSON(text);
  // Only accept recipes that can round-trip through these controls losslessly.
  function same(a, b) {
    if (a === null || typeof a !== "object") return a === b;
    return (
      b !== null &&
      typeof b === "object" &&
      Array.isArray(a) === Array.isArray(b) &&
      Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
    );
  }
  if (raw?.version === 2) {
    const selected = roles.filter((k) => Object.hasOwn(raw.inputs ?? {}, k));
    const config = {
      ...checkout,
      id: raw.id,
      ...(selected.length === roles.length ? {} : { selected }),
    };
    if (same(recipeFor(config), raw)) return config;
    throw Error("unsupported_shape");
  }
  for (const entry of library) {
    const config = { ...entry, id: raw?.id };
    if (same(recipeFor(config), raw)) return config;
  }
  throw Error("unsupported_shape");
}

export function bindingsFor(config) {
  const { metric, op, verify, first, second } = config;

  const ids = metrics[metric].sources;
  need(ids.includes(first) && ids.includes(second), "invalid_binding");
  const refs = {};
  const other = (src) => ids.find((i) => i !== src);
  if (op === "reconcile") {
    const period = metric === "orders" ? "all" : "after";
    refs.left = [first, period];
    refs.right = [second, period];
  } else if (verify) {
    refs.baseline = [first, "before"];
    refs.recent = [second, "after"];
    refs.audit_baseline = [other(first), "before"];
    refs.audit_recent = [other(second), "after"];
  } else {
    refs.before = [first, "before"];
    refs.after = [second, "after"];
  }
  return refs;
}
export function simulate(config, samples) {
  const { metric, scenario } = config;
  const recipe = recipeFor(config),
    sample = samples[metric][scenario];
  if (metric === "checkout") {
    const obs = Object.fromEntries(
      Object.keys(recipe.inputs).map((k) => [
        k,
        sample.reports[k][config.choices[k]],
      ]),
    );
    return {
      recipe,
      result: evaluateCoincidence(recipe, obs, sample.before, sample.after),
    };
  }
  const refs = bindingsFor(config);
  const bindings = {},
    observations = {},
    windows = {};
  for (const [key, [source, period]] of Object.entries(refs)) {
    bindings[key] = sample[source].entry.id;
    observations[key] = sample[source].observations[period];
    windows[key] = observations[key].window;
  }
  const selected = [...new Set(Object.values(refs).map(([src]) => src))];
  const catalog = selected.map((src) => sample[src].entry);
  prepareQuery(recipe, bindings, catalog, windows);
  const result = decide(recipe, bindings, catalog, observations);
  return {
    recipe,
    refs,
    observations,
    result,
    analysis: selected.map((src) => sample[src].analysis),
  };
}

// Share only the canonical template, never a custom ID or a host selection.
export function exampleHash(config) {
  const item = templates.find(
    (x) =>
      x.metric === config.metric &&
      x.op === config.op &&
      x.verify === config.verify,
  );
  need(item, "unsupported_shape");
  return "#recipe=" + item.id;
}
export function exampleFromHash(hash) {
  return templates.find((x) => hash === "#recipe=" + x.id);
}
export function formatValue(x, unit, currency) {
  if (x === null) return "Unknown";
  if (unit === "count") return String(x);
  const digits = unit === "microcurrency" ? 6 : 2;
  const raw = String(Math.abs(x)).padStart(digits + 1, "0");
  const fraction = raw.slice(-digits).replace(/0+$/, "").padEnd(2, "0");
  return (
    (x < 0 ? "−" : "") +
    (currency === "BRL" ? "R$" : currency + " ") +
    raw.slice(0, -digits) +
    "." +
    fraction
  );
}
