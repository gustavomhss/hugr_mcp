import { z } from "zod";

export const description = "Compare incident and service policy and teams. Current context compares two point reads only. With opening records and version intervals, check opening alignment and the longest continuous mismatch in either field. No ownership inference.";
const id = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4102444799).describe("Unix seconds");
const context = {
  policy: id.nullable().describe("Null for unknown policy"),
  teams: z.array(id).max(8).nullable().describe("Complete team set, or null if incomplete"),
};
export const input = z.strictObject({ incidentId: id.describe("Incident alias within the host account") });
const history = z.strictObject({
  account: id, capturedAt: time,
  incident: z.strictObject({ incidentId: id, serviceId: id, openedAt: time, ...context }).describe("Recorded opening context"),
  historyComplete: z.boolean(),
  versions: z.array(z.strictObject({
    versionId: id, serviceId: id, start: time, end: time.nullable(), ...context,
  })).max(32).describe("Effective service versions with exclusive end, null while current"),
}).refine(d => d.incident.openedAt <= d.capturedAt && d.versions.every(v => v.end === null || v.end > v.start),
  "Invalid opening or version interval");

const current = z.strictObject({
  mode: z.literal("current_context"), incidentId: id, openedAt: time, capturedAt: time,
  incident: z.strictObject(context), service: z.strictObject(context),
}).refine(d => d.openedAt <= d.capturedAt);
export const source = z.union([history, current]);
const comparison = z.enum(["match", "different", "unknown"]);
const point = z.strictObject({
  at: time, state: z.enum(["unique", "gap", "ambiguous", "conflict"]),
  version: id.nullable(), policy: id.nullable(), teams: z.array(id).max(8).nullable(),
  policyVsIncident: comparison, teamsVsIncident: comparison,
  policyVsPrevious: comparison, teamsVsPrevious: comparison,
});
const duration = z.strictObject({
  differentSeconds: time, unknownSeconds: time, atCapture: comparison,
});
const span = z.strictObject({ start: time, end: time }).nullable();
const drift = z.strictObject({ seconds: time, longest: span });
export const answer = z.strictObject({
  coverage: z.enum(["scope_mismatch", "partial", "complete"]),
  summary: z.strictObject({ policy: duration, teams: duration }).optional(),
  jointDrift: z.strictObject({
    confirmed: drift, includingUnknown: drift, atCapture: comparison,
  }).optional().describe("History only. Either field differs from opening. Each scenario merges adjacent spans and counts overlaps once."),
  opening: point.nullable(), subsequent: z.array(point).max(64),
  current: z.strictObject({
    capturedAt: time, openedAt: time, incident: z.strictObject(context), service: z.strictObject(context),
    policyVsIncident: comparison, teamsVsIncident: comparison,
  }).optional(),
});
type Point = z.infer<typeof point>;
const sorted = (teams: string[] | null) => teams && [...new Set(teams)].sort();
function compare(a: string | null, b: string | null): z.infer<typeof comparison> {
  return a === null || b === null ? "unknown" : a === b ? "match" : "different";
}
const key = (teams: string[] | null) => sorted(teams)?.join("/") ?? null;

function jointState(row: Point): z.infer<typeof comparison> {
  const fields = [row.policyVsIncident, row.teamsVsIncident];
  return fields.includes("different") ? "different" : fields.includes("unknown") ? "unknown" : "match";
}

// Keep an episode open when the reason changes from policy to teams.
// The observation at capture never contributes duration by itself.
function driftTime(timeline: Point[], capturedAt: number, includeUnknown: boolean): z.infer<typeof drift> {
  let start: number | null = null, longest: z.infer<typeof span> = null, seconds = 0;
  for (const [index, row] of timeline.entries()) {
    const state = jointState(row);
    if (state === "match" || (state === "unknown" && !includeUnknown)) {
      start = null;
      continue;
    }
    start ??= row.at;
    const end = timeline[index + 1]?.at ?? capturedAt;
    seconds += end - row.at;
    if (end - start > (longest ? longest.end - longest.start : 0)) longest = { start, end };
  }
  return { seconds, longest };
}

export function analyze(q: z.infer<typeof input>, d: z.infer<typeof source>): z.infer<typeof answer> {
  if ("mode" in d) {
    if (d.incidentId !== q.incidentId) return { coverage: "scope_mismatch", opening: null, subsequent: [] };
    const { capturedAt, openedAt, incident, service } = d;
    const policyVsIncident = compare(service.policy, incident.policy);
    const teamsVsIncident = compare(key(service.teams), key(incident.teams));
    const unknownSeconds = capturedAt - openedAt;
    return { coverage: "partial", opening: null, subsequent: [],
      current: { capturedAt, openedAt, incident, service, policyVsIncident, teamsVsIncident },
      summary: {
        policy: { differentSeconds: 0, unknownSeconds, atCapture: policyVsIncident },
        teams: { differentSeconds: 0, unknownSeconds, atCapture: teamsVsIncident },
      },
    };
  }
  const incident = d.incident;
  if (incident.incidentId !== q.incidentId) return { coverage: "scope_mismatch", opening: null, subsequent: [] };
  const versions = d.versions.filter(v => v.serviceId === incident.serviceId && v.start <= d.capturedAt);
  const conflicts = new Set(versions.filter(v => versions.some(other => other.versionId === v.versionId &&
    (other.start !== v.start || other.end !== v.end || other.policy !== v.policy || key(other.teams) !== key(v.teams))))
    .map(v => v.versionId));
  const bounds = new Set([incident.openedAt]);
  for (const v of versions) {
    if (v.start > incident.openedAt) bounds.add(v.start);
    if (v.end !== null && v.end > incident.openedAt && v.end <= d.capturedAt) bounds.add(v.end);
  }
  const timeline: Point[] = [];
  for (const at of [...bounds].sort((a, b) => a - b)) {
    const active = versions.filter(v => v.start <= at && (v.end === null || at < v.end));
    const state = !active.length ? "gap" : active.some(v => conflicts.has(v.versionId)) ? "conflict"
      : new Set(active.map(v => v.versionId)).size > 1 ? "ambiguous" : "unique";
    const current = state === "unique" ? active[0] : undefined;
    const previous = timeline.at(-1);
    const policy = current?.policy ?? null, teams = sorted(current?.teams ?? null);
    timeline.push({
      at, state, version: current?.versionId ?? null, policy, teams,
      policyVsIncident: compare(policy, incident.policy), teamsVsIncident: compare(key(teams), key(incident.teams)),
      policyVsPrevious: compare(policy, previous?.policy ?? null), teamsVsPrevious: compare(key(teams), key(previous?.teams ?? null)),
    });
  }
  const complete = d.historyComplete && timeline.every(p => p.policyVsIncident !== "unknown" && p.teamsVsIncident !== "unknown");
  function summarize(field: "policyVsIncident" | "teamsVsIncident") {
    let differentSeconds = 0, unknownSeconds = 0;
    for (const [index, point] of timeline.entries()) {
      const seconds = (timeline[index + 1]?.at ?? d.capturedAt) - point.at;
      if (point[field] === "different") differentSeconds += seconds;
      if (point[field] === "unknown") unknownSeconds += seconds;
    }
    return { differentSeconds, unknownSeconds, atCapture: timeline.at(-1)![field] };
  }
  const report: z.infer<typeof answer> = {
    coverage: complete ? "complete" : "partial", opening: timeline[0]!, subsequent: timeline.slice(1),
    summary: { policy: summarize("policyVsIncident"), teams: summarize("teamsVsIncident") },
  };
  const enriched = {
    ...report,
    jointDrift: {
      confirmed: driftTime(timeline, d.capturedAt, false),
      includingUnknown: driftTime(timeline, d.capturedAt, true),
      atCapture: jointState(timeline.at(-1)!),
    },
  };
  // Preserve the full timeline and reserve space for the query and envelope.
  return Buffer.byteLength(JSON.stringify(enriched)) <= 19700 ? enriched : report;
}
