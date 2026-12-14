// Browser and host share the measurement contracts. Adapter configuration is
// selected only by the operator. A question cannot supply a provider or file.
import { need, exact, windowOf } from "../candidates/01-data/composer.mjs";
import { signals, compileCoincidence, evaluateCoincidence } from "../coincidence.mjs";

const roles = Object.keys;
const comparison = [
  {
    capability: "work.completed.v1", providers: ["csv", "json", "rest", "graphql"],
    unit: "count", grain: "cohort_record", timeBasis: "completed_at_utc",
    aggregation: "sum_disjoint_records", currency: null, population: "scope_cohorts",
  },
  {
    capability: "commerce.order.fully_paid_face_value.v1", providers: ["stripe", "abacatepay"],
    unit: "minor", grain: "commercial_order", timeBasis: "created_at",
    aggregation: "sum", currency: "BRL", population: "linked_orders_at_cutoff",
  },
  {
    capability: "cost.selected_resource_usage_billed.v1", providers: ["aws", "azure"],
    unit: "microcurrency", grain: "selected_resource_usage_charge", timeBasis: "charge_period_utc",
    aggregation: "sum_billed_cost_usage", currency: "host_currency", population: "mapped_workload",
  },
];
const checkout = {
  revenue: { grain: "verified_order_posting", timeBasis: "posted_at_utc",
    aggregation: "sum_posted_minor", currency: "BRL", population: "linked_orders_at_cutoff" },
  deploy: { grain: "deployment_report", timeBasis: "reported_success_at_utc",
    aggregation: "count_success_reports", currency: null, population: "checkout_environment" },
  latency: { grain: "request_sample", timeBasis: "request_sample_at_utc",
    aggregation: "nearest_rank_p95_min_20", currency: null, population: "checkout_route" },
  failures: { grain: "payment_attempt", timeBasis: "created_at",
    aggregation: "failed_over_terminal", currency: null, population: "dedicated_checkout" },
};
const contracts = comparison.concat(roles(checkout).map(key => {
  const { capability, unit, providers } = signals[key];
  return { capability, providers, unit, ...checkout[key] };
})).map(entry => ({ ...entry, coverage: "complete" }));
const byCapability = new Map(contracts.map(c => [c.capability, c]));
const validId = id => typeof id === "string" && /^[a-z][a-z0-9_]{0,31}$/.test(id) &&
  !["constructor","prototype"].includes(id);

export function semanticCatalog() {
  return structuredClone(contracts);
}

function checkRecipe(recipe) {
  const keys = roles(recipe.inputs ?? {});
  need(validId(recipe.id) && keys.length >= 2 && keys.length <= 8 && keys.every(validId), "invalid_recipe");
  exact(recipe.inputs, keys);
  if (recipe.version === 2) {
    exact(recipe, ["version", "id", "op", "inputs"]);
    need(recipe.op === "coincide", "invalid_step");
    for (const key of keys) {
      exact(recipe.inputs[key], ["capability", "test"]);
      const { capability, test } = recipe.inputs[key];
      need(Object.hasOwn(signals, key) && signals[key].capability === capability, "capability_mismatch");
      need(key === "deploy" ? test === "occurred" : ["increased","decreased"].includes(test), "invalid_step");
    }
  } else {
    exact(recipe, ["version", "id", "inputs", "steps", "output"]);
    need(recipe.version === 1 && Array.isArray(recipe.steps) && recipe.steps.length >= 1 &&
      recipe.steps.length <= 8, "invalid_recipe");
    const cap = recipe.inputs[keys[0]];
    need(comparison.some(c => c.capability === cap) && keys.every(k => recipe.inputs[k] === cap), "capability_mismatch");
    const outputs = new Set(), used = new Set();
    const main = recipe.steps.find(s => s.as === recipe.output);
    need(main && (cap !== comparison[2].capability ||
      (main.op === "compare" && recipe.steps.length === 1)), "invalid_step");
    for (const step of recipe.steps) {
      exact(step, ["op", "left", "right", "as"]);
      const { op, left, right, as } = step;
      need(["compare","reconcile"].includes(op) && keys.includes(left) && keys.includes(right) &&
        left !== right && validId(as) && !keys.includes(as) && !outputs.has(as), "invalid_step");
      if (step !== main) need(op === "reconcile" &&
        [left, right].some(k => [main.left, main.right].includes(k)), "unrelated_check");
      used.add(left); used.add(right); outputs.add(as);
    }
    need(used.size === keys.length, "invalid_roles");
  }
  return keys;
}

export function semanticQuestion(recipe) {
  const keys = checkRecipe(recipe);
  const pins = keys.map(key => {
    const input = recipe.inputs[key];
    const { providers, ...meaning } = byCapability.get(recipe.version === 1 ? input : input.capability);
    return [key, meaning];
  });
  return { version: 1, kind: "semantic", id: recipe.id,
    recipe: structuredClone(recipe), contracts: Object.fromEntries(pins) };
}

export function readSemantic(raw) {
  exact(raw, ["version", "kind", "id", "recipe", "contracts"]);
  need(raw.version === 1 && raw.kind === "semantic" && raw.recipe?.id === raw.id, "invalid_recipe");
  const q = semanticQuestion(raw.recipe);
  exact(raw.contracts, roles(q.contracts));
  for (const [key, contract] of Object.entries(q.contracts)) {
    exact(raw.contracts[key], roles(contract));
    need(roles(contract).every(k => raw.contracts[key][k] === contract[k]), "capability_mismatch");
  }
  return q;
}

function checkOrderMapping(ledger, providers) {
  need(ledger?.brlAttested === true && ledger.oneTimeAttested === true &&
    ledger.noAdjustmentsAttested === true && Array.isArray(ledger.orders) &&
    ledger.orders.length > 0 && ledger.orders.length <= 64, "scope_mismatch");
  const unique = values => values.every(v => typeof v === "string" && v.trim()) &&
    new Set(values).size === values.length;
  need(unique(ledger.orders.map(o => o.alias)), "scope_mismatch");
  for (const provider of providers)
    need(unique(ledger.orders.map(o => o.ids?.[provider])), "scope_mismatch");
}

function checkSource(contract, provider, source) {
  need(byCapability.get(contract.capability).providers.includes(provider), "capability_mismatch");
  need(source && source.coverage === contract.coverage, "incomplete_evidence");
}

// Resolve explicitly selected alternatives, retaining the same periods and
// common host context. planRecipe still validates the complete resolved host,
// budgets and adapter arguments before any file or API is opened.
export function bindSemantic(raw, selection) {
  const { recipe, contracts: pins } = readSemantic(raw);
  const keys = roles(pins);
  const { select = {}, alternatives = {}, ...host } = structuredClone(selection);
  for (const mapping of [select, alternatives]) {
    exact(mapping, roles(mapping));
    need(roles(mapping).every(k => keys.includes(k)), "invalid_roles");
  }
  need(host.version === recipe.version && typeof host.scope === "string" && host.scope.trim() &&
    !["unknown", "unavailable"].includes(host.scope), "scope_mismatch");
  const rolling = host.profile === "checkout" && host.asOf === "now" && Object.hasOwn(host, "windowMinutes");
  if (!rolling) {
    const a = windowOf(host.before), b = windowOf(host.after);
    need(a[1] === b[0] && a[1] - a[0] === b[1] - b[0], "window_mismatch");
  }
  if (recipe.version === 2) {
    need(host.profile === "checkout" && host.sameCheckoutAttested === true, "scope_mismatch");
    exact(host.sources, keys);
    const chosen = {};
    for (const key of keys) {
      const base = host.sources[key], alt = alternatives[key];
      const permitted = byCapability.get(pins[key].capability).providers;
      need(permitted.includes(base.provider), "capability_mismatch");
      if (Object.hasOwn(alternatives, key))
        need(permitted.includes(alt?.provider) && alt.provider !== base.provider, "capability_mismatch");
      const provider = Object.hasOwn(select,key) ? select[key] : base.provider;
      const source = provider === base.provider ? base : alt;
      need(source && source.provider === provider, "missing_source");
      checkSource(pins[key], provider, source);
      host.sources[key] = source;
      chosen[key] = provider;
    }
    if (!rolling) compileCoincidence(recipe, chosen, host.before, host.after);
    if (chosen.revenue) checkOrderMapping(host.ledger, [chosen.revenue]);
  } else {
    need(!roles(alternatives).length, "invalid_host");
    exact(host.bindings, keys);
    const used = new Set();
    for (const key of keys) {
      const pair = host.bindings[key];
      need(Array.isArray(pair) && pair.length === 2, "invalid_binding");
      const provider = Object.hasOwn(select,key) ? select[key] : pair[0];
      checkSource(pins[key], provider, host.sources[provider]);
      host.bindings[key] = [provider, pair[1]];
      used.add(provider);
    }
    for (const { op, left, right } of recipe.steps) {
      const [a, period] = host.bindings[left], [b, other] = host.bindings[right];
      if (op === "reconcile") need(a !== b && period === other, "invalid_binding");
      else need(period === "before" && other === "after", "window_mismatch");
    }
    if (roles(select).length)
      host.sources = Object.fromEntries([...used].map(p => [p, host.sources[p]]));
    const population = pins[keys[0]].population;
    if (population === "linked_orders_at_cutoff") {
      need(host.profile === "payments", "scope_mismatch");
      checkOrderMapping(host, used);
    } else if (population === "mapped_workload") {
      need(host.profile === "focus" && host.equivalentWorkloadAttested === true &&
        /^[A-Z]{3}$/.test(host.currency), "scope_mismatch");
    } else {
      need(!host.profile && Array.isArray(host.cohorts) && host.cohorts.length &&
        new Set(host.cohorts).size === host.cohorts.length, "scope_mismatch");
    }
  }
  return host;
}

const sameRange = (a,b) => Array.isArray(a) && Array.isArray(b) &&
  a.length === 2 && b.length === 2 && a[0] === b[0] && a[1] === b[1];

// Check the actual provider projection against the reviewed plan, including
// data gaps discovered after collection. Never replace a gap with zero.
export function assertSemanticResult(raw, boundHost, findings, summary) {
  const { recipe, contracts: pins } = readSemantic(raw);
  const keys = roles(pins);
  need(summary.id === recipe.id && summary.recipeSha256 === findings.recipeSha256 &&
    summary.populationSha256 === findings.populationSha256 &&
    findings.scope === boundHost.scope && findings.synthetic === boundHost.synthetic &&
    findings.collection?.asOf === summary.asOf, "scope_mismatch");
  if (recipe.version === 2) {
    need(sameRange(summary.before,findings.before) && sameRange(summary.after,findings.after), "window_mismatch");
    const observations = Object.fromEntries(findings.checks.map(c => [c.key, c]));
    exact(observations, keys);
    need(findings.checks.length === keys.length, "invalid_report");
    for (const key of keys) {
      const c = observations[key];
      need(c.provider === boundHost.sources[key].provider && c.provider === summary.bindings[key] &&
        c.capability === pins[key].capability && c.unit === pins[key].unit &&
        c.test === recipe.inputs[key].test && (c.gap === null || c.state === "unknown"), "invalid_report");
    }
    const expected = evaluateCoincidence(recipe, observations, summary.before, summary.after);
    need(expected.status === findings.status, "invalid_report");
  } else {
    const { capability, unit, currency } = pins[keys[0]];
    need(findings.capability === capability && findings.unit === unit &&
      findings.currency === (currency === "host_currency" ? boundHost.currency : currency), "capability_mismatch");
    const inputs = Object.fromEntries(findings.inputs.map(i => [i.role, i]));
    exact(inputs, keys);
    need(findings.inputs.length === keys.length, "invalid_report");
    for (const key of keys) {
      const i = inputs[key];
      need(i.tool === summary.bindings[key] && sameRange(i.window, summary.windows[key]), "scope_mismatch");
      if (i.coverage !== "complete" || i.value === null || !i.evidence.length)
        need(["conflict", "inconclusive"].includes(findings.status) && findings.delta === null, "incomplete_evidence");
    }
  }
  return findings;
}
