// A single host-selected trigger. Compare service references only. Never
// inspect conditions, follow returned links or infer that a workflow ran.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { id } from "../tl_alert_grouping_diagnosis/rest.js";

const key = id.regex(/^[A-Za-z]/);
const triggerId = z.uuid();
const distinct = (values: string[]) => new Set(values).size === values.length;
const targets = z.array(key).min(1).max(8).refine(distinct);
export const request = z.strictObject({ workflowId: key });
export const policy = z.strictObject({ workflowId: key, triggerId, serviceIds: targets });

function scope(host: unknown, args: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args);
  return p.success && q.success && p.data.workflowId === q.data.workflowId ? p.data : null;
}

const kind = z.enum(["manual", "conditional", "incident_type"]);
const upstream = z.object({
  trigger: z.object({
    id: triggerId, type: z.literal("workflow_trigger"), trigger_type: kind,
    // The schema describes a reference. The REST example embeds a workflow.
    workflow: z.object({ id: key, type: z.enum(["workflow_reference", "incident_workflow"]) }),
    workflow_id: key.optional(),
    is_subscribed_to_all_services: z.boolean(),
    services: z.array(z.object({ id: key, type: z.literal("service") })).max(32)
      .refine(rows => distinct(rows.map(row => row.id))).optional(),
  }).refine(t => !t.is_subscribed_to_all_services || !t.services?.length),
});

const projection = z.strictObject({
  triggerId, workflowId: key, kind, all: z.boolean(),
  listed: z.array(key).max(8).refine(distinct).nullable(),
}).refine(t => !t.all || !t.listed?.length);
const evidence = z.union([
  z.strictObject({ scope: policy, trigger: projection }),
  z.strictObject({ scope: policy, reason: z.enum([
    "timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch",
  ]) }),
]);

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
Promise<z.infer<typeof evidence>> {
  const selected = scope(host, args);
  if (!selected) throw Error("Invalid workflow or trigger scope");
  const result = await observe(reader, signal, upstream, "/incident_workflows/triggers/" + selected.triggerId);
  if (result.state !== "observed") return { scope: selected, reason: result.state };
  const t = result.value.trigger;
  if (t.id !== selected.triggerId || t.workflow.id !== selected.workflowId ||
      (t.workflow_id !== undefined && t.workflow_id !== selected.workflowId)) {
    return { scope: selected, reason: "scope_mismatch" };
  }
  return { scope: selected, trigger: {
    triggerId: t.id, workflowId: t.workflow.id, kind: t.trigger_type, all: t.is_subscribed_to_all_services,
    listed: t.services?.map(s => s.id).filter(key => selected.serviceIds.includes(key)) ?? null,
  } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const selected = scope(host, args), parsed = evidence.safeParse(raw);
  if (!selected || !parsed.success) return null;
  const data = parsed.data;
  const { serviceIds, triggerId, workflowId } = selected;
  if (data.scope.workflowId !== workflowId || data.scope.triggerId !== triggerId ||
      data.scope.serviceIds.length !== serviceIds.length ||
      data.scope.serviceIds.some((id, i) => id !== serviceIds[i])) return null;

  const describe = (message: string) => ({ ...data, answer: message + ", execution unverified" });
  if ("reason" in data) return describe(`trigger associations unavailable (${data.reason})`);
  const t = data.trigger;
  if (t.triggerId !== triggerId || t.workflowId !== workflowId ||
      t.listed?.some(id => !serviceIds.includes(id))) return null;
  if (!t.all && t.listed === null) return describe(`${t.kind} trigger associations unknown (services omitted)`);

  const associated = serviceIds.filter(id => t.all || t.listed?.includes(id));
  const missing = serviceIds.filter(id => !associated.includes(id));
  const ratio = `${associated.length}/${serviceIds.length}`;
  const detail = t.all ? `subscribes to all services (${ratio} targets)` :
    `lists ${ratio} target services, missing ${missing.join(", ") || "none"}`;
  return { ...describe(`${t.kind} trigger ${detail}`), associated, missing };
}
