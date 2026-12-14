// A role carries a measurement contract. A conjunction is evaluated over the
// same two adjacent windows. No arithmetic between different units.
import { need, exact, windowOf } from "./candidates/01-data/composer.mjs";
export const signals = {
  revenue: {
    capability: "commerce.posted_brl_sales.v1",
    providers: ["stripe", "abacatepay"],
    unit: "BRL_minor",
    label: "Posted revenue",
  },
  deploy: {
    capability: "release.success_report.v1",
    providers: ["vercel", "github"],
    unit: "reports",
    label: "Deployment",
  },
  latency: {
    capability: "http.route_sample_p95.v1",
    providers: ["sentry", "cloudwatch"],
    unit: "ms",
    label: "Route p95",
  },
  failures: {
    capability: "payments.terminal_failure_share.v1",
    providers: ["mercadopago", "stripe"],
    unit: "failure_rate",
    label: "Payment failures",
  },
};
export const roles = Object.keys(signals);
export function checkoutRecipe(id) {
  return {
    version: 2,
    id,
    op: "coincide",
    inputs: Object.fromEntries(
      roles.map((key) => [
        key,
        {
          capability: signals[key].capability,
          test:
            key === "deploy"
              ? "occurred"
              : key === "revenue"
                ? "decreased"
                : "increased",
        },
      ]),
    ),
  };
}
export function compileCoincidence(recipe, bindings, before, after) {
  const keys = Object.keys(recipe.inputs);
  need(
    keys.length >= 2 && keys.every((k) => Object.hasOwn(signals, k)),
    "invalid_roles",
  );
  exact(bindings, keys);
  windowOf(before);
  windowOf(after);
  need(
    before[1] === after[0] && before[1] - before[0] === after[1] - after[0],
    "window_mismatch",
  );
  return keys.map((key) => {
    const { capability, test } = recipe.inputs[key],
      spec = signals[key];
    need(
      capability === spec.capability && spec.providers.includes(bindings[key]),
      "capability_mismatch",
    );
    need(
      key === "deploy"
        ? test === "occurred"
        : ["increased", "decreased"].includes(test),
      "invalid_step",
    );
    return { key, test, provider: bindings[key] };
  });
}
export function evaluateCoincidence(recipe, observations, before, after) {
  const bindings = Object.fromEntries(
    Object.entries(observations).map(([key, o]) => [key, o.provider]),
  );
  const checks = compileCoincidence(recipe, bindings, before, after).map(
    ({ key, test, provider }) => {
      const o = observations[key];
      need(
        o.capability === signals[key].capability &&
          o.unit === signals[key].unit,
        "capability_mismatch",
      );
      const unknown = o.gap !== null;
      if (!unknown) {
        need(
          Number.isFinite(o.before) && Number.isFinite(o.after),
          "invalid_observation",
        );
        if (key === "failures")
          need(o.beforeCount > 0 && o.afterCount > 0, "invalid_observation");
      }
      let state = "unknown";
      if (!unknown) {
        // Compare ratios without rounding. Input counts are bounded by the adapters.
        const diff =
          key === "failures"
            ? o.after * o.beforeCount - o.before * o.afterCount
            : o.after - o.before;
        const yes =
          test === "occurred"
            ? o.after > 0
            : test === "increased"
              ? diff > 0
              : diff < 0;
        state = yes ? "met" : "not_met";
      }
      return { key, test, state, ...o };
    },
  );
  const status = checks.some((c) => c.state === "unknown")
    ? "inconclusive"
    : checks.every((c) => c.state === "met")
      ? "coincided"
      : "not_coincident";
  const missing = checks.find((c) => c.state === "unknown");
  const negative = checks.find((c) => c.state === "not_met");
  const nextCheck = missing
    ? "Resolve the evidence gap for " +
      signals[missing.key].label +
      " before interpreting the combined result."
    : negative
      ? "Inspect the evidence for " +
        signals[negative.key].label +
        " before linking the changes."
      : checks.some((c) => c.key === "deploy")
        ? "Compare requests for the previous and new revisions in the later window."
        : checks.some((c) => c.key === "failures")
          ? "Link retries to orders and check which attempts later recovered."
          : "Compare traffic volume and the order mix across these windows.";
  return {
    status,
    before,
    after,
    checks,
    nextCheck,
    limitation: "window_overlap_only_no_causal_or_onset_inference",
  };
}
