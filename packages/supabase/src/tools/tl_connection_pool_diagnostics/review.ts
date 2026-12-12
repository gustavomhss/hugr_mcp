import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const projectRef = z.string().regex(/^[a-z0-9]{20}$/);
const ms = z.int().min(1_000_000_000_000).max(9_999_999_999_999);
const count = z.int().min(0).max(1_000_000_000);
export const policy = z.strictObject({ projectRef, asOfMs: ms });
export const request = z.strictObject({ reviewAtPercent: z.int().min(1).max(100) });

// A single PostgREST pool. Additional dimensions cannot be silently aggregated.
const sample = z.strictObject({
  supabase_project_ref: projectRef, supabase_identifier: projectRef, service_type: z.literal("postgrest"),
  metric: z.enum(["pgrst_db_pool_max", "pgrst_db_pool_available", "pgrst_db_pool_waiting"]), value: count,
});
const scrape = z.object({ capturedAtMs: ms, complete: z.boolean(), samples: z.array(sample).max(3) });
const pool = z.strictObject({
  identifier: projectRef, capturedAtMs: ms, maximum: count, available: count, waitingRequests: count.nullable(),
});
const evidence = z.strictObject({
  scope: policy, target: request,
  result: z.union([
    z.strictObject({ state: z.literal("observed"), value: pool }),
    z.strictObject({ state: z.enum([
      "timeout", "access_denied", "rate_limited", "not_found", "unavailable", "malformed",
      "identity_mismatch", "incomplete", "future", "stale", "inconsistent", "zero_capacity",
    ]) }),
  ]),
});

function gap(scope: z.infer<typeof policy>, value: z.infer<typeof pool>) {
  if (value.identifier !== scope.projectRef) return "identity_mismatch";
  if (value.capturedAtMs > scope.asOfMs) return "future";
  if (scope.asOfMs - value.capturedAtMs > 120_000) return "stale";
  if (value.available > value.maximum) return "inconsistent";
  if (value.maximum === 0) return "zero_capacity";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = policy.parse(host);
  const target = request.parse(args);
  const finish = (result: z.infer<typeof evidence>["result"]) => evidence.parse({ scope, target, result });
  const result = await observe(reader, signal, scrape, `/v1/projects/${scope.projectRef}/analytics/endpoints/metrics`);
  if (result.state !== "observed") return finish(result);
  const { samples, capturedAtMs, complete } = result.value;
  if (samples.some(s => s.supabase_project_ref !== scope.projectRef || s.supabase_identifier !== scope.projectRef)) {
    return finish({ state: "identity_mismatch" });
  }
  const gauges = new Map(samples.map(s => [s.metric, s.value] as const));
  if (gauges.size !== samples.length) return finish({ state: "malformed" });
  const maximum = gauges.get("pgrst_db_pool_max");
  const available = gauges.get("pgrst_db_pool_available");
  if (!complete || maximum === undefined || available === undefined) return finish({ state: "incomplete" });
  const waitingRequests = gauges.get("pgrst_db_pool_waiting") ?? null;
  const value = { identifier: scope.projectRef, capturedAtMs, maximum, available, waitingRequests };
  const reason = gap(scope, value);
  return finish(reason ? { state: reason } : { state: "observed", value });
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const config = policy.safeParse(host);
  const input = request.safeParse(args);
  const parsed = evidence.safeParse(raw);
  if (!config.success || !input.success || !parsed.success) return null;
  const { scope, target, result } = parsed.data;
  if (scope.projectRef !== config.data.projectRef || scope.asOfMs !== config.data.asOfMs ||
      target.reviewAtPercent !== input.data.reviewAtPercent) return null;
  if (result.state !== "observed") return { answer: `PostgREST utilization unknown: ${result.state}`, scope, target };
  if (gap(scope, result.value)) return null;

  const { maximum, available, waitingRequests } = result.value;
  const unavailableSlots = maximum - available;
  const percent = unavailableSlots * 100 / maximum;
  const atOrAbove = unavailableSlots * 100 >= maximum * target.reviewAtPercent;
  const rounded = percent.toFixed(2);
  const display = !atOrAbove && Number(rounded) === target.reviewAtPercent ? String(percent) : rounded;
  const queue = waitingRequests === null ? "waiting requests unknown" : `${waitingRequests} waiting requests`;
  const answer = `PostgREST one scrape: ${unavailableSlots}/${maximum} connection slots unavailable ` +
    `(${display}% ${atOrAbove ? ">=" : "<"} ${target.reviewAtPercent}%), ${queue}, client count unknown`;
  return { answer, scope, target, ...result.value, unavailableSlots, percent, atOrAbove };
}
