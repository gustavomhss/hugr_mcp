import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const mappingId = z.guid();
const functionArn = z.string().regex(
  /^arn:aws:lambda:[a-z]{2}-[a-z]+-\d:\d{12}:function:[\w-]{1,64}(?::(?:\$LATEST|[\w-]{1,128}))?$/,
);
export const request = z.strictObject({ mappingId });
// The API accepts only UUID. Require a host binding before any read.
export const policy = z.strictObject({ functionArn, allowedMappingId: mappingId });

const batch = z.int().min(1).max(10_000);
const upstream = z.object({
  UUID: mappingId, FunctionArn: functionArn, EventSourceMappingArn: z.string().min(85).max(120).optional(),
  State: z.string().max(64).nullish(), LastProcessingResult: z.string().max(1024).nullish(),
  BatchSize: batch.nullish(),
});
const states = z.enum(["Creating", "Enabling", "Enabled", "Disabling", "Disabled", "Updating", "Deleting"]);
const last = z.enum(["OK", "No records processed", "PROBLEM", "unknown"]);
const evidence = z.strictObject({
  functionArn, mappingId,
  observation: z.union([
    z.strictObject({ state: z.enum(["timeout", "not_found", "unavailable", "access_denied",
      "rate_limited", "malformed", "scope_mismatch"]) }),
    z.strictObject({
      state: z.literal("observed"), mappingState: states.nullable(),
      lastAttempt: last, batchSize: batch.nullable(),
    }),
  ]),
});

// Free text may include private diagnostics. Keep only recognized literal observations.
function attempt(value: string | null | undefined): z.output<typeof last> {
  if (value === "OK" || value === "No records processed") return value;
  return value?.startsWith("PROBLEM:") ? "PROBLEM" : "unknown";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = policy.parse(host);
  const input = request.parse(args);
  if (scope.allowedMappingId !== input.mappingId) throw new Error("Mapping outside host scope");
  const identity = { functionArn: scope.functionArn, mappingId: input.mappingId };
  const result = await observe(reader, signal, upstream, "GetEventSourceMapping", { UUID: input.mappingId });
  if (result.state !== "observed") return { ...identity, observation: result };
  const row = result.value;
  const arn = scope.functionArn.split(":function:")[0] + ":event-source-mapping:" + input.mappingId;
  if (row.UUID !== input.mappingId || row.FunctionArn !== scope.functionArn ||
      (row.EventSourceMappingArn !== undefined && row.EventSourceMappingArn !== arn)) {
    return { ...identity, observation: { state: "scope_mismatch" } } as const;
  }
  return { ...identity, observation: {
    state: "observed", mappingState: states.safeParse(row.State).data ?? null,
    lastAttempt: attempt(row.LastProcessingResult), batchSize: row.BatchSize ?? null,
  } } as const;
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const scope = policy.safeParse(host).data;
  const input = request.safeParse(args).data;
  const data = evidence.safeParse(raw).data;
  if (!scope || !input || !data || data.functionArn !== scope.functionArn ||
      data.mappingId !== scope.allowedMappingId || data.mappingId !== input.mappingId) return null;
  const obs = data.observation;
  const answer = obs.state === "observed"
    ? `Mapping ${obs.mappingState ?? "unknown"}, last attempt ${obs.lastAttempt}, batch size ${obs.batchSize ?? "unknown"}`
    : `Mapping unavailable (${obs.state})`;
  return { answer, ...data };
}
