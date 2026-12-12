// Isolated composition of two existing offline analyses. A host binds the
// normalized readers to one authorized service, project and shared UTC clock.
import { z } from "zod";
import { assessChangeWindowAssociation } from "@hugr/pagerduty/change-window-association-snapshot";
import { assessReleaseRateSnapshot } from "@hugr/sentry/release-error-rate-snapshot";
import { observationId as id, epochSeconds as seconds } from "@hugr-datadog/shared/protocol/snapshot";

const request = z.strictObject({ incident: id, release: id });
const policy = z.strictObject({
  service: id, project: id, comparisonKey: id,
  start: seconds, end: seconds, capturedAt: seconds,
  // Maximum uncertainty of a *difference* between the two source clocks.
  clockTolerance: z.number().int().min(0).max(3600),
  minimumPopulation: z.number().int().min(1).max(1_000_000_000),
  increaseThresholdBasisPoints: z.number().int().min(1).max(10_000),
}).refine(p => p.start < p.end && p.end - p.start <= 2_678_400 && p.capturedAt >= p.end);
type Query = { service: string; project: string; start: number; end: number };
type Reader<T> = (query: T, signal: AbortSignal) => Promise<unknown>;
export type WindowReaders = {
  incident: Reader<Query & { incident: string }>;
  release: Reader<Query & { release: string }>;
  changes: Reader<Query>;
  traffic: Reader<Query & { release: string; at: number; comparisonKey: string }>;
};

async function read<T>(signal: AbortSignal, schema: z.ZodType<T>, load: () => Promise<unknown>) {
  signal.throwIfAborted();
  try {
    const data = await load();
    signal.throwIfAborted();
    const parsed = schema.safeParse(data);
    if (!parsed.success) return { state: "invalid" } as const;
    return { state: "observed", value: parsed.data } as const;
  } catch {
    signal.throwIfAborted();
    return { state: "unavailable" } as const;
  }
}

const count = z.number().int().min(0).max(1_000_000_000);
const sample = z.strictObject({ start: seconds, end: seconds, population: count, affected: count,
  firstErrorAt: seconds.nullable() }).refine(s => s.affected <= s.population && s.start < s.end &&
    (s.firstErrorAt === null || (s.affected > 0 && s.firstErrorAt >= s.start && s.firstErrorAt < s.end)));
function relative(time: number | null, reference: number | null, tolerance: number) {
  if (time === null || reference === null) return "unknown";
  if (Math.abs(time - reference) <= tolerance) return "within_clock_tolerance";
  return time < reference ? "before" : "after";
}

export function bindIncidentWindow(readers: WindowReaders, config: unknown) {
  const p = policy.parse(config);
  const query: Query = { service: p.service, project: p.project, start: p.start, end: p.end };
  const scope = z.strictObject({
    service: z.literal(p.service), project: z.literal(p.project), start: z.literal(p.start), end: z.literal(p.end),
  });
  const time = seconds.refine(t => t >= p.start && t < p.end);
  const now = () => new Date(p.capturedAt * 1000);
  return async (raw: unknown, signal: AbortSignal) => {
    const { incident, release } = request.parse(raw);
    const [event, deploy, changes] = await Promise.all([
      read(signal, scope.extend({ incident: z.literal(incident), at: time }),
        () => readers.incident({ ...query, incident }, signal)),
      read(signal, scope.extend({ release: z.literal(release), at: time }),
        () => readers.release({ ...query, release }, signal)),
      read(signal, scope.extend({ complete: z.boolean(),
        rows: z.array(z.strictObject({ alias: id, at: time.nullable() })).max(24)
          .refine(rows => new Set(rows.map(r => r.alias)).size === rows.length),
      }), () => readers.changes({ ...query }, signal)),
    ]);
    signal.throwIfAborted();
    const eventAt = event.state === "observed" ? event.value.at : null;
    const releaseAt = deploy.state === "observed" ? deploy.value.at : null;
    const observed = changes.state === "observed" ? changes.value.rows : [];
    const timeline = assessChangeWindowAssociation({
      scopeAlias: p.service, capturedAt: p.capturedAt, basis: "supplied_common_origin_change_offsets",
      selectionState: changes.state === "observed" && changes.value.complete ? "complete" : "partial",
      windowSeconds: p.end - p.start, eventOffsetSeconds: eventAt === null ? null : eventAt - p.start,
      beforeSeconds: eventAt === null ? 0 : eventAt - p.start,
      afterSeconds: eventAt === null ? 0 : p.end - eventAt,
      changes: observed.map(r => ({ alias: r.alias, offsetSeconds: r.at === null ? null : r.at - p.start })),
    }, now);
    const association = timeline.kind === "not_scored" ? timeline.findings : timeline.envelope.findings;
    const evidence = {
      ...query, incident, release, eventAt, releaseAt, clockTolerance: p.clockTolerance,
      incidentRelativeToRelease: relative(eventAt, releaseAt, p.clockTolerance),
      incidentSource: event.state, releaseSource: deploy.state, changeSource: changes.state,
      changesComplete: changes.state === "observed" && changes.value.complete,
      changes: association.changes.map(row => ({
        alias: row.alias, signedSecondsFromIncident: row.signedDeltaSeconds,
        at: row.offsetSeconds === null ? null : p.start + row.offsetSeconds,
        relativeToIncident: relative(row.signedDeltaSeconds, 0, p.clockTolerance),
      })),
      // The nearest observed change is not a causal ranking.
      causalAttribution: "not_established",
    };
    const unknown = { rate: null, firstObservedErrorAt: null, firstObservedErrorRelativeToRelease: "unknown" };
    if (releaseAt === null) return { ...evidence, ...unknown, trafficSource: "not_requested" };
    // Use the largest equal-duration pair that fits inside the host window.
    const radius = Math.min(releaseAt - p.start, p.end - releaseAt);
    if (!radius) return { ...evidence, ...unknown, trafficSource: "no_baseline_window" };
    const start = releaseAt - radius, end = releaseAt + radius;
    const traffic = await read(signal, scope.extend({
      start: z.literal(start), end: z.literal(end),
      release: z.literal(release), at: z.literal(releaseAt), comparisonKey: z.literal(p.comparisonKey),
      complete: z.boolean(), baseline: sample, recent: sample,
    }).refine(t => t.baseline.start === start && t.recent.end === end &&
      t.baseline.end === releaseAt && t.recent.start === releaseAt),
    () => readers.traffic({ ...query, start, end, release, at: releaseAt, comparisonKey: p.comparisonKey }, signal));
    signal.throwIfAborted();
    if (traffic.state !== "observed") return { ...evidence, ...unknown, trafficSource: traffic.state };
    const t = traffic.value;
    const normalize = (s: z.infer<typeof sample>) => ({
      state: t.complete ? "complete" : "partial", population: s.population, affected: s.affected,
    });
    const report = assessReleaseRateSnapshot({
      scopeAlias: p.service, releaseAlias: release, releaseAt, comparisonKey: p.comparisonKey,
      basis: "request_error_fraction", selectionState: t.complete ? "complete" : "partial",
      baselineStart: t.baseline.start, baselineEnd: t.baseline.end,
      recentStart: t.recent.start, recentEnd: t.recent.end,
      minimumPopulation: p.minimumPopulation, increaseThresholdBasisPoints: p.increaseThresholdBasisPoints,
      rows: [{ alias: p.project, baseline: normalize(t.baseline), recent: normalize(t.recent) }],
    }, now);
    const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
    // Do not use a later timestamp if earlier errors lack an observation time.
    const first = !t.complete ? null : t.baseline.affected > 0 ? t.baseline.firstErrorAt : t.recent.firstErrorAt;
    return { ...evidence, trafficSource: t.complete ? "complete" : "partial",
      trafficStart: start, trafficEnd: end, comparisonKey: p.comparisonKey, minimumPopulation: p.minimumPopulation,
      increaseThresholdBasisPoints: p.increaseThresholdBasisPoints, rate: findings.rows[0]!,
      firstObservedErrorAt: first, firstObservedErrorRelativeToRelease: relative(first, releaseAt, p.clockTolerance) };
  };
}
