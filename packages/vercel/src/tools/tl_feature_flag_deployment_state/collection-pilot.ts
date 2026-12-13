import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { observationId, epochSeconds } from "@hugr-datadog/shared/protocol/snapshot";
import { z } from "zod";
import { assessReleaseFlagComparison } from "./snapshot.js";

export const request = z.strictObject({ scopeAlias: observationId });
export const policy = z.strictObject({ ...request.shape, capturedAt: epochSeconds });
type Scope = z.output<typeof policy>;
const flag = z.strictObject({
  alias: z.enum(["banner", "layout"]),
  state: z.enum(["enabled", "disabled", "confirmed_absent", "unknown"]),
});
const manifest = z.strictObject({
  ...policy.shape, role: z.enum(["baseline", "current"]), selectionState: z.enum(["complete", "partial"]),
  flags: z.array(flag).max(2).refine(rows => new Set(rows.map(r => r.alias)).size === rows.length),
});
const capture = manifest.extend({ note: z.string().max(128).optional() });
type Manifest = z.output<typeof manifest>;
const failure = z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch"]);
const evidence = z.union([
  z.strictObject({ scope: policy, baseline: manifest.nullable(), failure }),
  z.strictObject({ scope: policy, baseline: manifest, current: manifest }),
]);
function matches(scope: Scope, row: Manifest, role: Manifest["role"]) {
  return row.role === role && row.scopeAlias === scope.scopeAlias && row.capturedAt === scope.capturedAt;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).scopeAlias !== scope.scopeAlias) throw Error("Outside permitted release");
  const query = { scopeAlias: scope.scopeAlias, capturedAt: String(scope.capturedAt) };
  const first = await observe(reader, signal, capture, "fixture:vercel/ui-baseline", query);
  if (first.state !== "observed") return { scope, baseline: null, failure: first.state };
  if (!matches(scope, first.value, "baseline")) return { scope, baseline: null, failure: "scope_mismatch" };
  if (!first.value.flags.length) return { scope, baseline: null, failure: "malformed" };
  const { note: _note, ...baseline } = first.value;
  const second = await observe(reader, signal, capture, "fixture:vercel/ui-current", query);
  if (second.state !== "observed") return { scope, baseline, failure: second.state };
  if (!matches(scope, second.value, "current")) return { scope, baseline, failure: "scope_mismatch" };
  const { note: _other, ...current } = second.value;
  return { scope, baseline, current };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, baseline } = e.data;
  if (q.data.scopeAlias !== scope.scopeAlias || p.data.scopeAlias !== scope.scopeAlias ||
    p.data.capturedAt !== scope.capturedAt || (baseline && (!matches(scope, baseline, "baseline") || !baseline.flags.length))) return null;
  const caveat = ", rollout readiness unknown";
  if ("failure" in e.data) return { answer: "unavailable:" + e.data.failure + caveat, reason: e.data.failure, baseline };
  const { current } = e.data;
  if (!baseline || !matches(scope, current, "current")) return null;
  // Baseline defines the selection. Missing observations never imply confirmed absence.
  const rows = baseline.flags.map(({ alias, state }) => ({
    alias, expected: state, observed: current.flags.find(f => f.alias === alias)?.state ?? "unknown",
  }));
  const selectionState = baseline.selectionState === "partial" || current.selectionState === "partial" ? "partial" : "complete";
  const report = assessReleaseFlagComparison({ ...scope, basis: "matching_nonsecurity_release_flags", selectionState, rows });
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { counts } = findings;
  const different = findings.rows.filter(row => row.check === "different").map(row => row.alias);
  const answer = `${selectionState} selection, matched ${counts.matched}, different ${counts.different}` +
    (different.length ? ` (${different.join(", ")})` : "") + `, unknown ${counts.unknown}` + caveat;
  return { answer, findings, unselected: current.flags.filter(f => !rows.some(r => r.alias === f.alias)) };
}
