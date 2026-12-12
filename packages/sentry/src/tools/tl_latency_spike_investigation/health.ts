// Two adjacent hourly buckets. Sentry echoes project and time, while the scoped
// reader owns the organization, environment and operation filters.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { selection } from "../tl_release_regression_analysis/collect.js";

const hour = 3_600_000;
const project = z.string().regex(/^[a-z][a-z0-9_-]{0,62}$/);
export const request = z.strictObject({ quantile: z.enum(["p50", "p95", "p99"]) });
export const policy = z.strictObject({
  organization: selection.shape.organization, project, environment: selection.shape.project,
  spanOp: z.string().regex(/^[a-z][a-z0-9_.-]{0,63}$/),
  end: z.iso.datetime({ precision: 0 }).refine(t => Date.parse(t) >= 2 * hour && Date.parse(t) % hour === 0),
  minSpans: z.int().min(1).max(1_000_000),
});
const timestamp = z.int().nonnegative();
const count = z.int().nonnegative();
const ms = z.number().min(0).max(86_400_000).refine(n => n === 0 || n >= 0.000001);
const point = z.object({
  timestamp, value: z.number().nullable(), incomplete: z.boolean(), incompleteReason: z.string().nullish(),
});
const response = z.object({
  meta: z.object({ dataset: z.literal("spans"), start: timestamp, end: timestamp,
    ingestion: z.object({ status: z.string(), completeThrough: timestamp }) }),
  timeSeries: z.array(z.object({
    yAxis: z.string(), groupBy: z.tuple([z.object({ key: z.literal("project"), value: project })]),
    meta: z.object({ interval: z.literal(3600), valueUnit: z.string().nullable(), valueType: z.string() }),
    values: z.array(point).max(2),
  })).max(1),
});
const failure = z.strictObject({ state: z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited",
  "malformed", "scope_mismatch", "window_mismatch", "incomplete", "no_data"]) });
const observed = z.strictObject({
  state: z.literal("observed"), project, start: timestamp, end: timestamp, axis: z.string(),
  before: z.number(), after: z.number(),
});
const evidence = z.strictObject({
  scope: policy, request,
  result: z.union([failure, z.strictObject({
    state: z.literal("observed"), counts: observed, latency: z.union([failure, observed]),
  })]),
});
type Evidence = z.output<typeof evidence>;
type Sample = z.output<typeof observed>;
type Failure = z.output<typeof failure>;

function problem(scope: Evidence["scope"], axis: string, sample: Sample): Failure["state"] | undefined {
  if (sample.project !== scope.project || sample.axis !== axis) return "scope_mismatch";
  if (sample.end !== Date.parse(scope.end) || sample.start !== sample.end - 2 * hour) return "window_mismatch";
  const schema = axis === "count()" ? count : ms;
  if (!schema.safeParse(sample.before).success || !schema.safeParse(sample.after).success) return "malformed";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<Evidence> {
  const scope = policy.parse(host), input = request.parse(args);
  const start = Date.parse(scope.end) - 2 * hour;
  async function collect(yAxis: string): Promise<Sample | Failure> {
    const page = await observe(reader, signal, response, "/api/0/organizations/" + scope.organization + "/events-timeseries/", {
      dataset: "spans", project: scope.project, environment: scope.environment, query: "span.op:" + scope.spanOp,
      start: new Date(start).toISOString(), end: scope.end, interval: "1h", disableAggregateExtrapolation: "1",
      groupBy: "project", topEvents: "1", excludeOther: "1", sort: yAxis, yAxis,
    });
    if (page.state !== "observed") return page;
    const { meta, timeSeries: [series] } = page.value;
    if (meta.start !== start || meta.end !== Date.parse(scope.end)) return { state: "window_mismatch" };
    if (meta.ingestion.status !== "healthy" || meta.ingestion.completeThrough < meta.end) return { state: "incomplete" };
    if (!series) return { state: "no_data" };
    const isCount = yAxis === "count()";
    if (series.meta.valueUnit !== (isCount ? null : "millisecond") ||
        series.meta.valueType !== (isCount ? "integer" : "duration")) return { state: "malformed" };
    const [before, after] = series.values;
    if (!before || !after || series.values.some(p => p.incomplete || p.incompleteReason != null)) return { state: "incomplete" };
    if (before.timestamp !== start || after.timestamp !== start + hour) return { state: "window_mismatch" };
    if (before.value === null || after.value === null) return { state: "no_data" };
    const sample: Sample = { state: "observed", project: series.groupBy[0].value, axis: series.yAxis,
      start, end: meta.end, before: before.value, after: after.value };
    const reason = problem(scope, yAxis, sample);
    return reason ? { state: reason } : sample;
  }
  const counts = await collect("count()");
  const binding = { scope, request: input };
  if (counts.state !== "observed") return { ...binding, result: counts };
  const latency = await collect(input.quantile + "(span.duration)");
  return { ...binding, result: { state: "observed", counts, latency } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, request: input, result } = e.data;
  if (JSON.stringify(scope) !== JSON.stringify(p.data) || input.quantile !== q.data.quantile) return null;
  if (result.state !== "observed") return { answer: "unavailable:" + result.state, reason: result.state };
  const { counts, latency } = result;
  if (problem(scope, "count()", counts) ||
      (latency.state === "observed" && problem(scope, input.quantile + "(span.duration)", latency))) return null;
  const volume = `sampled_spans:${counts.before}->${counts.after}`;
  const sampledSpans = { before: counts.before, after: counts.after };
  if (latency.state !== "observed" || Math.min(counts.before, counts.after) < scope.minSpans) {
    const reason = latency.state === "observed" ? "low_volume" : latency.state;
    return { answer: `unavailable:${reason} ${volume}`, reason, sampledSpans };
  }
  const { before, after } = latency;
  const deltaMs = Number((after - before).toPrecision(12));
  const changePct = before === 0 ? null : Number(((after - before) * 100 / before).toFixed(2));
  const answer = `${input.quantile}_ms:${before}->${after} delta_ms:${deltaMs} change_pct:${changePct ?? "unknown"} ${volume}`;
  return { answer, sampledSpans, deltaMs, changePct };
}
