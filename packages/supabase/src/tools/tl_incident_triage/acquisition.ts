import { epochSeconds, observationId, sourceState } from "@hugr-datadog/shared/protocol/snapshot";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { assessFunctionErrorEvidence, FunctionErrorEvidenceInput } from "./snapshot.js";

export const request = z.strictObject({ endAt: epochSeconds.describe("Authorized current window end in Unix seconds") });
export const policy = z.strictObject({
  scopeAlias: observationId, functions: z.array(observationId).min(1).max(8),
  seconds: z.int().min(1).max(86400), endAt: epochSeconds,
}).refine(s => s.endAt > s.seconds * 2 && new Set(s.functions).size === s.functions.length);

const counts = FunctionErrorEvidenceInput.shape.statistics.shape.records.element.pick({
  alias: true, executions: true, errors: true,
});
const period = z.strictObject({
  startAt: epochSeconds, endAt: epochSeconds, state: sourceState, records: z.array(counts).max(8),
}).refine(w => (w.state !== "unavailable" || !w.records.length) &&
  new Set(w.records.map(r => r.alias)).size === w.records.length &&
  w.records.every(r => r.errors === null || r.executions === null || r.errors <= r.executions));
const windows = z.strictObject({ scopeAlias: observationId, previous: period, current: period });
const projection = z.object({ windows });
const evidence = z.strictObject({
  scope: policy, target: request,
  result: z.union([
    z.strictObject({ state: z.literal("observed"), value: windows }),
    z.strictObject({ state: z.enum([
      "timeout", "access_denied", "rate_limited", "not_found", "unavailable", "malformed", "scope_mismatch",
    ]) }),
  ]),
});

type Scope = z.infer<typeof policy>;
function bound(scope: Scope, value: z.infer<typeof windows>) {
  return value.scopeAlias === scope.scopeAlias && [value.current, value.previous].every((w, i) =>
    w.endAt === scope.endAt - i * scope.seconds && w.startAt === w.endAt - scope.seconds &&
    w.records.every(r => scope.functions.includes(r.alias)) &&
    (w.state !== "complete" || w.records.length === scope.functions.length));
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = policy.parse(host);
  const target = request.parse(args);
  if (target.endAt !== scope.endAt) throw Error("Outside authorized interval");
  const result = await observe(reader, signal, projection, "fixture:function-error-windows", {
    scopeAlias: scope.scopeAlias, functions: scope.functions.join(","),
    seconds: String(scope.seconds), endAt: String(scope.endAt),
  });
  if (result.state !== "observed") return evidence.parse({ scope, target, result });
  const value = result.value.windows;
  return evidence.parse({ scope, target, result: bound(scope, value)
    ? { state: "observed", value } : { state: "scope_mismatch" } });
}

function summarize(scope: Scope, w: z.infer<typeof period>) {
  // The offline snapshot aggregates only rows with both counts known.
  const report = assessFunctionErrorEvidence({
    scopeAlias: scope.scopeAlias, capturedAt: scope.endAt, basis: "supplied_nonoverlapping_function_error_observations",
    window: { startAt: w.startAt, endAt: w.endAt },
    statistics: { state: w.state, records: w.records.map(r => ({ ...r, avgDurationMs: null, p99DurationMs: null })) },
    inventory: { state: "unavailable", records: [] },
    api: { state: "unavailable", totalRequests: null, success2xx: null, client4xx: null, server5xx: null },
  }, () => new Date(scope.endAt * 1000));
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { knownCountPairs: pairs, knownErrors, knownExecutions } = f.summary;
  const complete = w.state === "complete" && pairs === scope.functions.length;
  const totals = pairs ? `${knownErrors}/${knownExecutions}` : "unknown";
  const qualifier = w.state === "complete" ? "" : ", " + w.state;
  return {
    ...w, pairs, observedPercent: f.functionErrorSharePercent,
    comparablePercent: complete ? f.functionErrorSharePercent : null,
    label: `${totals} (${pairs}/${scope.functions.length} pairs${qualifier})`,
  };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const config = policy.safeParse(host);
  const input = request.safeParse(args);
  const parsed = evidence.safeParse(raw);
  if (!config.success || !input.success || !parsed.success) return null;
  const { scope, target, result } = parsed.data;
  if (scope.scopeAlias !== config.data.scopeAlias || scope.functions.join(",") !== config.data.functions.join(",") ||
      scope.seconds !== config.data.seconds || scope.endAt !== config.data.endAt ||
      target.endAt !== scope.endAt || target.endAt !== input.data.endAt) return null;
  const limit = "Synthetic counts only.";
  if (result.state !== "observed") return { answer: `${limit} Comparison unavailable: ${result.state}`, scope, target };
  if (!bound(scope, result.value)) return null;

  const previous = summarize(scope, result.value.previous);
  const current = summarize(scope, result.value.current);
  // Compare reported percentages, rounded by the snapshot to two decimals.
  const deltaPp = previous.comparablePercent === null || current.comparablePercent === null ? null
    : Number((current.comparablePercent - previous.comparablePercent).toFixed(2));
  const change = deltaPp === null ? "unknown" : `${deltaPp > 0 ? "+" : ""}${deltaPp} pp`;
  const answer = `${limit} Errors/invocations: previous ${previous.label}, current ${current.label}, delta=${change}`;
  return { answer, scope, target, previous, current, deltaPp };
}
