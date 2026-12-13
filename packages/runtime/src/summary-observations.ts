// Only allowlisted counts and fixed qualifications leave the validated
// findings. Never copy aliases, provider text or entire rows into a summary.
import { z } from "zod";

const total = z.number().int().min(0).max(24_000_000_000);
const n = z.number().int().min(0).max(24);
const coverage = { selected: n, comparable: n };
const selectionState = z.enum(["complete", "partial"]);
const contracts = new Map<string, { schema: z.ZodType; limitation: string }>([
  ["sentry_release_issue_delta_snapshot", {
    schema: z.object({
      selectionState,
      counts: z.object({ ...coverage, incomplete: n, positive: n, negative: n, balanced: n }),
      totals: z.object({
        newIssues: total, resolvedIssues: total, positiveDelta: total, negativeMagnitude: total,
        netDelta: z.number().int().min(-24_000_000_000).max(24_000_000_000),
      }),
    }),
    limitation: "Totals cover comparable cohorts only. Counts can overlap and cannot establish release causation or backlog movement.",
  }],
  ["pd_grouping_observation_snapshot", {
    schema: z.object({ selectionState, counts: z.object({
      ...coverage, empty: n, incomplete: n, alerts: total, groups: total,
    }) }),
    limitation: "Observed group counts cannot identify the configured grouping strategy.",
  }],
  ["vercel_check_duration_snapshot", {
    schema: z.object({ selectionState, counts: z.object({
      ...coverage, withinBudget: n, overBudget: n, running: n, notStarted: n, unknown: n,
    }) }),
    limitation: "Duration budgets do not establish check success or permission to deploy.",
  }],
  ["stripe_issuing_evidence_chain_snapshot", {
    schema: z.object({ counts: z.object({
      selectedDisputes: n, determinableChains: n, supportedChains: n, gapOrMismatchChains: n, unknownChains: n,
    }) }),
    limitation: "Only determinable references enter the share. Links cannot establish dispute merit.",
  }],
  ["aws_rds_cost_review_snapshot", {
    schema: z.object({ counts: z.object({
      selected: n, observed: n, assessable: n, flaggedAssessable: n, flaggedObserved: n,
    }) }),
    limitation: "The share covers assessable configurations only. Flags do not establish savings.",
  }],
]);

export function summaryObservations(tool: string, findings: unknown) {
  const contract = contracts.get(tool);
  if (!contract) return undefined;
  const parsed = contract.schema.safeParse(findings);
  // A changed contract must preserve the complete JSON fallback until reviewed.
  return parsed.success ? { observations: parsed.data, limitation: contract.limitation } : null;
}
