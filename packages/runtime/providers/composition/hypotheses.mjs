// Rank declared evidence patterns for investigation. No fitted weights,
// probabilities or causal effects are inferred from the observed counts.
import { z } from "zod";
import { orderSteps } from "./v2.mjs";

export function hypothesisSchemas({ id, alias, judgment }) {
  const check = z.strictObject({ id, check: z.int().min(0).max(3) });
  const ref = z.union([check, z.strictObject({ set: alias })]);
  const refs = z.array(ref).min(1).max(4);
  const finding = z.strictObject({
    name: alias,
    status: z.enum(["supported", "opposed", "mixed", "no_signal", "inconclusive"]),
    rank: z.int().min(1).max(6).nullable(),
    evidence: z.array(z.strictObject({
      ref, role: z.enum(["support", "against"]), outcome: judgment,
    })).min(1).max(8),
  });
  return {
    when: check.extend({ outcome: z.enum(["observed", "not_observed"]) }).optional(),
    hypotheses: z.array(z.strictObject({ name: alias, support: refs, against: refs.optional() })).min(1).max(6).optional(),
    rankings: z.array(finding).min(1).max(6).optional(),
  };
}

function validCheck(steps, ref) {
  const check = steps.find(step => step.id === ref.id)?.checks[ref.check];
  return check && !check.guard;
}

export function orderPlan(steps) {
  if (!steps.some(step => step.when)) return orderSteps(steps);
  if (steps.some(step => step.when && !validCheck(steps, step.when))) return null;
  const edges = steps.map(step => step.when
    ? { ...step, dependsOn: [...step.dependsOn ?? [], step.when.id] } : step);
  return orderSteps(edges)?.map(({ id }) => steps.find(step => step.id === id)) ?? null;
}

export function conditionHolds(answers, when) {
  const checks = answers.get(when.id)?.checks;
  return checks?.[when.check]?.outcome === when.outcome &&
    checks.every(rule => !rule.guard || rule.outcome === "observed");
}

export function validHypotheses({ hypotheses = [], steps, sets = [] }) {
  const names = new Set();
  for (const { name, support, against = [] } of hypotheses) {
    if (names.has(name)) return false;
    names.add(name);
    const seen = new Set();
    for (const ref of [...support, ...against]) {
      const key = ref.set ?? ref.id + "#" + ref.check;
      if (seen.has(key)) return false;
      seen.add(key);
      if (ref.set ? !sets.some(rule => rule.name === ref.set) : !validCheck(steps, ref)) return false;
    }
  }
  return true;
}

export function evaluateHypotheses(hypotheses, answers, sets, validScope) {
  const rows = hypotheses.map(({ name, support, against = [] }) => {
    const evidence = [];
    function count(refs, role) {
      let matches = 0;
      for (const ref of refs) {
        const check = ref.set ? sets.find(row => row.name === ref.set) : answers.get(ref.id)?.checks[ref.check];
        const outcome = check?.outcome ?? "inconclusive";
        evidence.push({ role, ref, outcome });
        if (outcome === "observed") matches++;
      }
      return matches;
    }
    const hits = count(support, "support"), opposed = count(against, "against");
    const status = !validScope || evidence.some(item => item.outcome === "inconclusive") ? "inconclusive"
      : opposed ? (hits ? "mixed" : "opposed") : hits ? "supported" : "no_signal";
    return { name, status, rank: null, evidence, fraction: hits / support.length };
  });
  // Equal support fractions tie. Never rank hypotheses with observed opposition,
  // or rank any hypothesis if one of the alternatives could not be assessed.
  if (!rows.some(row => row.status === "inconclusive")) {
    const supported = rows.filter(row => row.status === "supported");
    for (const row of supported) row.rank = 1 + supported.filter(r => r.fraction > row.fraction).length;
  }
  return rows.map(({ fraction, ...finding }) => finding);
}
