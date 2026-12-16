import { z } from "zod";

export const description = "Would replacing this function's reservation preserve the requested unreserved floor? Reserved-only accounting at one capture, no demand forecast or quota approval.";
const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const units = z.int().min(0).max(1_000_000_000);
export const input = z.strictObject({
  functionAlias: alias.describe("Function alias in the host scope"),
  proposed: units.describe("Replacement reserved concurrency in slots"),
  floor: units.describe("Minimum remaining unreserved concurrency in slots"),
});
export const source = z.strictObject({
  scopeAlias: alias.describe("One authorized account and region, reserved-only allocation"),
  capturedAt: z.int().min(0).max(253402300799),
  coverage: z.enum(["complete", "partial", "unavailable"]),
  quota: units.nullable(), unreserved: units.nullable(),
  functions: z.array(z.strictObject({
    id: alias, reserved: z.union([units, z.literal("unconfigured"), z.null()]).describe("Null means unknown"),
  })).max(64),
});
const signed = z.int().min(-2_000_000_000).max(2_000_000_000).nullable();
export const answer = z.strictObject({
  decision: z.enum(["within_floor", "below_floor", "exceeds_quota", "unknown"]),
  reason: z.enum(["reconciled", "inventory_incomplete", "conflict", "function_missing", "allocation_unknown", "balance_mismatch"]),
  current: z.union([units, z.literal("unconfigured"), z.null()]),
  totalReserved: z.int().min(0).max(64_000_000_000).nullable(),
  change: signed, projectedUnreserved: signed, margin: signed,
  alternatives: z.strictObject({
    maxReplacement: units.nullable(), gapAtZero: units,
    quotaIncreaseForProposal: z.int().min(0).max(2_000_000_000),
    minimumPeersToCover: z.int().min(0).max(63).nullable(),
  }).optional(),
});
type Result = z.infer<typeof answer>;
export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Result {
  const { functionAlias, proposed, floor } = input.parse(query);
  const { coverage, quota, unreserved, functions } = source.parse(data);
  const result: Result = {
    decision: "unknown", reason: "inventory_incomplete", current: null, totalReserved: null,
    change: null, projectedUnreserved: null, margin: null,
  };
  const reservations = new Map<string, Result["current"]>();
  for (const { id, reserved } of functions) {
    if (reservations.has(id) && reservations.get(id) !== reserved) return { ...result, reason: "conflict" };
    reservations.set(id, reserved);
  }
  result.current = reservations.get(functionAlias) ?? null;
  if (coverage !== "complete") return result;
  if (!reservations.has(functionAlias)) return { ...result, reason: "function_missing" };
  if (result.current === null || [...reservations.values()].includes(null))
    return { ...result, reason: "allocation_unknown" };
  let total = 0;
  for (const value of reservations.values()) if (typeof value === "number") total += value;
  result.totalReserved = total;
  if (quota === null || unreserved === null) return { ...result, reason: "allocation_unknown" };
  if (total + unreserved !== quota) return { ...result, reason: "balance_mismatch" };
  const change = proposed - (result.current === "unconfigured" ? 0 : result.current);
  const projectedUnreserved = unreserved - change;
  const margin = projectedUnreserved - floor;
  // Keep all peers fixed for the replacement bound. A negative bound means even
  // reserving zero on the target cannot protect the floor. Separately bound the
  // fewest peers that would have to change if all their slots were fungible.
  const maximum = unreserved + (result.current === "unconfigured" ? 0 : result.current) - floor;
  const peers = [...reservations].flatMap(([id, value]) =>
    id !== functionAlias && typeof value === "number" && value > 0 ? [value] : []).sort((a, b) => b - a);
  let remaining = -margin, changed = 0;
  for (const value of peers) {
    if (remaining <= 0) break;
    remaining -= value;
    changed++;
  }
  return {
    alternatives: {
      maxReplacement: maximum < 0 ? null : maximum,
      gapAtZero: Math.max(0, -maximum),
      quotaIncreaseForProposal: Math.max(0, -margin),
      minimumPeersToCover: remaining > 0 ? null : changed,
    },
    ...result, reason: "reconciled", change, projectedUnreserved, margin,
    decision: projectedUnreserved < 0 ? "exceeds_quota" : margin < 0 ? "below_floor" : "within_floor",
  };
}
