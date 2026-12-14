import { intersectIntervals, accumulateBounds } from "./operators.mjs";
import { z } from "zod";
import { collectors } from "../tasks/aws-metrics.mjs";

const rollout = collectors["aws-cloudwatch/get_metric_data"];
const latency = collectors["aws-cloudwatch/get_metric_statistics"];
const obj = z.strictObject;
const count = z.int().nonnegative();
const index = count.max(47);
const scope = {
  accountId: z.string().regex(/^\d{12}$/),
  region: z.string().regex(/^[a-z]{2}-[a-z]+-\d$/),
  population: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/)
    .refine(s => !/^(unknown|none|null|unavailable|unspecified)$/i.test(s)),
  metric: latency.config.shape.metric, start: latency.config.shape.start,
  period: latency.config.shape.period, periods: latency.config.shape.periods,
};

// Exact request equivalents in ten-thousandths. Compare before rounding or summing.
const points = percent => BigInt(Math.round(percent * 100));
const deviation = ({ a, b, targetB }) => BigInt(b) * 10000n - BigInt(a + b) * points(targetB);
function decimal(value) {
  return (value / 10000n) + "." + String(value % 10000n).padStart(4, "0");
}

function consistentRollout({ scope: s, answer }) {
  const { periods, deviations, tolerancePoints } = answer;
  if (s.a === s.b || s.metric.Dimensions.some(d => d.Name === s.versionDimension) ||
      s.start % s.period || periods.length !== s.periods ||
      deviations !== periods.filter(p => p.status === "outside").length) return false;
  return periods.every((p, i) => {
    const { a, b, targetB, reconciliation: r } = p;
    if (p.at !== s.start + i * s.period || !!r !== !!periods[0].reconciliation ||
        (targetB !== null && Math.round(targetB * 100) / 100 !== targetB)) return false;
    const missing = a === null || b === null;
    const share = missing || a + b === 0 ? null : (100 * b) / (a + b);
    const delta = share === null || targetB === null ? null : share - targetB;
    let status = missing ? "missing_pair" : share === null ? "no_traffic" : "no_target";
    if (delta !== null) {
      const diff = deviation(p);
      status = (diff < 0n ? -diff : diff) > BigInt(a + b) * points(tolerancePoints) ? "outside" : "within";
    }
    if (p.shareB !== share || p.deltaPoints !== delta || p.status !== status) return false;
    if (!r) return true;
    const rest = missing || r.total === null ? null : r.total - a - b;
    return r.unaccounted === rest && r.globalStatus === (rest === 0 ? status : "inconclusive");
  });
}

function consistentLatency({ scope: s, answer }) {
  const { missing, used, samples, rejected, source } = answer;
  const times = [...missing, ...used.map(r => r.at)];
  const ids = [...used, ...rejected].map(r => r.row);
  if (s.start % s.period || times.length !== s.periods || new Set(times).size !== times.length ||
      !times.every(at => at >= s.start && at < s.start + s.period * s.periods && at % s.period === 0) ||
      ids.length > (source === "aws" ? s.periods : 96) || new Set(ids).size !== ids.length ||
      !ids.every(id => id >= 1 && id <= ids.length)) return false;
  return missing.length * s.period === answer.missingSeconds &&
    used.every(r => r.samples > 0 && r.average >= 0) &&
    used.reduce((n, r) => n + r.samples, 0) === samples &&
    (samples ? used.reduce((n, r) => n + r.average * r.samples, 0) / samples : null) === answer.weightedMs;
}

const inputs = {
  rollout: obj({
    diagnostic: z.literal(rollout.name),
    scope: obj({ ...scope, ...rollout.config.pick({ a: true, b: true, versionDimension: true }).shape }),
    answer: rollout.answer.extend({
      pages: z.int().min(1).max(8),
      periods: rollout.answer.shape.periods.min(1).max(48),
    }),
  }).refine(consistentRollout),
  latency: obj({
    diagnostic: z.literal(latency.name),
    scope: obj(scope),
    answer: latency.answer.extend({
      missing: latency.answer.shape.missing.max(48),
      used: latency.answer.shape.used.max(48),
      rejected: latency.answer.shape.rejected.max(96),
    }),
  }).refine(consistentLatency),
};

export function samePopulation(a, b) {
  const left = a.metric, right = b.metric;
  return a.accountId === b.accountId && a.region === b.region && a.population === b.population &&
    left.Namespace === right.Namespace && left.MetricName !== right.MetricName &&
    left.Dimensions.length === right.Dimensions.length &&
    left.Dimensions.every(d => right.Dimensions.some(t => t.Name === d.Name && t.Value === d.Value));
}

const bounds = obj({ lower: count, upper: count });
const equivalent = z.string().regex(/^\d+\.\d{4}$/);
const evidence = obj({
  row: index,
  status: z.enum(["above", "below", "within", "no_traffic", "missing_pair", "no_target", "unreconciled"]),
  b: count.nullable(),
  missing: z.array(index).max(48),
  used: z.array(index).max(48),
  missingSeconds: count,
  sampledSeconds: count,
  outsideSeconds: count,
});
const output = obj({
  outcome: z.enum(["observed", "not_observed", "inconclusive"]),
  metrics: obj({
    deviations: count, unresolvedPeriods: count, deviationB: count,
    missingB: bounds, sampledB: bounds, outsideWindowB: bounds,
    missingSeconds: count, sampledSeconds: count, outsideSeconds: count,
    possibleMissingBUpper: count.nullable(),
    excessB: equivalent, shortfallB: equivalent,
    missingExcessB: obj({ lower: equivalent, upper: equivalent }),
    rejectedLatencyRows: count, unmatchedLatencyPeriods: count,
  }).nullable(),
  evidence: z.array(evidence).max(48),
  limitations: z.array(z.string().max(200)).min(1).max(8),
});

function status(p) {
  if (p.status === "missing_pair") return p.status;
  if (p.reconciliation?.globalStatus === "inconclusive") return "unreconciled";
  return p.status === "outside" ? (deviation(p) > 0n ? "above" : "below") : p.status;
}

async function evaluate({ rollout: traffic, latency: timings }) {
  const { scope: s, answer: { periods } } = traffic;
  if (!samePopulation(s, timings.scope)) {
    return { outcome: "inconclusive", metrics: null, evidence: [],
      limitations: ["Incompatible account, region, population, namespace, metric or dimensions. No join performed."] };
  }
  const { used, missing, rejected } = timings.answer;
  const bin = (from, kind, ref) => ({ from, to: from + timings.scope.period, kind, ref });
  const intervals = [
    ...missing.map((at, i) => bin(at, "missing", i)),
    ...used.map(({ at }, i) => bin(at, "used", i)),
  ];
  const evidence = periods.map((p, row) => ({
    row, status: status(p), b: p.b, ...intersectIntervals(p.at, s.period, intervals),
  }));
  const metrics = {
    deviations: 0, unresolvedPeriods: 0, deviationB: 0,
    missingB: { lower: 0, upper: 0 }, sampledB: { lower: 0, upper: 0 }, outsideWindowB: { lower: 0, upper: 0 },
    missingSeconds: 0, sampledSeconds: 0, outsideSeconds: 0,
    possibleMissingBUpper: 0,
    rejectedLatencyRows: rejected.length,
    unmatchedLatencyPeriods: intervals.filter(t => t.to <= s.start || t.from >= s.start + s.period * s.periods).length,
  };
  let excess = 0n, shortfall = 0n;
  const missingExcess = { lower: 0n, upper: 0n };
  for (const r of evidence) {
    const unresolved = ["unreconciled", "missing_pair", "no_target"].includes(r.status);
    if (unresolved) metrics.unresolvedPeriods++;
    if (!unresolved && r.status !== "above" && r.status !== "below") continue;
    // Unknown coverage could hide a gap. Missing B has no defensible finite cap.
    if (r.sampledSeconds < s.period && metrics.possibleMissingBUpper !== null)
      metrics.possibleMissingBUpper = r.b === null ? null : metrics.possibleMissingBUpper + r.b;
    if (unresolved) continue;
    metrics.deviations++;
    metrics.deviationB += r.b;
    metrics.missingSeconds += r.missingSeconds;
    metrics.sampledSeconds += r.sampledSeconds;
    metrics.outsideSeconds += r.outsideSeconds;
    accumulateBounds(metrics.missingB, r.b, r.missingSeconds, s.period);
    accumulateBounds(metrics.sampledB, r.b, r.sampledSeconds, s.period);
    accumulateBounds(metrics.outsideWindowB, r.b, r.outsideSeconds, s.period);
    const difference = deviation(periods[r.row]);
    if (difference > 0n) {
      excess += difference;
      accumulateBounds(missingExcess, difference, r.missingSeconds, s.period);
    } else shortfall -= difference;
  }
  const limitations = [
    "A sampled latency interval does not imply every request or version B had a latency reading.",
    "Only confirmed deviation periods enter the coverage and target totals. No latency effect or causal claim.",
  ];
  if (!periods[0].reconciliation) limitations.push("A and B define the traffic population. No independent total was supplied.");
  if (metrics.unresolvedPeriods) limitations.push("Some request pairs, targets or independent totals were unresolved.");
  if (evidence.some(r => r.outsideSeconds)) limitations.push("Time outside the latency window is unassessed.");
  if (evidence.some(r => [r.sampledSeconds, r.missingSeconds].some(n => n > 0 && n < s.period)))
    limitations.push("Partial overlaps bound traffic without assuming uniform arrivals. Upper bounds can overlap.");
  if (rejected.length) limitations.push("Rejected latency rows do not count as usable samples.");
  return {
    outcome: metrics.missingB.lower > 0 ? "observed" : metrics.possibleMissingBUpper === 0 ? "not_observed" : "inconclusive",
    metrics: { ...metrics, excessB: decimal(excess), shortfallB: decimal(shortfall),
      missingExcessB: { lower: decimal(missingExcess.lower), upper: decimal(missingExcess.upper) } },
    evidence, limitations,
  };
}

export const analysis = {
  id: "rollout_exposure",
  question: "Did any version B requests fall in rollout deviations during intervals with no usable latency readings?",
  scope: "One reviewed CloudWatch A/B population. Compare the scheduled share with paired counts and intersect latency intervals.",
  inputs, output, evaluate,
};
