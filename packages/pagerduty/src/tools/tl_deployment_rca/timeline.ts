// Isolated PagerDuty REST v2 pilot. The host binds a scoped reader.
// Incident creation and change timestamps describe chronology only.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { id } from "../tl_alert_grouping_diagnosis/rest.js";

const limit = 25;
const maxPages = 4;
const scope = { serviceId: id, incidentId: id };
const utc = z.iso.datetime().regex(/:\d\d:\d\d(?:\.000)?Z$/).transform(v => v.replace(".000Z", "Z"));
const request = z.strictObject({ ...scope, start: utc, end: utc }).refine(s => s.start < s.end);
const timestamp = z.iso.datetime({ offset: true }).max(40)
  .transform(v => Math.floor(Date.parse(v) / 1000)).pipe(z.int());
const reference = z.object({ id });
const detail = z.object({ incident: z.object({ id, created_at: timestamp, service: reference }) });
const page = z.object({
  change_events: z.array(z.object({
    id, timestamp, services: z.array(reference).min(1).max(1000), type: z.literal("change_event").optional(),
  })).max(limit),
  more: z.boolean(),
  offset: z.int().nonnegative().nullish(),
  limit: z.int().positive().max(limit).nullish(),
  total: z.int().nonnegative().nullish(),
});

const failure = z.enum(["access_denied", "not_found", "unavailable", "rate_limited", "timeout", "malformed"]);
const change = z.strictObject({ id, at: z.int() });
type Change = z.infer<typeof change>;
const compare = (a: Change, b: Change) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const changesSchema = z.array(change).max(limit * maxPages).refine(rows =>
  new Set(rows.map(r => r.id)).size === rows.length && rows.every((r, i) => !i || compare(rows[i - 1]!, r) < 0));
const verified = { ...scope, incidentAt: z.int(), changes: changesSchema };
const gap = z.union([failure, z.enum(["service_mismatch", "pagination_mismatch", "duplicate", "page_limit"])]);
export const incidentTimelineSchema = z.discriminatedUnion("state", [
  z.strictObject({ ...verified, state: z.literal("observed") }),
  z.strictObject({ ...verified, state: z.literal("partial"), reason: gap }),
  z.strictObject({
    ...scope, state: z.literal("unavailable"), incidentAt: z.null(), changes: z.array(change).max(0),
    reason: z.union([failure, z.enum(["incident_mismatch", "service_mismatch", "outside_window"])]),
  }),
]);

export async function readIncidentTimeline(
  reader: ObservationReader, input: z.input<typeof request>, signal: AbortSignal,
): Promise<z.infer<typeof incidentTimelineSchema>> {
  const { serviceId, incidentId, start, end } = request.parse(input);
  const unavailable = { serviceId, incidentId, state: "unavailable", incidentAt: null, changes: [] as Change[] } as const;
  const result = await observe(reader, signal, detail, "/incidents/" + incidentId);
  if (result.state !== "observed") return { ...unavailable, reason: result.state };
  const incident = result.value.incident;
  if (incident.id !== incidentId) return { ...unavailable, reason: "incident_mismatch" };
  if (incident.service.id !== serviceId) return { ...unavailable, reason: "service_mismatch" };
  const inWindow = (at: number) => at >= Date.parse(start) / 1000 && at < Date.parse(end) / 1000;
  if (!inWindow(incident.created_at)) return { ...unavailable, reason: "outside_window" };

  const base = { serviceId, incidentId, incidentAt: incident.created_at };
  const changes: Change[] = [];
  const partial = (reason: z.infer<typeof gap>) =>
    ({ ...base, state: "partial", reason, changes: changes.sort(compare) } as const);
  const seen = new Set<string>();
  let total: number | undefined;
  for (let n = 0; n < maxPages; n++) {
    // Offset tracks all raw rows, including a possible inclusive upper boundary.
    const offset = seen.size;
    const response = await observe(reader, signal, page, "/services/" + serviceId + "/change_events", {
      since: start, until: end, limit: String(limit), offset: String(offset),
    });
    if (response.state !== "observed") return partial(response.state);
    const p = response.value;
    const count = p.change_events.length;
    // PagerDuty's single-page example has null limit and offset.
    if ((p.offset ?? 0) !== offset || count > (p.limit ?? limit) || (!count && (p.more || n > 0)) ||
        (total !== undefined && p.total != null && p.total !== total)) return partial("pagination_mismatch");
    total ??= p.total ?? undefined;
    for (const row of p.change_events) {
      if (!row.services.some(s => s.id === serviceId)) return partial("service_mismatch");
      if (seen.has(row.id)) return partial("duplicate");
      seen.add(row.id);
      if (inWindow(row.timestamp)) changes.push({ id: row.id, at: row.timestamp });
    }
    if (total !== undefined && (p.more ? seen.size >= total : seen.size !== total)) return partial("pagination_mismatch");
    if (!p.more) return { ...base, state: "observed", changes: changes.sort(compare) };
  }
  return partial("page_limit");
}
