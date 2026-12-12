// Pure comparison of separately supplied same-team access-group assignments.
// No Vercel client, identity enrichment, permission hierarchy or write operation.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_access_group_assignment_comparison_snapshot";
const assignment = z.strictObject({ alias: observationId, roleAlias: observationId.nullable() });
const collection = z.strictObject({ state: sourceState, records: z.array(assignment).max(8) });
const group = z.strictObject({ members: collection, projects: collection });
const inputShape = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_same_team_access_group_assignments"),
  sourceGroupAlias: observationId,
  targetGroupAlias: observationId,
  source: group,
  target: group,
};

export const AccessGroupAssignmentComparisonInput = z.strictObject(inputShape).superRefine((s, ctx) => {
  if (s.sourceGroupAlias === s.targetGroupAlias) {
    ctx.addIssue({ code: "custom", message: "Source and target groups must be distinct" });
  }
  for (const side of ["source", "target"] as const) {
    for (const kind of ["members", "projects"] as const) {
      const part = s[side][kind];
      if (new Set(part.records.map(r => r.alias)).size !== part.records.length) {
        ctx.addIssue({ code: "custom", path: [side, kind, "records"], message: "Duplicate assignment alias" });
      }
      if (part.state === "unavailable" && part.records.length > 0) {
        ctx.addIssue({ code: "custom", path: [side, kind], message: "Unavailable collection cannot contain observations" });
      }
    }
  }
});
export type AccessGroupAssignmentComparisonInputValue = z.infer<typeof AccessGroupAssignmentComparisonInput>;

const comparison = z.strictObject({
  alias: observationId,
  sourcePresence: z.enum(["present", "absent", "unknown"]),
  targetPresence: z.enum(["present", "absent", "unknown"]),
  sourceRoleAlias: observationId.nullable(),
  targetRoleAlias: observationId.nullable(),
  relation: z.enum(["same_role", "different_role", "source_only", "target_only", "inconclusive"]),
  reason: z.enum(["known_role_labels", "absent_from_complete_target", "absent_from_complete_source", "missing_membership_observation", "unknown_role_label"]),
});
const n = z.number().int().min(0).max(32);
const findingsShape = z.strictObject({
  ...inputShape,
  comparisons: z.strictObject({ members: z.array(comparison).max(16), projects: z.array(comparison).max(16) }),
  counts: z.strictObject({
    memberRows: n, projectRows: n, observedRows: n, comparable: n,
    sameRole: n, differentRole: n, sourceOnly: n, targetOnly: n, inconclusive: n,
  }),
  differenceSharePercent: z.number().min(0).max(100).nullable(),
  comparisonFraction: z.number().min(0).max(1).nullable(),
});
type Findings = z.infer<typeof findingsShape>;
type Comparison = z.infer<typeof comparison>;
type Collection = z.infer<typeof collection>;

function sortedCollection(part: Collection): Collection {
  return { state: part.state, records: [...part.records].sort((a, b) => compare(a.alias, b.alias)) };
}

function compareCollections(source: Collection, target: Collection): Comparison[] {
  const sourceByAlias = new Map(source.records.map(r => [r.alias, r]));
  const targetByAlias = new Map(target.records.map(r => [r.alias, r]));
  const aliases = [...new Set([...sourceByAlias.keys(), ...targetByAlias.keys()])].sort(compare);
  return aliases.map(alias => {
    const left = sourceByAlias.get(alias);
    const right = targetByAlias.get(alias);
    const sourcePresence = left ? "present" : source.state === "complete" ? "absent" : "unknown";
    const targetPresence = right ? "present" : target.state === "complete" ? "absent" : "unknown";
    const sourceRoleAlias = left?.roleAlias ?? null;
    const targetRoleAlias = right?.roleAlias ?? null;
    let relation: Comparison["relation"] = "inconclusive";
    let reason: Comparison["reason"] = "missing_membership_observation";
    if (sourcePresence === "present" && targetPresence === "absent") {
      relation = "source_only";
      reason = "absent_from_complete_target";
    } else if (sourcePresence === "absent" && targetPresence === "present") {
      relation = "target_only";
      reason = "absent_from_complete_source";
    } else if (sourcePresence === "present" && targetPresence === "present") {
      if (sourceRoleAlias === null || targetRoleAlias === null) {
        reason = "unknown_role_label";
      } else {
        relation = sourceRoleAlias === targetRoleAlias ? "same_role" : "different_role";
        reason = "known_role_labels";
      }
    }
    return { alias, sourcePresence, targetPresence, sourceRoleAlias, targetRoleAlias, relation, reason };
  });
}

function derive(s: AccessGroupAssignmentComparisonInputValue): Findings {
  const source = { members: sortedCollection(s.source.members), projects: sortedCollection(s.source.projects) };
  const target = { members: sortedCollection(s.target.members), projects: sortedCollection(s.target.projects) };
  const comparisons = {
    members: compareCollections(source.members, target.members),
    projects: compareCollections(source.projects, target.projects),
  };
  const rows = [...comparisons.members, ...comparisons.projects];
  const count = (relation: Comparison["relation"]) => rows.filter(r => r.relation === relation).length;
  const sameRole = count("same_role");
  const differentRole = count("different_role");
  const sourceOnly = count("source_only");
  const targetOnly = count("target_only");
  const inconclusive = count("inconclusive");
  const comparable = rows.length - inconclusive;
  return {
    ...s, source, target, comparisons,
    counts: {
      memberRows: comparisons.members.length, projectRows: comparisons.projects.length,
      observedRows: rows.length, comparable, sameRole, differentRole, sourceOnly, targetOnly, inconclusive,
    },
    differenceSharePercent: comparable ? pct(differentRole + sourceOnly + targetOnly, comparable) : null,
    comparisonFraction: rows.length ? comparable / rows.length : null,
  };
}

export const AccessGroupAssignmentComparisonFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = AccessGroupAssignmentComparisonInput.safeParse({
    scopeAlias: f.scopeAlias, capturedAt: f.capturedAt, basis: f.basis,
    sourceGroupAlias: f.sourceGroupAlias, targetGroupAlias: f.targetGroupAlias,
    source: f.source, target: f.target,
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain sorted observations and their exact comparison witnesses, counts and ratios" });
  }
});

export function assessAccessGroupAssignmentComparison(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const input = AccessGroupAssignmentComparisonInput.parse(raw);
  const findings = AccessGroupAssignmentComparisonFindings.parse(derive(input));
  if (findings.differenceSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const { counts } = findings;
  const coverage = findings.comparisonFraction!;
  const differenceCount = counts.differentRole + counts.sourceOnly + counts.targetOnly;
  const collections = [
    ["source_members", input.source.members], ["source_projects", input.source.projects],
    ["target_members", input.target.members], ["target_projects", input.target.projects],
  ] as const;
  const partial = collections.some(([, part]) => part.state !== "complete") || counts.inconclusive > 0;
  const affected = (["members", "projects"] as const).flatMap(kind => findings.comparisons[kind]
    .filter(r => r.relation !== "same_role" && r.relation !== "inconclusive")
    .map(r => `${kind}:${r.alias}`));
  return snapshotReport({
    tool: TOOL,
    scope: {
      scope: input.scopeAlias, captured_at: input.capturedAt,
      source_group: input.sourceGroupAlias, target_group: input.targetGroupAlias,
      source: "supplied same-team access-group assignment snapshots",
    },
    decision: {
      verdict: partial ? "partial_group_assignment_comparison" : differenceCount ? "observed_group_assignment_differences" : "observed_group_assignments_match",
      headline: `${differenceCount} / ${counts.comparable} comparable supplied member and project assignments differ between the groups.`,
      score: findings.differenceSharePercent,
      score_semantics: "Different-role, source-only and target-only assignments / comparable observed union assignments (%), counting each member and project once in its own kind; not migration readiness, effective access or risk probability.",
      confidence: coverage,
      counts,
      rationale: [
        "A missing alias is absent only from a declared complete collection. Known pairs remain comparable in partial collections; unknown roles are never equal merely because both are null.",
        "Confidence is the comparable fraction of observed union rows; it does not estimate coverage of unobserved membership or project assignments.",
      ],
    },
    sources: collections.map(([source, part]) => ({ source, status: part.state === "complete" ? "ok" : "degraded", records: part.records.length })),
    degraded: partial ? [{
      source: "supplied_group_assignments", code: "partial_data",
      reason: "One or more collections or observed role comparisons are incomplete.",
      impact: "Unknown comparisons remain in evidence and are excluded from the score. No inference about missing assignments outside the supplied union.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected,
    impact: "Aliases identify observed assignment differences only. Role equality is an exact supplied-label comparison; no role hierarchy, effective access, inheritance, migration completeness, exposure or operational effect is established.",
    skillPath: "packages/vercel/src/tools/tl_access_group_restructure_audit/MIGRATION.md",
    rules: [
      "Supply anonymized source and target group observations for one team and capture point, with stable member, project and role aliases across the two groups.",
      "Complete means exhaustive for the declared group and assignment kind, including all pages. Partial and unavailable collections never prove absence.",
      "Source-only and target-only rows are symmetric set differences, not instructions to migrate or remove assignments. A known absence remains comparable even when the present row has an unknown role.",
      "No user names, emails, real team/project IDs, credentials, API access, permission hierarchy or mutations. Alias syntax alone cannot verify anonymization or provenance.",
    ],
    findings,
  }, now);
}
