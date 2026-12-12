// The host binds its scoped reader and supplies the observation cutoff.
// Ages describe the returned open incidents, never service availability.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { id } from "../tl_alert_grouping_diagnosis/rest.js";

const limit = 10;
const utc = z.iso.datetime({ precision: 0 });
const serviceId = id.regex(/^[A-Za-z]/);
export const request = z.strictObject({ serviceId });
const binding = { serviceId, since: utc, until: utc };
export const policy = z.strictObject(binding).refine(({ since, until }) =>
  since < until && Date.parse(until) - Date.parse(since) <= 86_400_000);

function scope(host: unknown, args: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args);
  return p.success && q.success && p.data.serviceId === q.data.serviceId ? p.data : null;
}

const status = z.enum(["triggered", "acknowledged", "resolved"]);
const incidentId = id.regex(/^[A-Za-z]/);
const fields = { id: incidentId, status, created_at: utc };
const paging = { limit: z.literal(limit), offset: z.literal(0), more: z.boolean() };
const total = z.int().nonnegative().nullable();
const upstream = z.object({
  ...paging, total: total.optional(),
  incidents: z.array(z.object({
    ...fields, type: z.literal("incident"), resolved_at: utc.nullish(),
    service: z.object({ id: serviceId, type: z.literal("service_reference") }),
  })).max(limit),
});

const page = z.strictObject({
  ...paging, total,
  incidents: z.array(z.strictObject({ ...fields, serviceId, resolved_at: utc.nullable() })).max(limit),
});
const evidence = z.union([
  z.strictObject({ ...binding, page }),
  z.strictObject({ ...binding, reason: z.enum([
    "timeout", "not_found", "unavailable", "rate_limited", "access_denied", "malformed",
    "pagination_mismatch", "duplicate", "service_mismatch", "outside_window", "invalid_resolution",
  ]) }),
]);

function issue(selected: z.infer<typeof policy>, data: z.infer<typeof page>) {
  const { incidents, more, total } = data;
  const n = incidents.length;
  if ((more && n !== limit) || (total !== null && (more ? total <= n : total !== n))) return "pagination_mismatch";
  if (new Set(incidents.map(i => i.id)).size !== n) return "duplicate";
  for (const row of incidents) {
    if (row.serviceId !== selected.serviceId) return "service_mismatch";
    if (row.created_at < selected.since || row.created_at >= selected.until) return "outside_window";
    if (row.resolved_at && (row.status !== "resolved" || row.resolved_at < row.created_at ||
        row.resolved_at > selected.until)) return "invalid_resolution";
  }
  return null;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
Promise<z.infer<typeof evidence>> {
  const selected = scope(host, args);
  if (!selected) throw Error("Invalid service or window");
  const result = await observe(reader, signal, upstream, "/incidents", {
    "service_ids[]": selected.serviceId, since: selected.since, until: selected.until,
    time_zone: "UTC", limit: String(limit), offset: "0",
  });
  if (result.state !== "observed") return { ...selected, reason: result.state };
  const data = { ...result.value, total: result.value.total ?? null,
    incidents: result.value.incidents.map(({ id, status, service, created_at, resolved_at }) =>
      ({ id, status, serviceId: service.id, created_at, resolved_at: resolved_at ?? null })),
  };
  const reason = issue(selected, data);
  return reason ? { ...selected, reason } : { ...selected, page: data };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const selected = scope(host, args), parsed = evidence.safeParse(raw);
  if (!selected || !parsed.success) return null;
  const data = parsed.data;
  if (data.serviceId !== selected.serviceId || data.since !== selected.since || data.until !== selected.until) return null;
  if ("reason" in data) return { ...data, answer: `incidents unavailable (${data.reason})` };
  if (issue(selected, data.page)) return null;
  const { incidents, more } = data.page;
  if (!incidents.length) return { ...data, answer: "no incidents returned for window" };

  const counts = { triggered: 0, acknowledged: 0, resolved: 0 };
  const ages: number[] = [], durations: number[] = [];
  for (const row of incidents) {
    counts[row.status]++;
    const start = Date.parse(row.created_at);
    if (row.status !== "resolved") ages.push((Date.parse(selected.until) - start) / 1000);
    else if (row.resolved_at) durations.push((Date.parse(row.resolved_at) - start) / 1000);
  }
  const oldestOpenSeconds = ages.length ? Math.max(...ages) : null;
  const longestResolutionSeconds = durations.length ? Math.max(...durations) : null;
  const oldest = oldestOpenSeconds === null ? "none" : oldestOpenSeconds + "s";
  const longest = longestResolutionSeconds === null ? (counts.resolved ? "unknown" : "none") : longestResolutionSeconds + "s";
  const answer = `${more ? "first page only" : "window"}: ${counts.triggered} triggered, ` +
    `${counts.acknowledged} acknowledged, ${counts.resolved} resolved, oldest open ${oldest}, ` +
    `longest resolution ${longest} (${durations.length}/${counts.resolved} timed)`;
  return { ...data, counts, oldestOpenSeconds, longestResolutionSeconds, timed: durations.length, answer };
}
