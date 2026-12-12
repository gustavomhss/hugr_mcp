// Isolated successor to the original RDS pilot. Do not relax the generic
// offline-only exception contract or attach evidence to thrown provider errors.
import { z } from "zod";
import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import type { RdsCostSession } from "@hugr/aws-rds/cost-review";
import { RDS_COST_TOOL, RdsCostFindingsSchema } from "@hugr/aws-rds/cost-review/report";
import { errorResult, type LocalTool } from "../registry.js";
import { UNSCORED_PROTOCOL, prepareUnscoredEvidence, unscoredEvidenceSchema } from "../unscored-evidence.js";
import { createRdsCostCandidate } from "./rds-cost.js";

const input = z.strictObject({});
const noScore = RdsCostFindingsSchema.superRefine((f, ctx) => {
  const selection = new Set(f.selectedInstances);
  const { assessment, instances, reservationContext } = f;
  const missing = f.gaps.filter(gap => gap.source === "instances").map(gap => gap.instanceId);
  const expectedState = instances.records.length ? "partial" : "unavailable";
  if (assessment.reviewSharePercent !== null || assessment.fullyAssessableInstances !== 0
      || assessment.flaggedAssessableInstances !== 0 || assessment.observedInstances !== instances.records.length
      || instances.state !== expectedState || assessment.status !== expectedState
      || new Set(instances.records.map(row => row.id)).size !== instances.records.length
      || missing.length !== selection.size || new Set(missing).size !== selection.size || missing.includes(undefined)
      || reservationContext.observedActiveRecords > reservationContext.observedRecords
      || (reservationContext.state === "unavailable" && reservationContext.observedRecords !== 0)
      || (!reservationContext.enabled && (reservationContext.state !== "unavailable" || f.calls.reservation !== 0))
      || selection.size !== f.selectedInstances.length || selection.size !== f.calls.instance
      || f.selectedInstances.some(id => !/^[a-z][a-z0-9-]{0,62}$/.test(id) || id.endsWith("-") || id.includes("--"))
      || instances.records.some(row => !selection.has(row.id)
        || (row.instanceClass !== null && row.storageType !== null && row.allocatedGiB !== null))
      || assessment.findings.some(flag => !instances.records.some(row => row.id === flag.id))
      || f.gaps.some(gap => gap.instanceId !== undefined && !selection.has(gap.instanceId))) {
    ctx.addIssue({ code: "custom", message: "inconsistent unscored RDS report" });
  }
});

export function createRdsEvidenceCandidate(session: RdsCostSession | null): LocalTool {
  const { id, descriptor } = createRdsCostCandidate(null);
  const unscored = z.toJSONSchema(unscoredEvidenceSchema(noScore), { io: "output" });
  return {
    id,
    descriptor: ToolSchema.parse({
      ...descriptor,
      outputSchema: { type: "object", anyOf: [descriptor.outputSchema, unscored] },
    }),
    async invoke(raw, signal) {
      if (signal.aborted) return errorResult("cancelled");
      if (!input.safeParse(raw).success) return errorResult("invalid_arguments");
      if (!session) return errorResult("not_configured");
      try {
        const report = await session.readReport(signal);
        if (signal.aborted) return errorResult("cancelled");
        if (report.kind === "validated") {
          const result = prepareQualifiedEnvelope(RDS_COST_TOOL, report.envelope, RdsCostFindingsSchema);
          if (!result.ok) return errorResult(result.reason);
          return { content: [{ type: "text", text: result.json }], structuredContent: { ...result.envelope } };
        }
        if (report.kind !== "not_scored" || report.reason !== "no_assessable_observations") {
          return errorResult("invalid_envelope");
        }
        const result = prepareUnscoredEvidence(RDS_COST_TOOL, {
          protocol: UNSCORED_PROTOCOL, tool: RDS_COST_TOOL,
          error: "insufficient_evidence", findings: report.findings,
        }, noScore);
        if (!result.ok) return errorResult(result.reason);
        return {
          isError: true,
          content: [
            ...errorResult("insufficient_evidence").content,
            { type: "text", text: result.json },
          ],
          structuredContent: { ...result.evidence },
        };
      } catch {
        return errorResult(signal.aborted ? "cancelled" : "tool_failed");
      }
    },
  };
}
