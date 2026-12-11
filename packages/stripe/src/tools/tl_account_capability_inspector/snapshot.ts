// Offline comparison of supplied Accounts v1 capability observations only.
import { z } from "zod";
import { observationId, epochSeconds, pct, compare, snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "stripe_capability_requirement_transition_snapshot";
const basis = z.literal("supplied_same_account_capability_observations");
const requirementKeys = ["currentlyDue", "pastDue", "eventuallyDue", "pendingVerification"] as const;
const list = z.strictObject({
  state: z.enum(["complete", "partial", "unavailable"]),
  aliases: z.array(observationId).max(12),
}).superRefine((value, ctx) => {
  if (new Set(value.aliases).size !== value.aliases.length)
    ctx.addIssue({ code: "custom", message: "Duplicate requirement alias within one list" });
  if (value.state === "unavailable" && value.aliases.length !== 0)
    ctx.addIssue({ code: "custom", message: "Unavailable requirement lists must be empty" });
});
const requirements = z.strictObject({
  currentlyDue: list, pastDue: list, eventuallyDue: list, pendingVerification: list,
});
const deadline = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), timestamp: epochSeconds }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const observation = z.strictObject({
  requested: z.boolean().nullable(),
  status: z.enum(["active", "inactive", "pending", "unrequested", "unknown"]),
  deadline,
  requirements,
});
const capability = z.strictObject({ alias: observationId, baseline: observation, current: observation });
const selectionShape = {
  scopeAlias: observationId, basis, baselineAt: epochSeconds, currentAt: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
};
type Observation = z.infer<typeof observation>;
type Capability = z.infer<typeof capability>;
const memberships = (value: Observation) => requirementKeys.reduce((sum, key) => sum + value.requirements[key].aliases.length, 0);
function validateSelection(value: { baselineAt: number; currentAt: number; capabilities: Capability[] }, ctx: z.RefinementCtx) {
  if (value.baselineAt >= value.currentAt)
    ctx.addIssue({ code: "custom", message: "Baseline capture must precede current capture" });
  if (new Set(value.capabilities.map(row => row.alias)).size !== value.capabilities.length)
    ctx.addIssue({ code: "custom", message: "Duplicate capability alias" });
  if (value.capabilities.reduce((sum, row) => sum + memberships(row.baseline) + memberships(row.current), 0) > 48)
    ctx.addIssue({ code: "custom", message: "At most 48 observed requirement memberships across both captures" });
}
export const CapabilityRequirementTransitionInput = z.strictObject({
  ...selectionShape, capabilities: z.array(capability).max(6),
}).superRefine(validateSelection);

const rowCount = z.number().int().min(0).max(6);
const observationCount = z.number().int().min(0).max(12);
const pairCount = z.number().int().min(0).max(24);
const signedSeconds = z.number().int().min(-4_102_444_799).max(4_102_444_799);
const deadlineTiming = z.strictObject({
  relation: z.enum(["before_capture", "at_capture", "after_capture", "none", "unknown"]),
  secondsToDeadline: signedSeconds.nullable(),
});
const requirementChange = z.strictObject({
  comparable: z.boolean(),
  added: z.array(observationId).max(12).nullable(),
  removed: z.array(observationId).max(12).nullable(),
  observedIntersectionCount: z.number().int().min(0).max(12),
});
const capabilityFinding = capability.extend({
  statusComparison: z.enum(["changed", "unchanged", "baseline_unknown", "current_unknown", "both_unknown"]),
  requestedComparison: z.enum(["requested", "unrequested", "unchanged", "baseline_unknown", "current_unknown", "both_unknown"]),
  activeTransition: z.enum(["gained_active", "lost_active", "stayed_active", "neither_active", "unknown"]),
  baselineDeadline: deadlineTiming,
  currentDeadline: deadlineTiming,
  deadlineShiftSeconds: signedSeconds.nullable(),
  deadlineComparison: z.enum(["moved_earlier", "unchanged", "moved_later", "not_comparable"]),
  requirementChanges: z.strictObject({
    currentlyDue: requirementChange, pastDue: requirementChange,
    eventuallyDue: requirementChange, pendingVerification: requirementChange,
  }),
});
const countsSchema = z.strictObject({
  selectedCapabilities: rowCount,
  comparableStatusPairs: rowCount,
  changedStatusPairs: rowCount,
  comparableRequestPairs: rowCount,
  changedRequestPairs: rowCount,
  unknownStatuses: observationCount,
  unknownRequests: observationCount,
  activeGains: rowCount,
  activeLosses: rowCount,
  completeRequirementPairs: pairCount,
  incompleteRequirementPairs: pairCount,
  observedRequirementMemberships: z.number().int().min(0).max(48),
  knownDeadlines: observationCount,
  absentDeadlines: observationCount,
  unknownDeadlines: observationCount,
  comparableDeadlinePairs: rowCount,
  changedDeadlinePairs: rowCount,
});
export const CapabilityRequirementTransitionFindings = z.strictObject({
  ...selectionShape,
  capabilities: z.array(capabilityFinding).max(6),
  counts: countsSchema,
  statusPairCoverageFraction: z.number().min(0).max(1).nullable(),
  statusTransitionPercent: z.number().min(0).max(100).nullable(),
  hasIncompleteEvidence: z.boolean(),
}).superRefine(validateSelection);
type Findings = z.infer<typeof CapabilityRequirementTransitionFindings>;
type Finding = Findings["capabilities"][number];
type RequirementList = z.infer<typeof list>;

const sortedList = (value: RequirementList): RequirementList => ({ state: value.state, aliases: [...value.aliases].sort(compare) });
function normalized(value: Observation): Observation {
  return {
    requested: value.requested, status: value.status, deadline: { ...value.deadline },
    requirements: {
      currentlyDue: sortedList(value.requirements.currentlyDue),
      pastDue: sortedList(value.requirements.pastDue),
      eventuallyDue: sortedList(value.requirements.eventuallyDue),
      pendingVerification: sortedList(value.requirements.pendingVerification),
    },
  };
}
function compareLists(before: RequirementList, after: RequirementList): z.infer<typeof requirementChange> {
  const beforeSet = new Set(before.aliases), afterSet = new Set(after.aliases);
  const comparable = before.state === "complete" && after.state === "complete";
  return {
    comparable,
    added: comparable ? after.aliases.filter(alias => !beforeSet.has(alias)) : null,
    removed: comparable ? before.aliases.filter(alias => !afterSet.has(alias)) : null,
    observedIntersectionCount: before.aliases.filter(alias => afterSet.has(alias)).length,
  };
}
function timing(value: Observation["deadline"], capturedAt: number): z.infer<typeof deadlineTiming> {
  if (value.state !== "known") return { relation: value.state, secondsToDeadline: null };
  const secondsToDeadline = value.timestamp - capturedAt;
  return { relation: secondsToDeadline < 0 ? "before_capture" : secondsToDeadline > 0 ? "after_capture" : "at_capture", secondsToDeadline };
}
function compareCapability(row: Capability, baselineAt: number, currentAt: number): Finding {
  const baseline = normalized(row.baseline), current = normalized(row.current);
  const statusComparison: Finding["statusComparison"] = baseline.status === "unknown"
    ? current.status === "unknown" ? "both_unknown" : "baseline_unknown"
    : current.status === "unknown" ? "current_unknown"
      : baseline.status === current.status ? "unchanged" : "changed";
  const requestedComparison: Finding["requestedComparison"] = baseline.requested === null
    ? current.requested === null ? "both_unknown" : "baseline_unknown"
    : current.requested === null ? "current_unknown"
      : baseline.requested === current.requested ? "unchanged" : current.requested ? "requested" : "unrequested";
  const activeTransition: Finding["activeTransition"] = baseline.status === "unknown" || current.status === "unknown" ? "unknown"
    : baseline.status === "active" ? current.status === "active" ? "stayed_active" : "lost_active"
      : current.status === "active" ? "gained_active" : "neither_active";
  const deadlineShiftSeconds = baseline.deadline.state === "known" && current.deadline.state === "known"
    ? current.deadline.timestamp - baseline.deadline.timestamp : null;
  return {
    alias: row.alias, baseline, current, statusComparison, requestedComparison, activeTransition,
    baselineDeadline: timing(baseline.deadline, baselineAt), currentDeadline: timing(current.deadline, currentAt),
    deadlineShiftSeconds,
    deadlineComparison: deadlineShiftSeconds === null ? "not_comparable"
      : deadlineShiftSeconds < 0 ? "moved_earlier" : deadlineShiftSeconds > 0 ? "moved_later" : "unchanged",
    requirementChanges: {
      currentlyDue: compareLists(baseline.requirements.currentlyDue, current.requirements.currentlyDue),
      pastDue: compareLists(baseline.requirements.pastDue, current.requirements.pastDue),
      eventuallyDue: compareLists(baseline.requirements.eventuallyDue, current.requirements.eventuallyDue),
      pendingVerification: compareLists(baseline.requirements.pendingVerification, current.requirements.pendingVerification),
    },
  };
}

export function assessCapabilityRequirementTransition(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const input = CapabilityRequirementTransitionInput.parse(raw);
  const capabilities = input.capabilities.map(row => compareCapability(row, input.baselineAt, input.currentAt))
    .sort((a, b) => compare(a.alias, b.alias));
  const observations = capabilities.flatMap(row => [row.baseline, row.current]);
  const requirementPairs = capabilities.flatMap(row => requirementKeys.map(key => row.requirementChanges[key]));
  const counts = {
    selectedCapabilities: capabilities.length,
    comparableStatusPairs: capabilities.filter(row => row.statusComparison === "changed" || row.statusComparison === "unchanged").length,
    changedStatusPairs: capabilities.filter(row => row.statusComparison === "changed").length,
    comparableRequestPairs: capabilities.filter(row => row.baseline.requested !== null && row.current.requested !== null).length,
    changedRequestPairs: capabilities.filter(row => row.requestedComparison === "requested" || row.requestedComparison === "unrequested").length,
    unknownStatuses: observations.filter(value => value.status === "unknown").length,
    unknownRequests: observations.filter(value => value.requested === null).length,
    activeGains: capabilities.filter(row => row.activeTransition === "gained_active").length,
    activeLosses: capabilities.filter(row => row.activeTransition === "lost_active").length,
    completeRequirementPairs: requirementPairs.filter(value => value.comparable).length,
    incompleteRequirementPairs: requirementPairs.filter(value => !value.comparable).length,
    observedRequirementMemberships: observations.reduce((sum, value) => sum + memberships(value), 0),
    knownDeadlines: observations.filter(value => value.deadline.state === "known").length,
    absentDeadlines: observations.filter(value => value.deadline.state === "none").length,
    unknownDeadlines: observations.filter(value => value.deadline.state === "unknown").length,
    comparableDeadlinePairs: capabilities.filter(row => row.deadlineShiftSeconds !== null).length,
    changedDeadlinePairs: capabilities.filter(row => row.deadlineShiftSeconds !== null && row.deadlineShiftSeconds !== 0).length,
  };
  const hasIncompleteEvidence = input.selectionState === "partial" || counts.unknownStatuses > 0 || counts.unknownRequests > 0
    || counts.unknownDeadlines > 0 || counts.incompleteRequirementPairs > 0;
  const findings = CapabilityRequirementTransitionFindings.parse({
    scopeAlias: input.scopeAlias, basis: input.basis, baselineAt: input.baselineAt, currentAt: input.currentAt,
    selectionState: input.selectionState, capabilities, counts,
    statusPairCoverageFraction: counts.selectedCapabilities ? counts.comparableStatusPairs / counts.selectedCapabilities : null,
    statusTransitionPercent: counts.comparableStatusPairs ? pct(counts.changedStatusPairs, counts.comparableStatusPairs) : null,
    hasIncompleteEvidence,
  });
  if (findings.statusTransitionPercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = counts.comparableStatusPairs / counts.selectedCapabilities;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: input.scopeAlias, baseline_at: input.baselineAt, current_at: input.currentAt, source: "supplied same-account capability observations" },
    decision: {
      verdict: hasIncompleteEvidence ? "partial_capability_observations" : counts.changedStatusPairs ? "observed_capability_status_change" : "observed_capability_status_stability",
      headline: counts.changedStatusPairs + " / " + counts.comparableStatusPairs + " comparable supplied capability status pairs changed.",
      score: findings.statusTransitionPercent,
      score_semantics: "Changed / comparable known status pairs (%); descriptive change prevalence, not risk, readiness or payment availability.",
      confidence: coverage, counts,
      rationale: [
        "Statuses are compared independently of requested flags, requirement evidence and deadlines.",
        "Confidence is observed status-pair coverage, not statistical certainty; supplied completeness and provenance are unverified.",
      ],
    },
    sources: [{ source: "supplied_capability_observations", status: hasIncompleteEvidence ? "degraded" : "ok", records: capabilities.length }],
    degraded: hasIncompleteEvidence ? [{
      source: "supplied_capability_observations", code: "partial_data",
      reason: "Partial selection, unknown fields or noncomplete requirement lists.",
      impact: "Findings retain available evidence; no extrapolation.", confidence_penalty: 1 - coverage,
    }] : [],
    affected: capabilities.filter(row => row.statusComparison === "changed").map(row => row.alias),
    impact: "Descriptive supplied observations only; account availability, requirement ownership and payment causation are not assessed.",
    skillPath: "packages/stripe/src/tools/tl_account_capability_inspector/MIGRATION.md",
    rules: [
      "Compare only supplied same-account aliases and capture times.",
      "Requirement deltas require two complete lists; categories may overlap.",
      "Deadline arithmetic does not establish restriction, ownership or causation.",
    ],
    findings,
  }, now);
}
