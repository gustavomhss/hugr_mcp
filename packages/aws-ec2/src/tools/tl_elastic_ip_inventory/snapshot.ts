// Reconcile supplied selected address bindings; no provider access or mutation.
import { z } from "zod";
import {
  observationId,
  epochSeconds,
  pct,
  compare,
  snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_ec2_address_binding_snapshot";
const basis = z.literal("supplied_selected_address_binding_expectations");
const selectionState = z.enum(["complete", "partial"]);
const observationState = z.enum(["associated", "unassociated", "unknown"]);
const classification = z.enum([
  "matched_association",
  "matched_unassociated",
  "missing_association",
  "unexpected_association",
  "different_target",
  "unknown",
]);

const row = z.strictObject({
  alias: observationId,
  expectedTargetAlias: observationId.nullable(),
  observationState,
  observedTargetAlias: observationId.nullable(),
});
type Observation = z.infer<typeof row>;
type Classification = z.infer<typeof classification>;

const consistentTarget = (value: Observation) =>
  (value.observationState === "associated") === (value.observedTargetAlias !== null);
const targetConsistencyIssue = {
  path: ["observedTargetAlias"],
  message: "Associated observations require a target; unassociated and unknown observations require null.",
};

export const AddressBindingInput = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState,
  basis,
  rows: z.array(row.refine(consistentTarget, targetConsistencyIssue)).min(1).max(24),
}).superRefine((value, ctx) => {
  const seen = new Set<string>();
  for (const [index, observation] of value.rows.entries()) {
    if (seen.has(observation.alias)) {
      ctx.addIssue({ code: "custom", path: ["rows", index, "alias"], message: "Duplicate selected address alias" });
    }
    seen.add(observation.alias);
  }
});

function classify(value: Observation): Classification {
  if (value.observationState === "unknown") return "unknown";
  if (value.observationState === "unassociated") {
    return value.expectedTargetAlias === null ? "matched_unassociated" : "missing_association";
  }
  if (value.expectedTargetAlias === null) return "unexpected_association";
  return value.expectedTargetAlias === value.observedTargetAlias ? "matched_association" : "different_target";
}

const count = z.number().int().min(0).max(24);
export const AddressBindingFindings = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState,
  basis,
  rows: z.array(row.extend({ classification })
    .refine(consistentTarget, targetConsistencyIssue)
    .refine(value => value.classification === classify(value), {
      path: ["classification"], message: "Classification must describe the supplied binding.",
    })).min(1).max(24),
  counts: z.strictObject({
    selected: count,
    known: count,
    unknown: count,
    matchedAssociation: count,
    matchedUnassociated: count,
    missingAssociation: count,
    unexpectedAssociation: count,
    differentTarget: count,
    mismatches: count,
  }),
  mismatchSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof AddressBindingFindings>;

export function assessAddressBinding(
  raw: unknown,
  now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const input = AddressBindingInput.parse(raw);
  const rows = input.rows.map(value => ({ ...value, classification: classify(value) }))
    .sort((left, right) => compare(left.alias, right.alias));
  const countClass = (value: Classification) => rows.filter(item => item.classification === value).length;
  const selected = rows.length;
  const unknown = countClass("unknown");
  const known = selected - unknown;
  const matchedAssociation = countClass("matched_association");
  const matchedUnassociated = countClass("matched_unassociated");
  const missingAssociation = countClass("missing_association");
  const unexpectedAssociation = countClass("unexpected_association");
  const differentTarget = countClass("different_target");
  const mismatches = missingAssociation + unexpectedAssociation + differentTarget;
  const counts = {
    selected, known, unknown, matchedAssociation, matchedUnassociated,
    missingAssociation, unexpectedAssociation, differentTarget, mismatches,
  };
  const findings = AddressBindingFindings.parse({
    scopeAlias: input.scopeAlias,
    capturedAt: input.capturedAt,
    selectionState: input.selectionState,
    basis: input.basis,
    rows,
    counts,
    mismatchSharePercent: known === 0 ? null : pct(mismatches, known),
  });
  if (findings.mismatchSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }

  const coverage = known / selected;
  const partial = input.selectionState === "partial" || unknown > 0;
  const affected = rows.filter(value =>
    value.classification === "missing_association"
    || value.classification === "unexpected_association"
    || value.classification === "different_target",
  ).map(value => value.alias);

  return snapshotReport({
    tool: TOOL,
    scope: {
      scope: input.scopeAlias,
      captured_at: input.capturedAt,
      source: "operator-supplied selected address binding observations and expectations",
    },
    decision: {
      verdict: partial ? "partial_address_binding_observations"
        : mismatches > 0 ? "address_binding_mismatches" : "selected_address_bindings_match",
      headline: `${mismatches} / ${known} known selected address bindings differ from supplied expectations.`,
      score: findings.mismatchSharePercent,
      score_semantics: "Missing, unexpected or different target associations / known selected address observations (%), rounded to two decimals; unknown observations are excluded.",
      confidence: coverage,
      counts,
      rationale: [
        "An expected null target explicitly means the address is expected to be unassociated. Unknown observations retain their expectations but supply no known binding.",
        "Each selected address is compared only with its own supplied expectation. Different addresses may share a target alias.",
      ],
    },
    sources: [{ source: "supplied_address_binding_observations", status: partial ? "degraded" : "ok", records: selected }],
    degraded: partial ? [{
      source: "supplied_address_binding_observations",
      code: "partial_data",
      reason: "Selection is declared partial or includes unknown association observations.",
      impact: "The result cannot describe unselected addresses or resolve unknown bindings.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected,
    impact: "Only supplied selected bindings are reconciled. Resource use, cost, release eligibility, connectivity and networking health are not assessed.",
    skillPath: "packages/aws-ec2/src/tools/tl_elastic_ip_inventory/MIGRATION.md",
    rules: [
      "Supply synthetic or normalized aliases; omit addresses, allocation IDs, association IDs, account IDs and tags.",
      "Expectations and association observations are supplied by the operator and are not independently verified.",
      "A mismatch requests evidence review; it does not establish an unused resource or justify releasing an address.",
      "No provider calls, credentials, live inventory, commands or changes.",
    ],
    findings,
    nextAction: partial || mismatches > 0 ? {
      action: "Review supplied binding expectations and the observations that differ or remain unknown.",
      why: "A selected binding comparison does not establish operational intent or authorize a resource change.",
    } : undefined,
  }, now);
}
