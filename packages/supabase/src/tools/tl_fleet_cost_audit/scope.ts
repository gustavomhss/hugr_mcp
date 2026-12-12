import { epochSeconds, observationId } from "@hugr-datadog/shared/protocol/snapshot";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { assessProjectChargeSnapshot, ProjectChargeSnapshotInput } from "./snapshot.js";

export const request = z.strictObject({ periodStart: epochSeconds.describe("Start of the authorized interval in Unix seconds") });
export const policy = z.strictObject({
  scopeAlias: observationId, periodStart: epochSeconds, periodEnd: epochSeconds,
  projects: z.array(observationId).min(1).max(24),
}).refine(s => s.periodEnd > s.periodStart && new Set(s.projects).size === s.projects.length);

// Only a host-provided test ledger. Its nested snapshot validates units, gross
// and add-on relationships, distinct aliases and charge availability.
const projection = z.object({ ledger: ProjectChargeSnapshotInput });
const evidence = z.strictObject({
  scope: policy, target: request,
  result: z.union([
    z.strictObject({ state: z.literal("observed"), value: ProjectChargeSnapshotInput }),
    z.strictObject({ state: z.enum([
      "timeout", "access_denied", "rate_limited", "not_found", "unavailable", "malformed",
      "scope_mismatch", "incomplete",
    ]) }),
  ]),
});

function gap(scope: z.infer<typeof policy>, ledger: z.infer<typeof ProjectChargeSnapshotInput>) {
  if (ledger.scopeAlias !== scope.scopeAlias || ledger.periodStart !== scope.periodStart ||
      ledger.periodEnd !== scope.periodEnd || ledger.currency !== "XTS" ||
      ledger.projects.some(p => !scope.projects.includes(p.alias))) return "scope_mismatch";
  if (ledger.selectionState === "complete" && ledger.projects.length !== scope.projects.length) return "incomplete";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = policy.parse(host);
  const target = request.parse(args);
  if (scope.periodStart !== target.periodStart) throw Error("Outside authorized interval");
  const query = {
    scopeAlias: scope.scopeAlias, periodStart: String(scope.periodStart), periodEnd: String(scope.periodEnd),
    projects: scope.projects.join(","),
  };
  const result = await observe(reader, signal, projection, "fixture:project-usage-ledger", query);
  if (result.state !== "observed") return evidence.parse({ scope, target, result });
  const value = result.value.ledger;
  const reason = gap(scope, value);
  return evidence.parse({ scope, target, result: reason ? { state: reason } : { state: "observed", value } });
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const config = policy.safeParse(host);
  const input = request.safeParse(args);
  const parsed = evidence.safeParse(raw);
  if (!config.success || !input.success || !parsed.success) return null;
  const { scope, target, result } = parsed.data;
  if (scope.scopeAlias !== config.data.scopeAlias || scope.periodStart !== config.data.periodStart ||
      scope.periodEnd !== config.data.periodEnd || scope.projects.join(",") !== config.data.projects.join(",") ||
      target.periodStart !== input.data.periodStart || scope.periodStart !== target.periodStart) return null;
  if (result.state !== "observed") return { answer: `Synthetic ledger unavailable: ${result.state}`, scope, target };
  if (gap(scope, result.value)) return null;

  const report = assessProjectChargeSnapshot(result.value, () => new Date(scope.periodEnd * 1000));
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { counts, projects, observedGrossMinor } = findings;
  const missing = scope.projects.filter(alias => !projects.some(p => p.alias === alias));
  const exactGrossMinor = findings.selectionState === "complete" ? findings.exactSelectedGrossMinor : null;
  const above = counts.comparable ? `${counts.aboveBudget}/${counts.comparable} comparable` : "unknown";
  const answer = `XTS minor units: observed gross=${observedGrossMinor ?? "unknown"}, exact=${exactGrossMinor ?? "unknown"}, ` +
    `complete=${counts.complete}/${scope.projects.length}, above budget=${above}. Synthetic ledger only`;
  return { answer, scope, target, projects, missing, counts, observedGrossMinor, exactGrossMinor,
    selectionState: findings.selectionState, observedAddonMinor: findings.observedAddonMinor };
}
