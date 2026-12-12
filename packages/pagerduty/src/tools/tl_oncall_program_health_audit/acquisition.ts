// A scoped reader observes one incident page at the host's cutoff (until).
// Assignment lists describe current records. They cannot reconstruct unique
// assigned minutes, so they do not feed the offline burden comparison.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { policy, request } from "../tl_incident_health_snapshot/health.js";

export { policy, request };

function scope(host: unknown, args: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args);
  return p.success && q.success && p.data.serviceId === q.data.serviceId ? p.data : null;
}

const limit = 5;
const assignmentLimit = 20;
const { serviceId: key, since: utc } = policy.shape;
const assignment = z.object({ at: utc, assignee: z.object({ id: key, type: z.literal("user_reference") }) });
const fields = { id: key, status: z.enum(["triggered", "acknowledged", "resolved"]), created_at: utc };
const paging = { limit: z.literal(limit), offset: z.literal(0), more: z.boolean() };
const total = z.int().nonnegative().nullable();
const upstream = z.object({
  ...paging, total: total.optional(),
  incidents: z.array(z.object({
    ...fields, type: z.literal("incident"),
    service: z.object({ id: key, type: z.literal("service_reference") }),
    assignments: z.array(assignment).max(assignmentLimit)
      .refine(rows => new Set(rows.map(r => r.assignee.id)).size === rows.length).optional(),
  })).max(limit),
});
const page = z.strictObject({
  ...paging, total,
  incidents: z.array(z.strictObject({
    ...fields, serviceId: key, assignedAt: z.array(utc).max(assignmentLimit).nullable(),
  })).max(limit),
});
const evidence = z.union([
  z.strictObject({ scope: policy, page }),
  z.strictObject({ scope: policy, reason: z.enum([
    "timeout", "not_found", "unavailable", "rate_limited", "access_denied", "malformed",
    "pagination_mismatch", "duplicate", "service_mismatch", "outside_window",
    "invalid_assignment_time", "resolved_with_assignments",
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
    if (row.status === "resolved" && row.assignedAt?.length) return "resolved_with_assignments";
    if (row.assignedAt?.some(at => at < row.created_at || at > selected.until)) return "invalid_assignment_time";
  }
  return null;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
Promise<z.infer<typeof evidence>> {
  const selected = scope(host, args);
  if (!selected) throw Error("Invalid service or observation window");
  const result = await observe(reader, signal, upstream, "/incidents", {
    "service_ids[]": selected.serviceId, since: selected.since, until: selected.until,
    time_zone: "UTC", limit: String(limit), offset: "0",
  });
  if (result.state !== "observed") return { scope: selected, reason: result.state };
  const { incidents, ...meta } = result.value;
  const data = {
    ...meta, total: meta.total ?? null,
    incidents: incidents.map(({ id, status, created_at, service, assignments }) => ({
      id, status, created_at, serviceId: service.id, assignedAt: assignments?.map(a => a.at) ?? null,
    })),
  };
  const reason = issue(selected, data);
  return reason ? { scope: selected, reason } : { scope: selected, page: data };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const selected = scope(host, args), parsed = evidence.safeParse(raw);
  if (!selected || !parsed.success) return null;
  const data = parsed.data;
  if (data.scope.serviceId !== selected.serviceId || data.scope.since !== selected.since ||
      data.scope.until !== selected.until) return null;
  if ("reason" in data) return { ...data, answer: `assignments unavailable (${data.reason}), workload unknown` };
  if (issue(selected, data.page)) return null;

  const { incidents, more } = data.page;
  const open = incidents.filter(i => i.status !== "resolved");
  const resolved = incidents.length - open.length;
  const counts = open.flatMap(i => i.assignedAt === null ? [] : [i.assignedAt.length]);
  const known = counts.length;
  const assigned = counts.filter(n => n > 0).length;
  const empty = known - assigned;
  const rows = counts.reduce((sum, n) => sum + n, 0);
  const detail = !incidents.length ? "no incidents returned" : !open.length ? "no open incidents" :
    !known ? `0/${open.length} open lists known, assignment count unknown` :
    `${known}/${open.length} open lists known, ${assigned} assigned, ${empty} empty, ${rows} assignment rows`;
  const answer = `${more ? "first page only" : "window"}: ${detail}, ${resolved} resolved excluded, workload unknown`;
  return { ...data, answer, open: open.length, resolved, known, unknown: open.length - known,
    assigned: known ? assigned : null, empty: known ? empty : null, assignmentRows: known ? rows : null };
}
