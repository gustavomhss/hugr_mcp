import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { units } from "../../offline/capacity.js";

const functionArn = z.string().max(140).regex(/^arn:aws:lambda:[a-z]{2}-[a-z]+-\d:\d{12}:function:[\w-]{1,64}$/);
export const request = z.strictObject({ functionName: z.string().regex(/^[\w-]{1,64}$/) });
export const policy = z.strictObject({ functionArn });

const limit = 32;
const requested = units.min(1);
const status = z.enum(["IN_PROGRESS", "READY", "FAILED"]);
const upstream = z.object({
  NextMarker: z.string().min(1).max(1024).optional(),
  ProvisionedConcurrencyConfigs: z.array(z.object({
    FunctionArn: z.string().min(1).max(269),
    RequestedProvisionedConcurrentExecutions: requested.optional(),
    AllocatedProvisionedConcurrentExecutions: units.optional(),
    Status: status.optional(),
  })).max(limit),
});
const page = z.strictObject({
  state: z.literal("observed"), more: z.boolean(),
  rows: z.array(z.strictObject({
    qualifier: z.string().regex(/^[\w-]{1,128}$/),
    requested: requested.nullable(), allocated: units.nullable(), status: status.nullable(),
  })).max(limit).refine(rows => new Set(rows.map(r => r.qualifier)).size === rows.length),
});
const evidence = z.strictObject({
  functionArn,
  observation: z.union([page, z.strictObject({
    state: z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch"]),
  })]),
});

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = policy.parse(host);
  const input = request.parse(args);
  if (!scope.functionArn.endsWith(":" + input.functionName)) throw new Error("Function outside host scope");
  const result = await observe(reader, signal, upstream, "ListProvisionedConcurrencyConfigs", {
    FunctionName: scope.functionArn, MaxItems: String(limit),
  });
  if (result.state !== "observed") return { ...scope, observation: result };
  const prefix = scope.functionArn + ":";
  const configs = result.value.ProvisionedConcurrencyConfigs;
  if (configs.some(row => !row.FunctionArn.startsWith(prefix))) {
    return { ...scope, observation: { state: "scope_mismatch" } } as const;
  }
  const parsed = page.safeParse({
    state: "observed", more: result.value.NextMarker !== undefined,
    rows: configs.map(row => ({
      qualifier: row.FunctionArn.slice(prefix.length), status: row.Status ?? null,
      requested: row.RequestedProvisionedConcurrentExecutions ?? null,
      allocated: row.AllocatedProvisionedConcurrentExecutions ?? null,
    })),
  });
  return { ...scope, observation: parsed.data ?? { state: "malformed" as const } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const scope = policy.safeParse(host).data;
  const input = request.safeParse(args).data;
  const data = evidence.safeParse(raw).data;
  if (!scope || !input || !data || data.functionArn !== scope.functionArn ||
      !data.functionArn.endsWith(":" + input.functionName)) return null;
  const obs = data.observation;
  if (obs.state !== "observed") return { answer: `Allocation comparison unavailable (${obs.state})`, ...data };

  // A surplus on one qualifier cannot cancel a shortfall on another.
  const counts = { matched: 0, below: 0, above: 0, unknown: 0 };
  const rows = obs.rows.map(row => {
    const difference = row.requested === null || row.allocated === null ? null : row.allocated - row.requested;
    const check = difference === null ? "unknown" : difference < 0 ? "below" : difference > 0 ? "above" : "matched";
    counts[check]++;
    return { ...row, difference, check };
  });
  const coverage = obs.more ? "First page only" : "Listed allocations";
  const answer = rows.length
    ? `${coverage}: ${counts.matched} matched, ${counts.below} below, ${counts.above} above, ${counts.unknown} unknown`
    : obs.more ? "No allocation configurations on first page, more pages remain" : "No allocation configurations listed";
  return { answer, ...scope, more: obs.more, rows, counts };
}
