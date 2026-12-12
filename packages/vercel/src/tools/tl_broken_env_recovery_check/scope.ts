// Local synthetic manifests only. Four fixed UI preferences are expected to be present.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { assessEnvPresenceTransition, EnvPresenceTransitionInput } from "./snapshot.js";

const { baselineAt, currentAt } = EnvPresenceTransitionInput.shape;
export const request = z.strictObject({ baselineAt, currentAt });
const binding = {
  scopeAlias: z.enum(["ui_a", "ui_b"]),
  target: z.enum(["preview", "development"]),
};
export const policy = z.strictObject({ ...binding, ...request.shape }).refine(s => s.currentAt > s.baselineAt);
type Scope = z.output<typeof policy>;
const aliases = ["u1", "u2", "u3", "u4"] as const;
const status = z.enum(["present", "confirmed_absent", "unknown"]).optional();
const manifest = z.strictObject({
  ...binding, at: baselineAt,
  presence: z.strictObject({ u1: status, u2: status, u3: status, u4: status }),
});
const wire = manifest.extend({ label: z.string().max(64).optional() }).transform(({ label, ...data }) => data);
const observation = z.union([
  z.strictObject({ state: z.literal("observed"), value: manifest }),
  z.strictObject({ state: z.enum(["timeout", "not_found", "access_denied", "rate_limited",
    "unavailable", "malformed", "scope_mismatch"]) }),
]);
type Observation = z.output<typeof observation>;
const evidence = z.strictObject({ scope: policy, baseline: observation, current: observation });

function scopeFor(host: unknown, args: unknown) {
  const h = policy.safeParse(host), a = request.safeParse(args);
  if (!h.success || !a.success || h.data.baselineAt !== a.data.baselineAt || h.data.currentAt !== a.data.currentAt) return null;
  return h.data;
}

function bound(s: Scope, at: number, result: Observation) {
  return result.state !== "observed" || (result.value.at === at &&
    result.value.scopeAlias === s.scopeAlias && result.value.target === s.target);
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = scopeFor(host, args);
  if (!scope) throw Error("Invalid fixture scope");
  const { scopeAlias, target } = scope;
  const lookup = async (at: number): Promise<Observation> => {
    const result = await observe(reader, signal, wire, "fixture:ui-presence", { scopeAlias, target, at: String(at) });
    return bound(scope, at, result) ? result : { state: "scope_mismatch" };
  };
  return { scope, baseline: await lookup(scope.baselineAt), current: await lookup(scope.currentAt) };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const s = scopeFor(host, args), e = evidence.safeParse(raw);
  if (!s || !e.success) return null;
  const { scope, baseline, current } = e.data;
  if (scope.scopeAlias !== s.scopeAlias || scope.target !== s.target ||
      scope.baselineAt !== s.baselineAt || scope.currentAt !== s.currentAt ||
      !bound(s, s.baselineAt, baseline) || !bound(s, s.currentAt, current)) return null;

  const presence = (source: Observation, alias: typeof aliases[number]) =>
    source.state === "observed" ? source.value.presence[alias] ?? "unknown" : "unknown";
  const rows = aliases.map(alias => ({
    alias, expected: "present", baseline: presence(baseline, alias), current: presence(current, alias),
  }));
  const report = assessEnvPresenceTransition({
    ...s, rows, basis: "supplied_same_scope_target_env_presence",
    selectionState: rows.some(r => r.baseline === "unknown" || r.current === "unknown") ? "partial" : "complete",
  }, () => new Date(s.currentAt * 1000));
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { counts: c } = findings;
  const changes = c.comparable ? `added=${c.newMatch} removed=${c.newMismatch}` : "changes unknown";
  const absent = c.currentComparable ? `${c.currentMismatched}/${c.currentComparable}` : "unknown";
  return {
    answer: `UI fixtures only | paired=${c.comparable}/${c.selected} ${changes} current absent=${absent}` +
      (baseline.state === "observed" ? "" : " baseline=" + baseline.state) +
      (current.state === "observed" ? "" : " current=" + current.state),
    counts: c, rows: findings.rows,
  };
}
