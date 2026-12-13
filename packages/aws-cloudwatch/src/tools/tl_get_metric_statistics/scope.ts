// The reader enforces account, region and application binding. CloudWatch
// returns a label and units but does not echo the query's dimensions.
import { createHash } from "node:crypto";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { epochSeconds } from "@hugr-datadog/shared/protocol/snapshot";
import { z } from "zod";
import { assessMetricStatisticsSnapshot, MetricStatisticsSnapshotInput } from "./snapshot.js";

const period = 300, limit = 12;
const metric = { Namespace: "Demo/App", MetricName: "RequestLatency", Unit: "Milliseconds" } as const;
export const request = z.strictObject({ buckets: z.int().min(1).max(limit) });
export const policy = z.strictObject({
  accountId: z.string().regex(/^\d{12}$/), region: z.string().regex(/^[a-z]{2}-[a-z]{1,16}-\d$/),
  app: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
  end: epochSeconds.gt(period * limit).multipleOf(period),
});
const input = z.object({ host: policy, args: request });
const failure = z.enum(["unavailable", "malformed", "timeout", "access_denied", "not_found", "rate_limited"]);

function schemas({ host: { accountId, region, app, end }, args: { buckets } }: z.infer<typeof input>) {
  const scope = createHash("sha256").update(JSON.stringify([accountId, region, app, metric])).digest("hex");
  const start = end - period * buckets;
  const binding = { scope, start, end };
  const snapshot = (rows: unknown) => ({
    windowStart: start, windowEnd: end, periodSeconds: period,
    metricAlias: metric.MetricName, unitAlias: metric.Unit, buckets: rows,
  });
  // Reuse the qualified snapshot's grid, uniqueness and extrema consistency
  // checks in both directions. Latencies must also be nonnegative.
  const rows = z.array(z.strictObject({
    start: epochSeconds, sampleCount: z.int().positive(), sum: z.number().nonnegative(),
    minimum: z.number().nonnegative(), maximum: z.number().nonnegative(),
  })).max(buckets).refine(list => MetricStatisticsSnapshotInput.safeParse(snapshot(list)).success);
  const response = z.object({
    Label: z.literal(metric.MetricName),
    Datapoints: z.array(z.object({
      Timestamp: epochSeconds, Unit: z.literal(metric.Unit), SampleCount: z.number(),
      Sum: z.number(), Minimum: z.number(), Maximum: z.number(),
    })).max(buckets),
  }).transform(({ Datapoints }) => Datapoints.map(p => ({
    start: p.Timestamp, sampleCount: p.SampleCount, sum: p.Sum, minimum: p.Minimum, maximum: p.Maximum,
  })).sort((a, b) => a.start - b.start)).pipe(rows);
  const evidence = z.strictObject({
    scope: z.literal(scope), start: z.literal(start), end: z.literal(end), observation: z.union([failure, rows]),
  });
  return { binding, snapshot, response, evidence };
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const parsed = input.parse({ host, args });
  const { response, binding } = schemas(parsed);
  const result = await observe(reader, signal, response, "GetMetricStatistics", {
    ...metric, Dimensions: JSON.stringify([{ Name: "Application", Value: parsed.host.app }]),
    Statistics: JSON.stringify(["SampleCount", "Sum", "Minimum", "Maximum"]),
    Period: String(period), StartTime: String(binding.start), EndTime: String(binding.end),
  });
  return { ...binding, observation: result.state === "observed" ? result.value : result.state };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const parsed = input.safeParse({ host, args });
  if (!parsed.success) return null;
  const { evidence, snapshot, binding } = schemas(parsed.data);
  const verified = evidence.safeParse(raw);
  if (!verified.success) return null;
  const { observation } = verified.data;
  if (typeof observation === "string") return { ...binding, answer: "latency unknown (" + observation + ")" };

  const report = assessMetricStatisticsSnapshot(snapshot(observation), () => new Date(binding.end * 1000));
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { counts, weightedMean, observedMinimum, observedMaximum, missingStarts } = findings;
  const prefix = "latency " + counts.observed + "/" + counts.expected + " buckets, ";
  const answer = prefix + (weightedMean === null ? "unknown, no observed samples" :
    counts.samples + " samples, mean " + Number(weightedMean.toFixed(2)) + " ms, min " +
    observedMinimum + " ms, max " + observedMaximum + " ms, observed samples only");
  return { ...binding, answer, counts, weightedMean, observedMinimum, observedMaximum, missingStarts };
}
