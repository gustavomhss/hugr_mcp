// A single point observation. The injected reader must already be scoped to
// the host account and region. EC2 status rows do not attest account ownership.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const instanceId = z.string().regex(/^i-(?:[0-9a-f]{8}|[0-9a-f]{17})$/);
export const request = z.strictObject({ instanceId });
export const policy = z.strictObject({
  accountAlias: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
  region: z.string().max(32).regex(/^[a-z]{2}(?:-[a-z]+){1,3}-[1-9]\d?$/),
  allowedInstanceId: instanceId,
});

const states = ["pending", "running", "shutting-down", "terminated", "stopping", "stopped"] as const;
const lifecycle = z.enum(states);
const state = z.object({
  name: lifecycle.optional(), code: z.int().min(0).max(65535).optional(),
}).refine(({ name, code }) => code === undefined ||
  (name !== undefined && (code & 255) === states.indexOf(name) * 16));
const status = z.enum(["ok", "impaired", "initializing", "insufficient-data", "not-applicable"]);
const summary = z.object({ status: status.optional() }).optional();
const response = z.object({
  instanceStatusSet: z.array(z.object({
    instanceId, instanceState: state.optional(), availabilityZone: z.string().min(1).max(64).optional(),
    systemStatus: summary, instanceStatus: summary,
  })).max(1),
  nextToken: z.string().min(1).max(4096).nullish(),
});

const evidence = z.discriminatedUnion("source", [
  policy.extend({
    source: z.literal("observed"), lifecycle: lifecycle.nullable(),
    system: status.nullable(), instance: status.nullable(),
  }),
  policy.extend({
    source: z.enum(["timeout", "not_found", "access_denied", "rate_limited", "unavailable",
      "malformed", "identity_mismatch", "empty", "paginated"]),
  }),
]);

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal)
  : Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  const target = request.parse(args);
  if (target.instanceId !== scope.allowedInstanceId) throw new Error("Instance outside host scope");
  const result = await observe(reader, signal, response, "DescribeInstanceStatus", {
    "InstanceId.1": target.instanceId, IncludeAllInstances: "true",
  });
  if (result.state !== "observed") return { ...scope, source: result.state };
  if (result.value.nextToken != null) return { ...scope, source: "paginated" };
  const [row] = result.value.instanceStatusSet;
  if (!row) return { ...scope, source: "empty" };
  const zone = row.availabilityZone;
  if (row.instanceId !== target.instanceId || (zone !== undefined &&
      (!zone.startsWith(scope.region) || !/^([a-z]|-[a-z0-9-]+)$/.test(zone.slice(scope.region.length))))) {
    return { ...scope, source: "identity_mismatch" };
  }
  return {
    ...scope, source: "observed", lifecycle: row.instanceState?.name ?? null,
    system: row.systemStatus?.status ?? null, instance: row.instanceStatus?.status ?? null,
  };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host);
  const target = request.safeParse(args);
  const parsed = evidence.safeParse(raw);
  if (!p.success || !target.success || !parsed.success) return null;
  const e = parsed.data;
  if (e.accountAlias !== p.data.accountAlias || e.region !== p.data.region ||
      e.allowedInstanceId !== p.data.allowedInstanceId || e.allowedInstanceId !== target.data.instanceId) return null;
  if (e.source !== "observed") return { answer: "UNKNOWN/" + e.source, source: e.source };
  const { lifecycle, system, instance } = e;
  const complete = lifecycle === "running" && [system, instance].every(s => s === "ok" || s === "impaired");
  const answer = lifecycle === null ? "UNKNOWN/state" : lifecycle !== "running" ? "NOT_RUNNING"
    : system === "impaired" ? (instance === "impaired" ? "BOTH_IMPAIRED" : "SYSTEM_IMPAIRED")
    : instance === "impaired" ? "INSTANCE_IMPAIRED" : complete ? "BOTH_OK" : "INCOMPLETE";
  return { answer, lifecycle, system, instance, complete };
}
