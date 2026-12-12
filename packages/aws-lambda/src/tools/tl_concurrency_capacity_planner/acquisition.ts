import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { units } from "../../offline/capacity.js";

const functionArn = z.string().max(140).regex(/^arn:aws:lambda:[a-z]{2}-[a-z]+-\d:\d{12}:function:[\w-]{1,64}$/);
export const policy = z.strictObject({ functionArn });
export const request = z.strictObject({
  functionName: z.string().regex(/^[\w-]{1,64}$/),
  demand: units.describe("Supplied simultaneous executions for this function"),
});

// GetFunctionConcurrency returns no identity or timestamp. The scoped reader binds
// the response to the exact ARN. A missing reservation value cannot establish zero.
const upstream = z.object({
  ReservedConcurrentExecutions: units.optional(),
  FunctionArn: z.never().optional(), FunctionName: z.never().optional(),
});
const evidence = z.strictObject({
  functionArn, demand: units,
  observation: z.union([
    z.strictObject({ state: z.literal("observed"), reserved: units.nullable() }),
    z.strictObject({ state: z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed"]) }),
  ]),
});

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = policy.parse(host);
  const { functionName, demand } = request.parse(args);
  if (!scope.functionArn.endsWith(":" + functionName)) throw new Error("Function outside host scope");
  const result = await observe(reader, signal, upstream, "GetFunctionConcurrency", { FunctionName: scope.functionArn });
  const observation = result.state === "observed"
    ? { state: result.state, reserved: result.value.ReservedConcurrentExecutions ?? null } as const
    : result;
  return { ...scope, demand, observation };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const scope = policy.safeParse(host).data;
  const input = request.safeParse(args).data;
  const data = evidence.safeParse(raw).data;
  if (!scope || !input || !data || scope.functionArn !== data.functionArn ||
      !scope.functionArn.endsWith(":" + input.functionName) || input.demand !== data.demand) return null;
  const { observation, demand } = data;
  const limit = "Live usage unknown.";
  if (observation.state !== "observed") {
    return { ...data, difference: null, answer: `Reservation unavailable (${observation.state}). ${limit}` };
  }
  const { reserved } = observation;
  if (reserved === null) return { ...data, difference: null, answer: `Reservation unknown (value omitted). ${limit}` };
  const difference = reserved - demand;
  const relation = difference === 0 ? "matches" : `is ${Math.abs(difference)} ${difference < 0 ? "below" : "above"}`;
  return { ...data, difference, answer: `Reserved concurrency ${reserved} ${relation} supplied demand ${demand}. ${limit}` };
}
