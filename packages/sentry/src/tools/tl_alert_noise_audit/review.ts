// Point-in-time configuration only. No assumptions about triggers, delivery or noise.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const id = z.string().regex(/^[1-9][0-9]{0,24}$/);
const limit = 8;
export const policy = z.strictObject({
  organizationId: id,
  alertIds: z.array(id).min(1).max(limit).refine(ids => new Set(ids).size === ids.length),
});
export const request = z.strictObject({ belowMinutes: z.int().min(1).max(1440) });
const frequency = z.literal([0, 5, 10, 30, 60, 180, 720, 1440]);
const alert = z.object({
  id, organizationId: id, type: z.literal("alert"), enabled: z.boolean(),
  config: z.object({ frequency: frequency.nullish() }).nullish(),
});
const row = z.union([
  z.strictObject({ id, state: z.literal("observed"), organizationId: id, enabled: z.boolean(), minutes: frequency.nullable() }),
  z.strictObject({ id, state: z.enum(["timeout", "unavailable", "not_found", "malformed", "access_denied",
    "rate_limited", "scope_mismatch", "skipped"]) }),
]);
const evidence = z.strictObject({ scope: policy, request, rows: z.array(row).min(1).max(limit) });
type Evidence = z.output<typeof evidence>;
const stop = (state: z.output<typeof row>["state"]) =>
  state === "scope_mismatch" || state === "rate_limited" || state === "access_denied" || state === "skipped";

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<Evidence> {
  const scope = policy.parse(host), input = request.parse(args);
  const rows: Evidence["rows"] = [];
  for (const id of scope.alertIds) {
    const previous = rows.at(-1);
    if (previous && stop(previous.state)) {
      rows.push({ id, state: "skipped" });
      continue;
    }
    const result = await observe(reader, signal, alert, `/api/0/organizations/${scope.organizationId}/workflows/${id}/`);
    if (result.state !== "observed") {
      rows.push({ id, state: result.state });
      continue;
    }
    const value = result.value;
    if (value.id !== id || value.organizationId !== scope.organizationId) rows.push({ id, state: "scope_mismatch" });
    else rows.push({ id: value.id, state: "observed", organizationId: value.organizationId,
      enabled: value.enabled, minutes: value.config?.frequency ?? null });
  }
  return { scope, request: input, rows };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, request: { belowMinutes }, rows } = e.data;
  if (JSON.stringify(scope) !== JSON.stringify(p.data) || belowMinutes !== q.data.belowMinutes ||
      rows.length !== scope.alertIds.length) return null;

  const below: string[] = [], unknown: string[] = [];
  let compared = 0, disabled = 0, stopped = false;
  for (const [i, r] of rows.entries()) {
    if (r.id !== scope.alertIds[i] || (r.state === "skipped") !== stopped) return null;
    stopped = stop(r.state);
    if (r.state !== "observed") unknown.push(r.id + "=" + r.state);
    else if (r.organizationId !== scope.organizationId) return null;
    else if (!r.enabled) disabled++;
    else if (r.minutes === null) unknown.push(r.id + "=missing_frequency");
    else {
      compared++;
      if (r.minutes < belowMinutes) below.push(r.id);
    }
  }
  const share = compared ? `${below.length}/${compared}` : "unavailable";
  const answer = `enabled_below_${belowMinutes}m:${share} ids:${below.join(",") || "none"}` +
    ` disabled:${disabled} unknown:${unknown.join(",") || "none"} config_only`;
  return { answer, below, compared, disabled, unknown };
}
