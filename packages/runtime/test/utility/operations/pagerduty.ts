// Synthetic PagerDuty v2 point reads (incidents.read and services.read).
// At most two calls per allowed incident. These labels cannot establish uptime.
// https://docs.pagerduty.com/developer/api/reference/rest/incidents/get-incident
// https://docs.pagerduty.com/developer/api/reference/rest/services/get-service
import { type Read, ReadFailure } from "../replay.js";

export const host = { serviceId: "PSRV001", incidentIds: ["PINC001", "PINC002", "PINC003"] };
const reference = { id: "PSRV001", type: "service_reference", summary: "private-fixture" };
const incident = { id: "PINC001", type: "incident", service: reference,
  status: "acknowledged", urgency: "high", title: "private-fixture" };
const detail = { path: "/incidents/PINC001", result: { incident } };
const service = { id: "PSRV001", type: "service", status: "critical", name: "private-fixture" };
const lookup = { path: "/services/PSRV001", result: { service } };

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "acknowledged-critical", args: { incidentId: "PINC001" }, reads: [detail, lookup],
    expected: "incident acknowledged, urgency high, service critical" },
  { name: "resolved-maintenance", args: { incidentId: "PINC002" }, reads: [
    { path: "/incidents/PINC002", result: { incident: { ...incident, id: "PINC002", status: "resolved", urgency: "low" } } },
    { ...lookup, result: { service: { ...service, status: "maintenance" } } },
  ], expected: "incident resolved, urgency low, service maintenance" },
  { name: "missing-urgency", args: { incidentId: "PINC003" }, reads: [
    { path: "/incidents/PINC003", result: { incident: { id: "PINC003", type: "incident", service: reference, status: "triggered" } } },
    lookup,
  ], expected: "incident triggered, urgency unknown, service critical" },
  { name: "wrong-reference", args: { incidentId: "PINC001" }, reads: [
    { ...detail, result: { incident: { ...incident, service: { ...reference, id: "PSRV002" } } } },
  ], expected: "incident unavailable (reference_mismatch)" },
  { name: "service-timeout", args: { incidentId: "PINC001" }, reads: [
    detail, { ...lookup, result: new ReadFailure("timeout") },
  ], expected: "incident acknowledged, urgency high, service unavailable (timeout)" },
  { name: "incident-not-found", args: { incidentId: "PINC002" }, reads: [
    { path: "/incidents/PINC002", result: new ReadFailure("not_found") },
  ], expected: "incident unavailable (not_found)" },
];
