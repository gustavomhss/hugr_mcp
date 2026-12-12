// One host-selected local projection with scalar scope keys. No provider access.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { MetricDeviationSnapshotInput, assessMetricDeviationSnapshot } from "./snapshot.js";

const { metricAlias, unitAlias, comparisonKey, statistic, baselineStart, recentStart, windowEnd,
  periodSeconds, deviationThreshold } = MetricDeviationSnapshotInput.shape;
export const request = z.strictObject({ metricAlias });
export const policy = z.strictObject({
  metricAlias, unitAlias, comparisonKey, statistic, baselineStart, recentStart, windowEnd,
  periodSeconds, deviationThreshold,
}).refine(scope => MetricDeviationSnapshotInput.safeParse({ ...scope, points: [] }).success);

const path = "fixture:aws-cloudwatch/metric_anomaly_check";
const source = z.literal(path);
const projection = z.strictObject({ source, snapshot: MetricDeviationSnapshotInput });
const series = z.strictObject({ metricAlias, unitAlias, comparisonKey, statistic, periodSeconds });
const windowFields = { series, start: baselineStart, end: windowEnd };
const buckets = MetricDeviationSnapshotInput.shape.points;
const input = z.strictObject({
  source,
  baseline: z.strictObject({ ...windowFields, points: buckets.max(60) }),
  recent: z.strictObject({ ...windowFields, points: buckets.max(30) }),
  note: z.string().max(64).optional(),
});
const evidence = z.union([
  z.strictObject({ scope: policy, observation: projection, failure: z.null() }),
  z.strictObject({ scope: policy, observation: z.null(), failure: z.enum([
    "timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch",
  ]) }),
]);
type Scope = z.output<typeof policy>;

function matches(scope: Scope, value: Scope) {
  return (Object.keys(scope) as (keyof Scope)[]).every(k => scope[k] === value[k]);
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
  Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  const query = request.parse(args);
  if (query.metricAlias !== scope.metricAlias) throw Error("Outside permitted scope");
  const result = await observe(reader, signal, input, path, query);
  if (result.state !== "observed") return { scope, observation: null, failure: result.state };
  const { source, baseline, recent } = result.value;
  for (const part of [baseline, recent]) {
    if ((Object.keys(part.series) as (keyof typeof part.series)[]).some(k => part.series[k] !== scope[k]) ||
        part.points.some(p => p.start < part.start || p.start >= part.end))
      return { scope, observation: null, failure: "scope_mismatch" };
  }
  if (baseline.start !== scope.baselineStart || baseline.end !== scope.recentStart ||
      recent.start !== scope.recentStart || recent.end !== scope.windowEnd)
    return { scope, observation: null, failure: "scope_mismatch" };
  const combined = MetricDeviationSnapshotInput.safeParse({ ...scope, points: [...baseline.points, ...recent.points] });
  if (!combined.success) return { scope, observation: null, failure: "malformed" };
  return { scope, observation: { source, snapshot: combined.data }, failure: null };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, observation, failure } = e.data;
  if (!matches(p.data, scope) || scope.metricAlias !== q.data.metricAlias) return null;
  const prefix = "Observed buckets only: ";
  if (!observation) return { answer: prefix + `unknown (${failure})`, failure };
  if (!matches(scope, observation.snapshot)) return null;
  const report = assessMetricDeviationSnapshot(observation.snapshot);
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { baselineObserved, baselineExpected, recentObserved, recentExpected, outsideBand } = findings.counts;
  const coverage = `${baselineObserved}/${baselineExpected} baseline, ${recentObserved}/${recentExpected} recent, `;
  const comparison = outsideBand === null ? `unknown (${findings.comparisonState})`
    : `${outsideBand}/${recentObserved} outside, mean ${findings.recentMeanDirection}`;
  return { answer: prefix + coverage + comparison, findings };
}
