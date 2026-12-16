import { z } from "zod";

export const description = "Does the reported state at this exact transition agree with the supplied M-of-N rule? Uses local version history and period aggregates only. No provider replay or causal attribution.";

const alias = z.string().min(1).max(40).regex(/^[A-Za-z][A-Za-z0-9_-]*$/);
const time = z.int().min(0).max(253402300799);
const count = z.int().min(1).max(12);
const quantity = z.number().min(-1e15).max(1e15);
const coverage = z.enum(["complete", "partial"]);
const state = z.enum(["OK", "ALARM", "INSUFFICIENT_DATA"]);

export const input = z.strictObject({
  alarmAlias: alias.describe("Local alias for one alarm incarnation in the host scope"),
  transitionAt: time.describe("Exact transition timestamp in Unix seconds"),
});

const history = z.strictObject({
  at: time, from: state, to: state,
  evaluationEnd: time.nullable().describe("Exclusive end of last evaluated period, Unix seconds"),
}).refine(r => r.from !== r.to && (r.evaluationEnd === null || r.evaluationEnd <= r.at));

const series = {
  seriesAlias: alias.describe("Identifies metric, dimensions and statistic within the host scope"),
  unit: alias,
  periodSeconds: z.int().min(1).max(86400),
};
const configuration = z.strictObject({
  revision: alias,
  effectiveFrom: time,
  effectiveUntil: time.nullable().describe("Exclusive Unix second, null for open end"),
  ...series, periods: count, required: count,
  comparison: z.enum(["gt", "gte", "lt", "lte"]),
  threshold: quantity,
  missingPolicy: z.enum(["breach", "within"]).nullable(),
}).refine(r => r.required <= r.periods && (r.effectiveUntil === null || r.effectiveUntil > r.effectiveFrom));

export const source = z.strictObject({
  scopeAlias: alias, alarmAlias: alias,
  historyCoverage: coverage, configurationCoverage: coverage,
  revisionIssue: z.enum(["configuration_partial", "configuration_conflict", "configuration_missing"]).optional(),
  pointCoverage: coverage.describe("Complete certifies that omitted slots in the evaluated series had no datapoint"),
  history: z.array(history).max(12),
  configurations: z.array(configuration).max(8),
  points: z.array(z.strictObject({ ...series, end: time, value: quantity })).max(36),
});

const slot = z.strictObject({
  end: time,
  status: z.enum(["breach", "within", "missing", "unresolved", "conflict"]),
});
const total = z.int().min(0).max(12).nullable();
const thresholdCase = z.strictObject({
  condition: z.enum(["met", "not_met"]),
  pivot: quantity.nullable(),
  pivotEnds: z.array(time).max(12),
  fixedByMissing: z.boolean(),
});
export const answer = z.strictObject({
  revision: alias.nullable(), reportedState: state.nullable(),
  condition: z.enum(["met", "not_met", "unknown"]),
  agreement: z.enum(["consistent", "inconsistent", "unknown"]),
  reason: z.enum([
    "alarm_mismatch", "transition_missing", "history_conflict", "history_partial",
    "evaluation_end_unknown", "configuration_missing", "configuration_conflict",
    "configuration_partial", "window_invalid", "point_conflict", "points_partial",
    "missing_policy_unknown", "observations_decisive", "missing_policy_decisive",
  ]),
  observedBreaches: total, observedWithin: total, missing: total, unresolved: total, conflicts: total,
  slots: z.array(slot).max(12),
  sensitivity: z.strictObject({
    required: count, comparison: configuration.shape.comparison, threshold: quantity, unit: alias,
    missingPolicy: configuration.shape.missingPolicy,
    missingAsWithin: thresholdCase, missingAsBreach: thresholdCase,
  }).optional(),
});

type Result = z.infer<typeof answer>;
type Data = z.infer<typeof source>;

export function analyze(query: z.infer<typeof input>, data: Data): Result {
  const result: Result = {
    revision: null, reportedState: null, condition: "unknown", agreement: "unknown",
    reason: "alarm_mismatch", observedBreaches: null, observedWithin: null,
    missing: null, unresolved: null, conflicts: null, slots: [],
  };
  const finish = (reason: Result["reason"]): Result => ({ ...result, reason });
  if (query.alarmAlias !== data.alarmAlias) return result;
  const events = data.history.filter(r => r.at === query.transitionAt);
  const event = events[0];
  if (!event) return finish(data.historyCoverage === "partial" ? "history_partial" : "transition_missing");
  if (events.length !== 1) return finish("history_conflict");
  result.reportedState = event.to;
  if (data.historyCoverage !== "complete") return finish("history_partial");
  if (data.revisionIssue) return finish(data.revisionIssue);
  const end = event.evaluationEnd;
  if (end === null) return finish("evaluation_end_unknown");

  const active = data.configurations.filter(r =>
    r.effectiveFrom <= event.at && (r.effectiveUntil === null || event.at < r.effectiveUntil));
  const rule = active[0];
  if (!rule) return finish(data.configurationCoverage === "partial" ? "configuration_partial" : "configuration_missing");
  if (active.length !== 1 || data.configurations.filter(r => r.revision === rule.revision).length !== 1)
    return finish("configuration_conflict");
  if (data.configurationCoverage !== "complete") return finish("configuration_partial");
  result.revision = rule.revision;
  if (end < rule.periods * rule.periodSeconds) return finish("window_invalid");

  const points = data.points.filter(p => p.seriesAlias === rule.seriesAlias &&
    p.unit === rule.unit && p.periodSeconds === rule.periodSeconds);
  const breaches = (v: number) => {
    switch (rule.comparison) {
      case "gt": return v > rule.threshold;
      case "gte": return v >= rule.threshold;
      case "lt": return v < rule.threshold;
      case "lte": return v <= rule.threshold;
    }
  };
  const observed: { end: number; value: number }[] = [];
  for (let i = rule.periods - 1; i >= 0; i--) {
    const at = end - i * rule.periodSeconds;
    const values = new Set(points.filter(p => p.end === at).map(p => p.value));
    const value = values.values().next().value;
    if (values.size === 1 && value !== undefined) observed.push({ end: at, value });
    result.slots.push({
      end: at,
      status: values.size > 1 ? "conflict" : value === undefined
        ? data.pointCoverage === "complete" ? "missing" : "unresolved"
        : breaches(value) ? "breach" : "within",
    });
  }
  const tally = (s: z.infer<typeof slot>["status"]) => result.slots.filter(p => p.status === s).length;
  result.observedBreaches = tally("breach");
  result.observedWithin = tally("within");
  result.missing = tally("missing");
  result.unresolved = tally("unresolved");
  result.conflicts = tally("conflict");
  if (result.conflicts) return finish("point_conflict");
  if (data.pointCoverage === "partial") return finish("points_partial");

  // Under each imputation the k-th most extreme observation controls the M-of-N
  // condition at ANY threshold. Preserve tied timestamps, including equal values
  // from different periods, without counting replayed measurements twice.
  const high = rule.comparison === "gt" || rule.comparison === "gte";
  observed.sort((a, b) => (high ? b.value - a.value : a.value - b.value) || a.end - b.end);
  function scenario(imputed: number): z.infer<typeof thresholdCase> {
    const rank = required - imputed;
    const pivot = observed[rank - 1]?.value ?? null;
    return {
      condition: rank <= 0 || (pivot !== null && breaches(pivot)) ? "met" : "not_met",
      pivot, pivotEnds: observed.filter(p => p.value === pivot).map(p => p.end),
      fixedByMissing: pivot === null,
    };
  }
  const { required, comparison, threshold, unit, missingPolicy } = rule;
  result.sensitivity = {
    required, comparison, threshold, unit, missingPolicy,
    missingAsWithin: scenario(0), missingAsBreach: scenario(result.missing),
  };

  // Only an ambiguous interval [observed breaches, observed breaches + missing] needs imputation.
  const met = result.observedBreaches >= rule.required;
  const ambiguous = !met && result.observedBreaches + result.missing >= rule.required;
  if (ambiguous && rule.missingPolicy === null) return finish("missing_policy_unknown");
  const condition = met || (ambiguous && rule.missingPolicy === "breach");
  result.condition = condition ? "met" : "not_met";
  if (event.to !== "INSUFFICIENT_DATA")
    result.agreement = (event.to === "ALARM") === condition ? "consistent" : "inconsistent";
  return finish(ambiguous ? "missing_policy_decisive" : "observations_decisive");
}
