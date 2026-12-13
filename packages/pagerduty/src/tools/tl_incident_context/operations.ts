// Two sequential REST v2 point observations. Service status is PagerDuty context,
// not a simultaneous measurement of the application's availability.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { id } from "../tl_alert_grouping_diagnosis/rest.js";

// Numeric incident numbers resolve through the same endpoint but are not IDs.
const incidentId = id.regex(/^[A-Za-z]/);
export const request = z.strictObject({ incidentId });
export const policy = z.strictObject({
  serviceId: id,
  incidentIds: z.array(incidentId).min(1).max(100).refine(ids => new Set(ids).size === ids.length),
});

const status = z.enum(["triggered", "acknowledged", "resolved"]);
const urgency = z.enum(["high", "low"]);
const serviceStatus = z.enum(["active", "warning", "critical", "maintenance", "disabled"]);
const incidentDetail = z.object({ incident: z.object({
  id: incidentId, type: z.literal("incident"), status, urgency: urgency.nullish(),
  service: z.object({ id, type: z.literal("service_reference") }),
}) });
const serviceDetail = z.object({ service: z.object({
  id, type: z.literal("service"), status: serviceStatus,
}) });

const binding = { incidentId, serviceId: id };
const failure = z.enum(["not_found", "timeout", "unavailable", "rate_limited", "access_denied", "malformed"]);
const evidence = z.union([
  z.strictObject({ ...binding, incident: z.null(), service: z.null(),
    reason: z.union([failure, z.enum(["incident_mismatch", "reference_mismatch"])]) }),
  z.strictObject({ ...binding,
    incident: z.strictObject({ id: incidentId, serviceId: id, status, urgency: urgency.nullable() }),
    service: z.union([
      z.strictObject({ id, status: serviceStatus }),
      z.strictObject({ reason: z.union([failure, z.literal("service_mismatch")]) }),
    ]),
  }),
]);

function scope(host: unknown, args: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args);
  if (!p.success || !q.success || !p.data.incidentIds.includes(q.data.incidentId)) return null;
  return { serviceId: p.data.serviceId, incidentId: q.data.incidentId };
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
Promise<z.infer<typeof evidence>> {
  const selected = scope(host, args);
  if (!selected) throw Error("Invalid or unauthorized incident");
  const missing = { ...selected, incident: null, service: null };
  const first = await observe(reader, signal, incidentDetail, "/incidents/" + selected.incidentId);
  if (first.state !== "observed") return { ...missing, reason: first.state };
  const row = first.value.incident;
  if (row.id !== selected.incidentId) return { ...missing, reason: "incident_mismatch" };
  if (row.service.id !== selected.serviceId) return { ...missing, reason: "reference_mismatch" };

  const incident = { id: row.id, serviceId: row.service.id, status: row.status, urgency: row.urgency ?? null };
  const second = await observe(reader, signal, serviceDetail, "/services/" + selected.serviceId);
  if (second.state !== "observed") return { ...selected, incident, service: { reason: second.state } };
  const service = second.value.service;
  if (service.id !== selected.serviceId) return { ...selected, incident, service: { reason: "service_mismatch" } };
  return { ...selected, incident, service: { id: service.id, status: service.status } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const selected = scope(host, args), parsed = evidence.safeParse(raw);
  if (!selected || !parsed.success) return null;
  const data = parsed.data;
  if (data.incidentId !== selected.incidentId || data.serviceId !== selected.serviceId) return null;
  if (!data.incident) return { ...data, answer: "incident unavailable (" + data.reason + ")" };
  const { incident, service } = data;
  if (incident.id !== selected.incidentId || incident.serviceId !== selected.serviceId ||
      ("id" in service && service.id !== selected.serviceId)) return null;
  const context = "id" in service ? service.status : "unavailable (" + service.reason + ")";
  return { ...data, answer: `incident ${incident.status}, urgency ${incident.urgency ?? "unknown"}, service ${context}` };
}
