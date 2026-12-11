// Reconcile supplied interface relationship expectations; no provider access.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_ec2_interface_relationship_snapshot";
const basis = z.literal("supplied_selected_interface_relationship_expectations");
const selectionState = z.enum(["complete", "partial"]);
const dimension = z.enum(["vpc", "subnet", "attached_instance"]);
const relation = z.enum(["same", "different"]);
const interfaceRow = z.strictObject({
  alias: observationId,
  vpcAlias: observationId.nullable(),
  subnetAlias: observationId.nullable(),
  attachmentState: z.enum(["attached", "detached", "unknown"]),
  instanceAlias: observationId.nullable(),
});
const checkRow = z.strictObject({
  alias: observationId, leftAlias: observationId, rightAlias: observationId,
  dimension, expectedRelation: relation,
});
const input = z.strictObject({
  scopeAlias: observationId, capturedAt: epochSeconds, basis, selectionState,
  interfacesState: sourceState,
  interfaces: z.array(interfaceRow).max(16),
  checks: z.array(checkRow).max(24),
});
type Input = z.infer<typeof input>;
type Interface = z.infer<typeof interfaceRow>;
type Check = z.infer<typeof checkRow>;

function validateCollections(value: Pick<Input, "interfaces" | "checks" | "interfacesState">, ctx: z.RefinementCtx): void {
  for (const key of ["interfaces", "checks"] as const) {
    if (new Set(value[key].map(row => row.alias)).size !== value[key].length) {
      ctx.addIssue({ code: "custom", path: [key], message: `Duplicate ${key} alias` });
    }
  }
  if (value.interfacesState === "unavailable" && value.interfaces.length !== 0) {
    ctx.addIssue({ code: "custom", path: ["interfaces"], message: "An unavailable collection must contain no interface observations" });
  }
  value.interfaces.forEach((row, index) => {
    if ((row.attachmentState === "attached") !== (row.instanceAlias !== null)) {
      ctx.addIssue({ code: "custom", path: ["interfaces", index, "instanceAlias"], message: "An attached observation requires an instance alias; detached and unknown require null" });
    }
  });
  const seen = new Set<string>();
  value.checks.forEach((row, index) => {
    if (row.leftAlias === row.rightAlias) {
      ctx.addIssue({ code: "custom", path: ["checks", index], message: "Select two distinct interface aliases" });
    }
    const pair = [row.leftAlias, row.rightAlias].sort(compare);
    const key = `${row.dimension}:${pair[0]}:${pair[1]}`;
    if (seen.has(key)) {
      ctx.addIssue({ code: "custom", path: ["checks", index], message: "Duplicate undirected pair and dimension" });
    }
    seen.add(key);
  });
}

export const InterfaceRelationshipInput = input.superRefine(validateCollections);
const observation = z.enum(["supplied", "not_in_complete_snapshot", "not_supplied"]);
const checkFinding = checkRow.extend({
  leftObservation: observation, rightObservation: observation,
  observedRelation: z.enum(["same", "different", "unknown", "not_applicable"]),
  classification: z.enum(["matches_expectation", "differs_from_expectation", "inconclusive", "not_applicable"]),
  reason: z.enum(["known_alias_comparison", "missing_interface_observation", "missing_relation_attribute", "known_detached_endpoint"]),
});
type CheckFinding = z.infer<typeof checkFinding>;
const checkCount = z.number().int().min(0).max(24);
const findingsObject = z.strictObject({
  scopeAlias: observationId, capturedAt: epochSeconds, basis, selectionState,
  interfacesState: sourceState,
  interfaces: z.array(interfaceRow).max(16),
  checks: z.array(checkFinding).max(24),
  counts: z.strictObject({
    selectedInterfaces: z.number().int().min(0).max(16), selectedChecks: checkCount,
    matched: checkCount, mismatched: checkCount, inconclusive: checkCount,
    notApplicable: checkCount, comparable: checkCount,
  }),
  mismatchSharePercent: z.number().min(0).max(100).nullable(),
  comparisonFraction: z.number().min(0).max(1).nullable(),
});
export type InterfaceRelationshipFindingsValue = z.infer<typeof findingsObject>;
export type InterfaceRelationshipInputValue = z.infer<typeof input>;

function assessCheck(value: Check, rows: Map<string, Interface>, state: Input["interfacesState"]): CheckFinding {
  const left = rows.get(value.leftAlias);
  const right = rows.get(value.rightAlias);
  const absent = state === "complete" ? "not_in_complete_snapshot" as const : "not_supplied" as const;
  const observations = {
    leftObservation: left ? "supplied" as const : absent,
    rightObservation: right ? "supplied" as const : absent,
  };
  // One known detached endpoint already establishes that a comparison of two
  // attached instance identities is not applicable, even if the other is absent.
  if (value.dimension === "attached_instance" && (left?.attachmentState === "detached" || right?.attachmentState === "detached")) {
    return { ...value, ...observations, observedRelation: "not_applicable", classification: "not_applicable", reason: "known_detached_endpoint" };
  }
  if (!left || !right) {
    return { ...value, ...observations, observedRelation: "unknown", classification: "inconclusive", reason: "missing_interface_observation" };
  }
  const key = value.dimension === "vpc" ? "vpcAlias" : value.dimension === "subnet" ? "subnetAlias" : "instanceAlias";
  const leftValue = left[key];
  const rightValue = right[key];
  if (leftValue === null || rightValue === null) {
    return { ...value, ...observations, observedRelation: "unknown", classification: "inconclusive", reason: "missing_relation_attribute" };
  }
  const observedRelation = leftValue === rightValue ? "same" as const : "different" as const;
  return {
    ...value, ...observations, observedRelation,
    classification: observedRelation === value.expectedRelation ? "matches_expectation" : "differs_from_expectation",
    reason: "known_alias_comparison",
  };
}

function countChecks(checks: CheckFinding[], selectedInterfaces: number): InterfaceRelationshipFindingsValue["counts"] {
  const count = (classification: CheckFinding["classification"]) => checks.filter(row => row.classification === classification).length;
  const matched = count("matches_expectation");
  const mismatched = count("differs_from_expectation");
  return {
    selectedInterfaces, selectedChecks: checks.length, matched, mismatched,
    inconclusive: count("inconclusive"), notApplicable: count("not_applicable"), comparable: matched + mismatched,
  };
}

export const InterfaceRelationshipFindings = findingsObject.superRefine((value, ctx) => {
  validateCollections(value, ctx);
  for (const key of ["interfaces", "checks"] as const) {
    const aliases = value[key].map(row => row.alias);
    const sorted = [...aliases].sort(compare);
    if (aliases.some((alias, index) => alias !== sorted[index])) {
      ctx.addIssue({ code: "custom", path: [key], message: "Findings must use deterministic alias order" });
    }
  }
  const rows = new Map(value.interfaces.map(row => [row.alias, row]));
  value.checks.forEach((row, index) => {
    const expected = assessCheck(row, rows, value.interfacesState);
    for (const key of ["leftObservation", "rightObservation", "observedRelation", "classification", "reason"] as const) {
      if (row[key] !== expected[key]) {
        ctx.addIssue({ code: "custom", path: ["checks", index, key], message: "Derived check must match the supplied observations" });
      }
    }
  });
  const counts = countChecks(value.checks, value.interfaces.length);
  for (const key of Object.keys(counts) as Array<keyof typeof counts>) {
    if (value.counts[key] !== counts[key]) ctx.addIssue({ code: "custom", path: ["counts", key], message: "Count does not reconcile with the findings" });
  }
  const share = counts.comparable ? pct(counts.mismatched, counts.comparable) : null;
  const fraction = counts.selectedChecks ? counts.comparable / counts.selectedChecks : null;
  if (value.mismatchSharePercent !== share) ctx.addIssue({ code: "custom", path: ["mismatchSharePercent"], message: "Mismatch share must use comparable checks" });
  if (value.comparisonFraction !== fraction) ctx.addIssue({ code: "custom", path: ["comparisonFraction"], message: "Comparison fraction must use all selected checks" });
});

export function assessInterfaceRelationship(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<InterfaceRelationshipFindingsValue> {
  const supplied = InterfaceRelationshipInput.parse(raw);
  const interfaces = [...supplied.interfaces].sort((a, b) => compare(a.alias, b.alias));
  const rows = new Map(interfaces.map(row => [row.alias, row]));
  const checks = [...supplied.checks].sort((a, b) => compare(a.alias, b.alias))
    .map(row => assessCheck(row, rows, supplied.interfacesState));
  const counts = countChecks(checks, interfaces.length);
  const findings = InterfaceRelationshipFindings.parse({
    ...supplied, interfaces, checks, counts,
    mismatchSharePercent: counts.comparable ? pct(counts.mismatched, counts.comparable) : null,
    comparisonFraction: counts.selectedChecks ? counts.comparable / counts.selectedChecks : null,
  });
  if (findings.mismatchSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const partial = supplied.selectionState === "partial" || supplied.interfacesState !== "complete"
    || counts.inconclusive > 0 || counts.notApplicable > 0;
  const coverage = findings.comparisonFraction!;
  const affected = [...new Set(checks.filter(row => row.classification === "differs_from_expectation")
    .flatMap(row => [row.leftAlias, row.rightAlias]))].sort(compare);
  return snapshotReport({
    tool: TOOL,
    scope: { scope: supplied.scopeAlias, captured_at: supplied.capturedAt, source: "operator-supplied selected interface observations and relationship expectations" },
    decision: {
      verdict: partial ? "partial_interface_relationship_observations" : counts.mismatched > 0 ? "interface_relationship_mismatches" : "selected_interface_relationships_match",
      headline: `${counts.mismatched} / ${counts.comparable} comparable selected interface relationship checks differ from supplied expectations.`,
      score: findings.mismatchSharePercent,
      score_semantics: "Mismatched / comparable selected pair-and-dimension checks (%), rounded to two decimals; not reachability, health or risk.",
      confidence: coverage, counts,
      rationale: [
        "Known aliases are compared only within the requested dimension. Unknown observations cannot establish a mismatch or a match.",
        "An attached-instance comparison with a known detached endpoint is not applicable; detached interfaces do not share an invented null instance.",
        "Confidence is the comparable fraction of selected checks, not a probability or a completeness estimate.",
      ],
    },
    sources: [
      { source: "supplied_interface_observations", status: partial ? "degraded" : "ok", records: interfaces.length },
      { source: "supplied_relationship_expectations", status: supplied.selectionState === "partial" ? "degraded" : "ok", records: checks.length },
    ],
    degraded: partial ? [{
      source: "supplied_interface_relationships", code: "partial_data",
      reason: "Selection or interface observations are partial, or some checks are inconclusive or not applicable.",
      impact: "Known comparisons are retained; unresolved and not-applicable checks are excluded from the mismatch denominator.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected,
    impact: "Interface aliases participating in observed expectation mismatches only. Operational impact and connectivity are not assessed.",
    skillPath: "packages/aws-ec2/src/tools/tl_network_interface_diagnosis/MIGRATION.md",
    rules: [
      "Supply anonymous aliases with stable equality semantics within this snapshot; no raw interface IDs, addresses, account IDs or tags.",
      "Complete means only the declared supplied observation selection. A missing selected alias is not proof of resource nonexistence.",
      "Comparisons do not validate topology consistency, routes, security groups, traffic, source/destination checks or effective access.",
      "A mismatch is a difference from an operator expectation, not a diagnosis, cleanup recommendation or authorization to change resources.",
    ],
    findings,
    nextAction: partial || counts.mismatched > 0 ? {
      action: "Review unmatched expectations, unknown observations and detached endpoints in the supplied selection.",
      why: "A pairwise alias comparison cannot establish actual connectivity or desired configuration.",
    } : undefined,
  }, now);
}
