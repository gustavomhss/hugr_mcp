// Offline incident review only. A host associates ONE service with ONE
// monitored project/environment. The operator supplies only the incident ID.
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { incidentTimelineSchema, readIncidentTimeline } from "@hugr/pagerduty/incident-timeline-pilot";
import { sessionTimelineSchema, readSessionTimeline } from "@hugr/sentry/session-timeline-pilot";
import { pilot } from "./delivery.js";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const request = z.strictObject({ incidentId: id });
const policy = z.strictObject({
  serviceId: id,
  sessions: sessionTimelineSchema.shape.scope.refine(w => [w.start, w.end].every(t => /:00:00(?:\.000)?Z$/.test(t))),
  threshold: z.number().positive().max(1), clockSkewSeconds: z.number().int().min(0).max(3600),
});
const report = z.strictObject({ policy, incident: incidentTimelineSchema, sessions: sessionTimelineSchema });
const hour = 3600;

export function reviewTimeline(host: unknown, input: unknown, raw: unknown) {
  const p = policy.safeParse(host), args = request.safeParse(input), parsed = report.safeParse(raw);
  if (!p.success || !args.success || !parsed.success) return null;
  const { incident, sessions } = parsed.data;
  if (!isDeepStrictEqual(p.data, parsed.data.policy) || p.data.serviceId !== incident.serviceId ||
      incident.incidentId !== args.data.incidentId || !isDeepStrictEqual(p.data.sessions, sessions.scope)) return null;
  const { threshold, clockSkewSeconds: skew } = p.data;
  const start = Date.parse(sessions.scope.start) / 1000, end = Date.parse(sessions.scope.end) / 1000;
  const { changes, incidentAt } = incident;
  if ((incidentAt !== null && (incidentAt < start || incidentAt >= end)) ||
      changes.some(c => c.at < start || c.at >= end) ||
      new Set(changes.map(c => c.id)).size !== changes.length) return null;
  const stages = { pagerduty: "reason" in incident ? incident.reason : incident.state, sentry: sessions.reason ?? sessions.state };
  const context = { stages, incidentAt, changeCount: changes.length };
  if (incident.state !== "observed" || incidentAt === null) return { ...context, answer: "incident_incomplete" };
  if (sessions.state !== "observed") return { ...context, answer: "sessions_incomplete" };
  const { hours } = sessions;
  if (hours.length !== (end - start) / hour ||
      hours.some((h, i) => h.at !== start + i * hour || h.sessions === 0 || h.crashRate === null)) return null;

  // An hour is an interval, never an exact failure timestamp. Never choose
  // a nearest change as the cause or use incident creation as failure onset.
  const first = hours.find(h => h.crashRate !== null && h.crashRate >= threshold);
  const signal = { ...context, firstQualifyingHour: first ?? null };
  if (changes.length > 1) return { ...signal, answer: "multiple_changes" };
  const change = changes[0];
  if (!change) return { ...signal, answer: "no_change_in_window" };
  const timing = { ...signal, change, incidentMinusChangeSeconds: incidentAt - change.at };
  if (!first) return { ...timing, answer: "no_threshold_crossing" };
  const answer = first.at + hour <= change.at - skew ? "elevated_hour_before_change"
    : first.at > change.at + skew ? "elevated_hour_after_change" : "timing_overlaps";
  return { ...timing, answer };
}

export function timelinePilot(pd: Parameters<typeof readIncidentTimeline>[0],
  sentry: Parameters<typeof readSessionTimeline>[0], rawPolicy: unknown, mode: "composite" | "batch") {
  const scope = policy.parse(rawPolicy);
  const composite = mode === "composite";
  return pilot(composite ? "compare_incident_timeline" : "read_incident_timeline",
    "Review a mapped service's changes and hourly session crash rates. Temporal ordering only.",
    request, async (args, signal) => {
      const { serviceId, sessions: { start, end } } = scope;
      const [incident, sessions] = await Promise.all([
        readIncidentTimeline(pd, { serviceId, ...args, start, end }, signal),
        readSessionTimeline(sentry, scope.sessions, signal),
      ]);
      const evidence = { policy: scope, incident, sessions };
      return { answer: composite ? reviewTimeline(scope, args, evidence)?.answer ?? null : null, evidence };
    });
}
