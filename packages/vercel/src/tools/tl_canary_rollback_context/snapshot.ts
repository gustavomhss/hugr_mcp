// Pure reconciliation of supplied release-target references and deployment lookups.
// Reported lifecycle, traffic and timestamps are independent metadata, not routing or health proof.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_release_target_reference_snapshot";
const reference = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const traffic = z.number().min(0).max(100).nullable();
const stage = z.strictObject({
  alias: observationId, target: reference, trafficPercent: traffic,
  status: z.enum(["pending", "active", "complete", "other", "unknown"]),
});
const aliasObservation = z.strictObject({ alias: observationId, target: reference, createdAt: epochSeconds.nullable() });
const deployment = z.strictObject({
  requestedAlias: observationId,
  outcome: z.enum(["found", "confirmed_absent", "unknown"]),
  returnedAlias: observationId.nullable(),
  status: z.enum(["ready", "building", "error", "other", "unknown"]),
  createdAt: epochSeconds.nullable(),
});
const context = {
  scopeAlias: observationId, projectAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_release_target_references"),
  releaseEnabled: z.boolean().nullable(), releaseUpdatedAt: epochSeconds.nullable(), currentStage: reference,
};

export const ReleaseTargetReferenceInput = z.strictObject({
  ...context,
  stages: z.strictObject({ state: sourceState, records: z.array(stage).max(6) }),
  aliases: z.strictObject({ state: sourceState, records: z.array(aliasObservation).max(6) }),
  deployments: z.strictObject({ state: sourceState, records: z.array(deployment).max(12) }),
}).superRefine((s, ctx) => {
  for (const [family, state, keys] of [
    ["stages", s.stages.state, s.stages.records.map(r => r.alias)],
    ["aliases", s.aliases.state, s.aliases.records.map(r => r.alias)],
    ["deployments", s.deployments.state, s.deployments.records.map(r => r.requestedAlias)],
  ] as const) {
    if (state === "unavailable" && keys.length > 0) {
      ctx.addIssue({ code: "custom", path: [family], message: "Unavailable collection cannot carry observations" });
    }
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({ code: "custom", path: [family], message: "Duplicate identity within source namespace" });
    }
  }
  s.deployments.records.forEach((r, i) => {
    if (r.outcome === "found" ? r.returnedAlias === null
      : r.returnedAlias !== null || r.status !== "unknown" || r.createdAt !== null) {
      ctx.addIssue({ code: "custom", path: ["deployments", "records", i], message: "Deployment lookup outcome and returned metadata are inconsistent" });
    }
  });
});
type Input = z.infer<typeof ReleaseTargetReferenceInput>;

const familyIndex = z.number().int().min(0).max(5);
const lookupIndex = z.number().int().min(0).max(11);
const familyCount = z.number().int().min(0).max(6);
const totalCount = z.number().int().min(0).max(12);
const resolutionFields = {
  deploymentIndex: lookupIndex.nullable(),
  classification: z.enum(["supported", "gap_or_mismatch", "unknown"]),
  reason: z.enum([
    "identity_matched", "identity_mismatch", "deployment_confirmed_absent", "reference_absent",
    "reference_unknown", "lookup_unknown", "lookup_not_supplied", "source_unavailable",
  ]),
};
const resolution = z.strictObject(resolutionFields);
type Resolution = z.infer<typeof resolution>;
const currentStageResolution = z.strictObject({
  stageIndex: familyIndex.nullable(),
  classification: z.enum([
    "stage_observed", "reference_absent", "reference_unknown", "not_in_supplied_configuration",
    "observation_not_supplied", "source_unavailable",
  ]),
  trafficPercent: traffic,
});
const findingsShape = z.strictObject({
  ...context,
  stages: z.strictObject({ state: sourceState, records: z.array(stage.extend(resolutionFields)).max(6) }),
  aliases: z.strictObject({ state: sourceState, records: z.array(aliasObservation.extend(resolutionFields)).max(6) }),
  deployments: z.strictObject({ state: sourceState, records: z.array(deployment.extend({
    stageIndexes: z.array(familyIndex).max(6), aliasIndexes: z.array(familyIndex).max(6),
  })).max(12) }),
  currentStageResolution,
  counts: z.strictObject({
    selectedStageReferences: familyCount, supportedStageReferences: familyCount,
    gapOrMismatchStageReferences: familyCount, unknownStageReferences: familyCount, determinateStageReferences: familyCount,
    selectedAliasReferences: familyCount, supportedAliasReferences: familyCount,
    gapOrMismatchAliasReferences: familyCount, unknownAliasReferences: familyCount, determinateAliasReferences: familyCount,
    selectedReferences: totalCount, supportedReferences: totalCount, gapOrMismatchReferences: totalCount,
    unknownReferences: totalCount, determinateReferences: totalCount,
    suppliedDeployments: totalCount, usedDeployments: totalCount, unusedDeployments: totalCount,
  }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), referenceResolutionFraction: z.number().min(0).max(1).nullable() }),
  gapOrMismatchSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof findingsShape>;

function quality(f: Findings) {
  return {
    release: f.releaseEnabled !== null && f.releaseUpdatedAt !== null
      && (f.currentStageResolution.classification === "stage_observed" || f.currentStageResolution.classification === "reference_absent"),
    stages: f.stages.state === "complete" && f.stages.records.every(r => r.trafficPercent !== null && r.status !== "unknown" && r.classification !== "unknown"),
    aliases: f.aliases.state === "complete" && f.aliases.records.every(r => r.createdAt !== null && r.classification !== "unknown"),
    deployments: f.deployments.state === "complete"
      && f.deployments.records.every(r => r.outcome !== "unknown" && (r.outcome !== "found" || (r.status !== "unknown" && r.createdAt !== null)))
      && [...f.stages.records, ...f.aliases.records].every(r => r.reason !== "lookup_not_supplied"),
  };
}

function derive(s: Input): Findings {
  const stages = [...s.stages.records].sort((a, b) => compare(a.alias, b.alias));
  const aliases = [...s.aliases.records].sort((a, b) => compare(a.alias, b.alias));
  const deployments = [...s.deployments.records].sort((a, b) => compare(a.requestedAlias, b.requestedAlias));
  const deploymentIndexes = new Map(deployments.map((r, i) => [r.requestedAlias, i]));
  const resolve = (target: z.infer<typeof reference>): Resolution => {
    if (target.state === "none") return { deploymentIndex: null, classification: "gap_or_mismatch", reason: "reference_absent" };
    if (target.state === "unknown") return { deploymentIndex: null, classification: "unknown", reason: "reference_unknown" };
    const deploymentIndex = deploymentIndexes.get(target.alias) ?? null;
    if (deploymentIndex === null) return {
      deploymentIndex, classification: "unknown",
      reason: s.deployments.state === "unavailable" ? "source_unavailable" : "lookup_not_supplied",
    };
    const d = deployments[deploymentIndex]!;
    if (d.outcome === "unknown") return { deploymentIndex, classification: "unknown", reason: "lookup_unknown" };
    if (d.outcome === "confirmed_absent") return { deploymentIndex, classification: "gap_or_mismatch", reason: "deployment_confirmed_absent" };
    return d.returnedAlias === target.alias
      ? { deploymentIndex, classification: "supported", reason: "identity_matched" }
      : { deploymentIndex, classification: "gap_or_mismatch", reason: "identity_mismatch" };
  };
  const stageRows = stages.map(r => ({ ...r, ...resolve(r.target) }));
  const aliasRows = aliases.map(r => ({ ...r, ...resolve(r.target) }));
  const deploymentRows = deployments.map((r, i) => ({
    ...r,
    stageIndexes: stageRows.flatMap((row, j) => row.deploymentIndex === i ? [j] : []),
    aliasIndexes: aliasRows.flatMap((row, j) => row.deploymentIndex === i ? [j] : []),
  }));
  let current: z.infer<typeof currentStageResolution>;
  if (s.currentStage.state !== "known") {
    current = { stageIndex: null, classification: s.currentStage.state === "none" ? "reference_absent" : "reference_unknown", trafficPercent: null };
  } else {
    const currentAlias = s.currentStage.alias;
    const i = stages.findIndex(r => r.alias === currentAlias);
    current = i >= 0 ? { stageIndex: i, classification: "stage_observed", trafficPercent: stages[i]!.trafficPercent }
      : { stageIndex: null, classification: s.stages.state === "complete" ? "not_in_supplied_configuration"
        : s.stages.state === "unavailable" ? "source_unavailable" : "observation_not_supplied", trafficPercent: null };
  }
  const supportedStageReferences = stageRows.filter(r => r.classification === "supported").length;
  const gapOrMismatchStageReferences = stageRows.filter(r => r.classification === "gap_or_mismatch").length;
  const determinateStageReferences = supportedStageReferences + gapOrMismatchStageReferences;
  const supportedAliasReferences = aliasRows.filter(r => r.classification === "supported").length;
  const gapOrMismatchAliasReferences = aliasRows.filter(r => r.classification === "gap_or_mismatch").length;
  const determinateAliasReferences = supportedAliasReferences + gapOrMismatchAliasReferences;
  const selectedReferences = stageRows.length + aliasRows.length;
  const determinateReferences = determinateStageReferences + determinateAliasReferences;
  const gapOrMismatchReferences = gapOrMismatchStageReferences + gapOrMismatchAliasReferences;
  const usedDeployments = deploymentRows.filter(r => r.stageIndexes.length > 0 || r.aliasIndexes.length > 0).length;
  const f: Findings = {
    scopeAlias: s.scopeAlias, projectAlias: s.projectAlias, capturedAt: s.capturedAt, basis: s.basis,
    releaseEnabled: s.releaseEnabled, releaseUpdatedAt: s.releaseUpdatedAt, currentStage: s.currentStage,
    stages: { state: s.stages.state, records: stageRows }, aliases: { state: s.aliases.state, records: aliasRows },
    deployments: { state: s.deployments.state, records: deploymentRows }, currentStageResolution: current,
    counts: {
      selectedStageReferences: stageRows.length, supportedStageReferences, gapOrMismatchStageReferences,
      unknownStageReferences: stageRows.length - determinateStageReferences, determinateStageReferences,
      selectedAliasReferences: aliasRows.length, supportedAliasReferences, gapOrMismatchAliasReferences,
      unknownAliasReferences: aliasRows.length - determinateAliasReferences, determinateAliasReferences,
      selectedReferences, supportedReferences: supportedStageReferences + supportedAliasReferences,
      gapOrMismatchReferences, unknownReferences: selectedReferences - determinateReferences, determinateReferences,
      suppliedDeployments: deployments.length, usedDeployments, unusedDeployments: deployments.length - usedDeployments,
    },
    coverage: { state: "complete", referenceResolutionFraction: selectedReferences ? determinateReferences / selectedReferences : null },
    gapOrMismatchSharePercent: determinateReferences ? pct(gapOrMismatchReferences, determinateReferences) : null,
  };
  f.coverage.state = Object.values(quality(f)).every(Boolean) ? "complete" : "partial";
  return f;
}

export const ReleaseTargetReferenceFindings = findingsShape.superRefine((f, ctx) => {
  const { stages, aliases, deployments, currentStageResolution: _current, counts: _counts, coverage: _coverage, gapOrMismatchSharePercent: _share, ...base } = f;
  const parsed = ReleaseTargetReferenceInput.safeParse({
    ...base,
    stages: { state: stages.state, records: stages.records.map(({ deploymentIndex: _index, classification: _classification, reason: _reason, ...r }) => r) },
    aliases: { state: aliases.state, records: aliases.records.map(({ deploymentIndex: _index, classification: _classification, reason: _reason, ...r }) => r) },
    deployments: { state: deployments.state, records: deployments.records.map(({ stageIndexes: _stages, aliasIndexes: _aliases, ...r }) => r) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain sorted observations and exact reference resolutions, witnesses, counts, quality and share" });
  }
});

export function assessReleaseTargetReference(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = ReleaseTargetReferenceInput.parse(raw);
  const findings = ReleaseTargetReferenceFindings.parse(derive(s));
  if (findings.gapOrMismatchSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.coverage.referenceResolutionFraction!;
  const partial = findings.coverage.state === "partial";
  const complete = quality(findings);
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, project: s.projectAlias, captured_at: s.capturedAt, source: "supplied normalized release-target references" },
    decision: {
      verdict: partial ? "partial_release_target_references" : findings.counts.gapOrMismatchReferences ? "release_target_reference_gaps" : "supported_release_target_references",
      headline: findings.counts.gapOrMismatchReferences + " / " + findings.counts.determinateReferences + " determinate stage and alias references have an explicit absent target, confirmed-absent deployment or returned-identity mismatch.",
      score: findings.gapOrMismatchSharePercent,
      score_semantics: "Gap/mismatch references / determinate selected stage plus alias references (%). Descriptive identity-reference evidence only; not production routing, stability, deployment health, traffic share or rollback readiness.",
      confidence: coverage, counts: findings.counts,
      rationale: [
        "Confidence is determinate target references / all supplied stage and alias rows. Each row counts once; shared deployment targets and current-stage resolution do not change that denominator.",
        "A known target joins by requestedAlias. A different returnedAlias is retained as an identity mismatch. An omitted or unknown lookup cannot establish absence, even when the supplied deployment collection is complete.",
        "Release flags, current stage, traffic, statuses and timestamps are independent observations. Stage traffic values are never summed as a simultaneous partition, and an unresolved current stage never acquires zero traffic.",
      ],
    },
    sources: [
      { source: "supplied_release_metadata", status: complete.release ? "ok" : "degraded", records: 1 },
      { source: "supplied_stage_references", status: complete.stages ? "ok" : "degraded", records: s.stages.records.length },
      { source: "supplied_alias_references", status: complete.aliases ? "ok" : "degraded", records: s.aliases.records.length },
      { source: "supplied_deployment_lookups", status: complete.deployments ? "ok" : "degraded", records: s.deployments.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_release_target_references", code: "partial_data",
      reason: "Incomplete collections, unresolved references or unknown independent metadata remain visible, including unused lookup observations.",
      impact: "Only determinate supplied target references enter the share. Metadata degradation and current-stage uncertainty may remain with full target-reference coverage.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Reference observations only. No production alias, stable deployment, actual traffic routing, application health, customer impact, rollback target or operational action is established.",
    skillPath: "packages/vercel/src/tools/tl_canary_rollback_context/MIGRATION.md",
    rules: [
      "Supply at most 6 stage references, 6 alias references and 12 deployment lookup observations. Complete describes the supplied selection; unavailable collections must be empty. Release metadata remains independent of the stage collection.",
      "Known, none and unknown references are distinct. Found lookups require a returned identity; confirmed-absent/unknown lookups cannot carry returned identity or deployment metadata. Identity support does not imply status or health.",
      "Current-stage lookup is separate from target scoring. Missing from a complete supplied configuration differs from a partial omission or unavailable source. Only an observed matching stage supplies current traffic, including an explicitly known zero.",
      "Retain all rows and reverse witnesses. Unknown metadata on unused found deployments degrades evidence quality; mandatory null/unknown placeholders on confirmed-absent lookups are not additional metadata defects.",
      "Use non-sensitive aliases and normalized observations only: no raw provider identifiers, domains, URLs, commit details, user data, payloads, credentials or commands. Alias syntax does not verify anonymization or provenance.",
      "No provider calls, account discovery, file access, persistence, deployment, alias reassignment, traffic change or rollback is performed. Timestamps do not certify freshness, chronology or causality.",
    ], findings,
  }, now);
}
