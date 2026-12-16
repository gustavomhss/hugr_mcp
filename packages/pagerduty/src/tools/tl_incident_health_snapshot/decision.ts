import { z } from "zod";

export const description = "Which affected services sustained recovery for the requested minutes? With history, identifies the services limiting joint recovery and seconds still needed at the exclusive cutoff. Current impacts alone identify affected services but cannot establish recovery for any threshold.";

const id = z.string().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(253402300799).describe("Unix seconds UTC");
const range = z.strictObject({ start: time, end: time });
const state = z.enum(["operational", "impacted", "unknown"]);

export const input = z.strictObject({
  incidentId: id.describe("Authorized incident alias"),
  minimumStableMinutes: z.number().int().min(1).max(43200).describe("Required uninterrupted operational minutes"),
});

const impactStatus = z.enum(["impacted", "not_impacted"]);
const history = z.strictObject({
  incidentId: id,
  openedAt: time,
  cutoff: time.describe("Exclusive observation cutoff in Unix seconds"),
  servicesComplete: z.boolean().describe("All affected services listed"),
  historyComplete: z.boolean().describe("History export was not truncated. Missing intervals still count as gaps."),
  services: z.array(z.strictObject({ serviceId: id })).max(8).describe("Affected services for this incident"),
  current: z.strictObject({
    observedAt: time,
    rows: z.array(z.strictObject({ serviceId: id, status: impactStatus })).max(8),
  }).optional(),
  intervals: z.array(range.extend({ serviceId: id, state })).max(32)
    .describe("Service status valid throughout [start, end) in Unix seconds, not isolated samples"),
}).superRefine((s, ctx) => {
  const members = new Set(s.services.map(r => r.serviceId));
  if (members.size !== s.services.length || s.openedAt >= s.cutoff)
    ctx.addIssue({ code: "custom", message: "Expected unique services and a positive observation window" });
  if (s.current) {
    const ids = s.current.rows.map(r => r.serviceId);
    if (s.current.observedAt < s.cutoff || new Set(ids).size !== ids.length || ids.some(key => !members.has(key)))
      ctx.addIssue({ code: "custom", message: "Invalid current impact observation" });
  }
  for (const r of s.intervals) {
    if (!members.has(r.serviceId) || r.start >= r.end)
      ctx.addIssue({ code: "custom", message: "Invalid service reference or interval" });
  }
});

const impacts = z.strictObject({
  mode: z.literal("current_impacts"), incidentId: id, openedAt: time, observedAt: time,
  impacted: z.array(id).max(8).refine(ids => new Set(ids).size === ids.length),
}).refine(d => d.openedAt <= d.observedAt);
export const source = z.union([history, impacts]);

const uncertainty = range.extend({ reason: z.enum(["gap", "unknown", "conflict"]) });
const result = z.strictObject({
  serviceId: id,
  decision: z.enum(["stable", "too_short", "impacted", "inconclusive"]),
  observedOperationalSince: time.nullable(),
  continuousSeconds: z.number().int().min(0).max(253402300799).nullable(),
  currentImpact: z.strictObject({
    observedAt: time, status: impactStatus.or(z.literal("unobserved")),
    diverges: z.boolean().nullable(), relapseAt: z.null(),
  }).optional(),
  impactIntervals: z.array(range).max(32),
  relapseTimes: z.array(time).max(32),
  uncertainIntervals: z.array(uncertainty).max(65),
});
export const answer = z.strictObject({
  coverage: z.enum(["scope_mismatch", "partial", "complete"]),
  cutoff: time.optional(),
  jointRecovery: z.strictObject({
    atCutoff: z.enum(["sustained", "waiting", "impacted", "unknown"]),
    requiredSeconds: z.int().min(60).max(2592000),
    sharedOperationalSeconds: time.nullable(),
    remainingIfUninterrupted: z.int().min(0).max(2592000).nullable(),
    limitingServices: z.array(id).max(8),
    impactedAtObservation: z.array(id).max(8),
  }).optional(),
  services: z.array(result).max(8),
  currentImpacts: z.strictObject({
    observedAt: time, openedAt: time, serviceIds: z.array(id).max(8), count: z.int().min(0).max(8),
    recovery: z.literal("unknown"),
  }).optional(),
});

type Data = z.infer<typeof history>;
type Result = z.infer<typeof result>;

function reconstruct(serviceId: string, data: Data, required: number): Result {
  const rows = data.intervals.filter(r => r.serviceId === serviceId && r.start < data.cutoff && r.end > data.openedAt);
  const bounds = new Set([data.openedAt, data.cutoff]);
  for (const r of rows) {
    bounds.add(Math.max(data.openedAt, r.start));
    bounds.add(Math.min(data.cutoff, r.end));
  }
  const points = [...bounds].sort((a, b) => a - b);
  const uncertainIntervals: Result["uncertainIntervals"] = [];
  const impactIntervals: Result["impactIntervals"] = [];
  const relapseTimes: number[] = [];
  let previous: z.infer<typeof state> = "unknown";
  let since: number | null = null;
  let impactSeen = false;
  let recoveryStartKnown = false;

  // Partition at every boundary so duplicates never add duration and a
  // conflicting overlap breaks continuity only where the statuses disagree.
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1]!, end = points[i]!;
    const states = new Set(rows.filter(r => r.start <= start && end <= r.end).map(r => r.state));
    const reason = !states.size ? "gap"
      : states.has("impacted") && states.has("operational") ? "conflict"
      : states.has("unknown") ? "unknown" : null;
    if (reason) {
      const last = uncertainIntervals.at(-1);
      if (last?.reason === reason && last.end === start) last.end = end;
      else uncertainIntervals.push({ start, end, reason });
      previous = "unknown";
      since = null;
    } else if (states.has("impacted")) {
      const last = impactIntervals.at(-1);
      if (last?.end === start) last.end = end;
      else impactIntervals.push({ start, end });
      if (impactSeen && previous === "operational") relapseTimes.push(start);
      impactSeen = true;
      previous = "impacted";
      since = null;
    } else {
      if (since === null) {
        since = start;
        recoveryStartKnown = previous === "impacted";
      }
      previous = "operational";
    }
  }

  const seconds = since === null ? null : data.cutoff - since;
  let decision: Result["decision"] = "inconclusive";
  if (data.historyComplete) {
    if (previous === "impacted") decision = "impacted";
    else if (seconds !== null && impactSeen) {
      if (seconds >= required) decision = "stable";
      else if (recoveryStartKnown) decision = "too_short";
    }
  }
  const result: Result = { serviceId, decision, observedOperationalSince: since, continuousSeconds: seconds, impactIntervals, relapseTimes, uncertainIntervals };
  if (data.current) {
    const status = data.current.rows.find(r => r.serviceId === serviceId)?.status ?? "unobserved";
    const diverges = status === "unobserved" || decision === "inconclusive" ? null
      : (status === "impacted") !== (decision === "impacted");
    result.currentImpact = { observedAt: data.current.observedAt, status, diverges, relapseAt: null };
  }
  return result;
}

function jointRecovery(services: Result[], data: Data, requiredSeconds: number): z.infer<typeof answer>["jointRecovery"] {
  const impacted = services.filter(r => r.decision === "impacted");
  const measurable = data.servicesComplete && services.every(r => r.decision === "stable" || r.decision === "too_short");
  const sharedOperationalSeconds = measurable ? Math.min(...services.map(r => r.continuousSeconds!)) : null;
  const remainingIfUninterrupted = sharedOperationalSeconds === null ? null : Math.max(0, requiredSeconds - sharedOperationalSeconds);
  const limiting = sharedOperationalSeconds === null ? impacted : services.filter(r => r.continuousSeconds === sharedOperationalSeconds);
  return {
    atCutoff: impacted.length ? "impacted" : !measurable ? "unknown" : remainingIfUninterrupted ? "waiting" : "sustained",
    requiredSeconds, sharedOperationalSeconds, remainingIfUninterrupted,
    limitingServices: limiting.map(r => r.serviceId),
    impactedAtObservation: services.filter(r => r.currentImpact?.status === "impacted").map(r => r.serviceId),
  };
}

const snapshotInput = input.omit({ minimumStableMinutes: true });
export function snapshotFor(data: z.infer<typeof source>) {
  return "mode" in data ? {
    input: snapshotInput,
    description: "List currently impacted business services. A point observation cannot establish sustained recovery.",
  } : undefined;
}

export function analyze(query: z.infer<typeof input> | z.infer<typeof snapshotInput>, data: z.infer<typeof source>): z.infer<typeof answer> {
  if (query.incidentId !== data.incidentId) return { coverage: "scope_mismatch", services: [] };
  if ("mode" in data) {
    const { observedAt, openedAt, impacted } = data;
    return { coverage: "partial", services: [], currentImpacts: {
      observedAt, openedAt, serviceIds: [...impacted].sort(), count: impacted.length, recovery: "unknown",
    } };
  }
  const { minimumStableMinutes } = input.parse(query);
  const services = data.services.map(r => r.serviceId).sort()
    .map(id => reconstruct(id, data, minimumStableMinutes * 60));
  const complete = data.servicesComplete && data.historyComplete && services.length > 0
    && services.every(r => !r.uncertainIntervals.length && r.decision !== "inconclusive");
  return { coverage: complete ? "complete" : "partial", services,
    ...(services.length > 0 && { jointRecovery: jointRecovery(services, data, minimumStableMinutes * 60) }),
    ...(data.current && { cutoff: data.cutoff }) };
}
