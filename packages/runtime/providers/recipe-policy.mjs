// Shared by the browser and the checkout. Only normalized observations enter here.
import { compile, evaluate, need } from "./candidates/01-data/composer.mjs";
export const budget = {
  requests: 8,
  bytes: 8 * 1048576,
  millis: 80000,
  chargeMinor: 0,
};

export function prepareQuery(recipe, bindings, entries, windows, liveLimits) {
  const compiled = compile(
    recipe,
    bindings,
    entries,
    liveLimits ?? budget,
    windows,
    !!liveLimits,
  );
  // Extra steps are explicit cross-checks. A dead or unrelated check cannot
  // authorize a conclusion and comparing a file to itself proves nothing.
  const main = recipe.steps.find((s) => s.as === recipe.output);
  for (const s of recipe.steps) {
    if (s.op === "reconcile")
      need(bindings[s.left] !== bindings[s.right], "same_source");
    if (s === main) continue;
    need(
      s.op === "reconcile" &&
        [s.left, s.right].some((k) => k === main.left || k === main.right),
      "unrelated_check",
    );
  }
  return { compiled, main };
}

export function decide(recipe, bindings, projected, observations, liveLimits) {
  const { steps, result } = evaluate(
    recipe,
    bindings,
    projected,
    liveLimits ?? budget,
    observations,
    !!liveLimits,
  );
  const checks = Object.entries(steps)
    .filter(([k]) => k !== recipe.output)
    .map(([, v]) => v.status);
  const verdict = checks.includes("different")
    ? "conflict"
    : checks.includes("inconclusive")
      ? "inconclusive"
      : result.status;
  const blocked = verdict === "conflict" || verdict === "inconclusive";
  return {
    status: verdict,
    delta: blocked ? null : result.delta,
    unit: result.semantic.unit,
    currency: result.semantic.currency,
    capability: result.semantic.capability,
    steps: recipe.steps.map((s) =>
      s.as === recipe.output && blocked
        ? { ...s, status: "inconclusive", delta: null }
        : { ...s, status: steps[s.as].status, delta: steps[s.as].delta },
    ),
  };
}
