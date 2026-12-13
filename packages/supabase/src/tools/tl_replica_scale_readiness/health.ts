// One primary Postgres scrape. The margin and hypothetical demand use backend units.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const count = z.int().min(0).max(1_000_000_000);
const ms = z.int().min(1_000_000_000_000).max(9_999_999_999_999);
const projectRef = z.string().regex(/^[a-z0-9]{20}$/);
export const request = z.strictObject({ additional: count });
export const policy = z.strictObject({ projectRef, reserve: count, asOfMs: ms });

const backends = "pg_stat_database_num_backends";
const ceiling = "max_connections_connection_count";
// The reader projects both metric families from one scrape without aggregation.
// Reject extra series dimensions and ambiguous duplicates.
const sample = z.strictObject({
  supabase_project_ref: projectRef, supabase_identifier: z.string().min(1).max(63),
  service_type: z.literal("postgresql"), server: z.literal("localhost:5432"),
  metric: z.enum([backends, ceiling]), value: count,
});
const scrape = z.object({ capturedAtMs: ms, complete: z.boolean(), samples: z.array(sample).max(2) });
const gauges = z.strictObject({ identifier: projectRef, capturedAtMs: ms, observed: count, maximum: count });
const evidence = z.strictObject({
  scope: policy, target: request,
  result: z.union([
    z.strictObject({ state: z.literal("observed"), value: gauges }),
    z.strictObject({ state: z.enum([
      "access_denied", "not_found", "unavailable", "timeout", "rate_limited", "malformed",
      "identity_mismatch", "incomplete", "stale", "future", "inconsistent",
    ]) }),
  ]),
});

function gap(scope: z.infer<typeof policy>, value: z.infer<typeof gauges>) {
  if (value.identifier !== scope.projectRef) return "identity_mismatch";
  if (value.capturedAtMs > scope.asOfMs) return "future";
  if (scope.asOfMs - value.capturedAtMs > 120_000) return "stale";
  if (!value.maximum || value.maximum < scope.reserve || value.observed > value.maximum) return "inconsistent";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = policy.parse(host);
  const target = request.parse(args);
  const result = await observe(reader, signal, scrape, `/v1/projects/${scope.projectRef}/analytics/endpoints/metrics`);
  if (result.state !== "observed") return evidence.parse({ scope, target, result });
  const { samples, complete, capturedAtMs } = result.value;
  if (samples.some(s => s.supabase_project_ref !== scope.projectRef || s.supabase_identifier !== scope.projectRef)) {
    return evidence.parse({ scope, target, result: { state: "identity_mismatch" } });
  }
  const observed = samples.find(s => s.metric === backends)?.value;
  const maximum = samples.find(s => s.metric === ceiling)?.value;
  if (!complete || observed === undefined || maximum === undefined) {
    return evidence.parse({ scope, target, result: { state: "incomplete" } });
  }
  const value = { identifier: scope.projectRef, capturedAtMs, observed, maximum };
  const reason = gap(scope, value);
  return evidence.parse({ scope, target, result: reason ? { state: reason } : { state: "observed", value } });
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const config = policy.safeParse(host);
  const input = request.safeParse(args);
  const parsed = evidence.safeParse(raw);
  if (!config.success || !input.success || !parsed.success) return null;
  const { scope, target, result } = parsed.data;
  if (config.data.projectRef !== scope.projectRef || config.data.reserve !== scope.reserve ||
      config.data.asOfMs !== scope.asOfMs || input.data.additional !== target.additional) return null;
  if (result.state !== "observed") return { answer: `unknown:${result.state}`, scope, target };
  if (gap(scope, result.value)) return null;

  const budget = result.value.maximum - scope.reserve;
  const projected = result.value.observed + target.additional;
  const remaining = budget - projected;
  const check = remaining < 0 ? "exceeds_budget" : "within_budget";
  return {
    answer: `${check}:projected=${projected}:budget=${budget}:remaining=${remaining}`,
    scope, target, ...result.value, projected, budget, remaining,
  };
}
