// Pure joins of supplied Worker binding references and target lookup observations.
// No provider client, configuration discovery, health inference or mutation.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_worker_binding_target_snapshot";
const targetKind = z.enum(["d1", "kv_namespace"]);
const reference = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("missing") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const binding = z.strictObject({
  alias: observationId,
  kind: z.enum(["d1", "kv_namespace", "other", "unknown"]),
  reference,
});
const lookup = z.strictObject({
  alias: observationId,
  kind: targetKind,
  requestedTargetAlias: observationId,
  outcome: z.enum(["found", "not_found", "unavailable"]),
  returnedKind: targetKind.nullable(),
  returnedTargetAlias: observationId.nullable(),
});
const context = {
  scopeAlias: observationId,
  workerAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_worker_binding_target_observations"),
  bindingsState: sourceState,
  lookupsState: sourceState,
};
const key = (kind: string, alias: string) => kind + ":" + alias;

export const WorkerBindingTargetInput = z.strictObject({
  ...context,
  bindings: z.array(binding).max(12),
  lookups: z.array(lookup).max(12),
}).superRefine((s, ctx) => {
  for (const family of ["bindings", "lookups"] as const) {
    if (new Set(s[family].map(r => r.alias)).size !== s[family].length) {
      ctx.addIssue({ code: "custom", path: [family], message: "Duplicate observation alias within source" });
    }
    if (s[family + "State" as "bindingsState" | "lookupsState"] === "unavailable" && s[family].length > 0) {
      ctx.addIssue({ code: "custom", path: [family], message: "Unavailable source cannot contain observations" });
    }
  }
  if (new Set(s.lookups.map(r => key(r.kind, r.requestedTargetAlias))).size !== s.lookups.length) {
    ctx.addIssue({ code: "custom", path: ["lookups"], message: "Ambiguous duplicate kind and requested-target lookup" });
  }
  for (const [index, row] of s.lookups.entries()) {
    if (row.outcome !== "found" && (row.returnedKind !== null || row.returnedTargetAlias !== null)) {
      ctx.addIssue({ code: "custom", path: ["lookups", index], message: "A non-found outcome cannot carry returned target identity" });
    }
  }
});
type Input = z.infer<typeof WorkerBindingTargetInput>;
type Binding = z.infer<typeof binding>;
type Lookup = z.infer<typeof lookup>;

const classification = z.enum([
  "matched", "reference_missing", "target_not_found", "target_mismatch", "inconclusive", "not_applicable",
]);
const reason = z.enum([
  "matching_observation", "reference_missing", "unknown_reference", "unsupported_binding_kind",
  "unknown_binding_kind", "lookup_not_supplied", "lookup_unavailable", "reported_not_found",
  "returned_identity_unknown", "returned_kind_mismatch", "returned_alias_mismatch", "returned_kind_and_alias_mismatch",
]);
const bindingFinding = binding.extend({ lookupAlias: observationId.nullable(), classification, reason });
type BindingFinding = z.infer<typeof bindingFinding>;
const lookupFinding = lookup.extend({ bindingIndexes: z.array(z.number().int().min(0).max(11)).max(12) });
const count = z.number().int().min(0).max(12);
const countsSchema = z.strictObject({
  selectedBindings: count, supportedBindings: count, notApplicableBindings: count, unknownKindBindings: count,
  matchedBindings: count, missingReferenceBindings: count, notFoundBindings: count, mismatchedBindings: count,
  inconclusiveBindings: count, determinateBindings: count, discrepancyBindings: count,
  suppliedLookups: count, usedLookups: count, unusedLookups: count,
});

function assessBinding(row: Binding, lookups: Map<string, Lookup>): BindingFinding {
  const result = (classification: BindingFinding["classification"], reason: BindingFinding["reason"], lookupAlias: string | null = null): BindingFinding => ({
    ...row, lookupAlias, classification, reason,
  });
  if (row.kind === "other") return result("not_applicable", "unsupported_binding_kind");
  if (row.kind === "unknown") return result("inconclusive", "unknown_binding_kind");
  if (row.reference.state === "missing") return result("reference_missing", "reference_missing");
  if (row.reference.state === "unknown") return result("inconclusive", "unknown_reference");
  const observed = lookups.get(key(row.kind, row.reference.alias));
  if (!observed) return result("inconclusive", "lookup_not_supplied");
  if (observed.outcome === "unavailable") return result("inconclusive", "lookup_unavailable", observed.alias);
  if (observed.outcome === "not_found") return result("target_not_found", "reported_not_found", observed.alias);
  const kindMismatch = observed.returnedKind !== null && observed.returnedKind !== row.kind;
  const aliasMismatch = observed.returnedTargetAlias !== null && observed.returnedTargetAlias !== row.reference.alias;
  if (kindMismatch || aliasMismatch) {
    return result("target_mismatch", kindMismatch && aliasMismatch ? "returned_kind_and_alias_mismatch"
      : kindMismatch ? "returned_kind_mismatch" : "returned_alias_mismatch", observed.alias);
  }
  if (observed.returnedKind === null || observed.returnedTargetAlias === null) {
    return result("inconclusive", "returned_identity_unknown", observed.alias);
  }
  return result("matched", "matching_observation", observed.alias);
}

function derive(s: Input) {
  const lookupMap = new Map(s.lookups.map(r => [key(r.kind, r.requestedTargetAlias), r]));
  const bindings = s.bindings.map(r => assessBinding(r, lookupMap)).sort((a, b) => compare(a.alias, b.alias));
  const lookups = s.lookups.map(r => ({
    ...r, bindingIndexes: bindings.flatMap((b, i) => b.lookupAlias === r.alias ? [i] : []),
  })).sort((a, b) => compare(a.alias, b.alias));
  const n = (value: BindingFinding["classification"]) => bindings.filter(r => r.classification === value).length;
  const matchedBindings = n("matched");
  const missingReferenceBindings = n("reference_missing");
  const notFoundBindings = n("target_not_found");
  const mismatchedBindings = n("target_mismatch");
  const discrepancyBindings = missingReferenceBindings + notFoundBindings + mismatchedBindings;
  const determinateBindings = matchedBindings + discrepancyBindings;
  const notApplicableBindings = n("not_applicable");
  const eligibleBindings = bindings.length - notApplicableBindings;
  const usedLookups = lookups.filter(r => r.bindingIndexes.length > 0).length;
  return {
    ...s, bindings, lookups,
    counts: {
      selectedBindings: bindings.length,
      supportedBindings: bindings.filter(r => r.kind === "d1" || r.kind === "kv_namespace").length,
      notApplicableBindings,
      unknownKindBindings: bindings.filter(r => r.kind === "unknown").length,
      matchedBindings, missingReferenceBindings, notFoundBindings, mismatchedBindings,
      inconclusiveBindings: n("inconclusive"), determinateBindings, discrepancyBindings,
      suppliedLookups: lookups.length, usedLookups, unusedLookups: lookups.length - usedLookups,
    },
    comparisonFraction: eligibleBindings ? determinateBindings / eligibleBindings : null,
    discrepancySharePercent: determinateBindings ? pct(discrepancyBindings, determinateBindings) : null,
  };
}

export const WorkerBindingTargetFindings = z.strictObject({
  ...context,
  bindings: z.array(bindingFinding).max(12),
  lookups: z.array(lookupFinding).max(12),
  counts: countsSchema,
  comparisonFraction: z.number().min(0).max(1).nullable(),
  discrepancySharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((f, ctx) => {
  const { counts: _counts, comparisonFraction: _fraction, discrepancySharePercent: _share, bindings, lookups, ...base } = f;
  const parsed = WorkerBindingTargetInput.safeParse({
    ...base,
    bindings: bindings.map(({ lookupAlias: _lookup, classification: _classification, reason: _reason, ...row }) => row),
    lookups: lookups.map(({ bindingIndexes: _indexes, ...row }) => row),
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent source observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const field of ["bindings", "lookups", "counts", "comparisonFraction", "discrepancySharePercent"] as const) {
    if (JSON.stringify(f[field]) !== JSON.stringify(expected[field])) {
      ctx.addIssue({ code: "custom", path: [field], message: "Derived findings must match retained target-lookup witnesses" });
    }
  }
});
type Findings = z.infer<typeof WorkerBindingTargetFindings>;

export function assessWorkerBindingTarget(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = WorkerBindingTargetInput.parse(raw);
  const findings = WorkerBindingTargetFindings.parse(derive(s));
  if (findings.discrepancySharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const coverage = findings.comparisonFraction!;
  const partial = s.bindingsState !== "complete" || s.lookupsState !== "complete" || findings.counts.inconclusiveBindings > 0;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, worker: s.workerAlias, captured_at: s.capturedAt, source: "supplied aliased Worker binding and target lookup observations" },
    decision: {
      verdict: partial ? "partial_binding_target_evidence" : "observed_binding_target_evidence",
      headline: findings.counts.discrepancyBindings + " / " + findings.counts.determinateBindings + " determinate supplied D1/KV bindings have reference or target discrepancies.",
      score: findings.discrepancySharePercent,
      score_semantics: "Explicit missing references, reported not-found targets or observed identity mismatches / determinate supplied D1/KV bindings (%); not runtime failure, risk or root cause.",
      confidence: coverage,
      counts: findings.counts,
      rationale: [
        "Join each supported known binding reference to exactly its kind and requested target alias. One target response never stands in for other targets of the same kind.",
        "Missing references and explicit not-found observations are distinct from unknown references, omitted lookups and unavailable lookup results. A known identity disagreement remains a discrepancy even when the other identity field is unknown.",
        "Confidence is determinate bindings / selected bindings excluding known unsupported kinds. Unknown kinds remain in that denominator; this is supplied-evidence coverage, not a calibrated probability.",
      ],
    },
    sources: [
      { source: "supplied_worker_bindings", status: s.bindingsState === "complete" ? "ok" : "degraded", records: s.bindings.length },
      { source: "supplied_target_lookups", status: s.lookupsState === "complete" ? "ok" : "degraded", records: s.lookups.length },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data", reason: "Incomplete selections or unresolved binding-target comparisons remain visible.",
      impact: "Unobserved targets and inconclusive bindings cannot establish identity matches, absence or runtime health.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: findings.bindings.filter(r => ["reference_missing", "target_not_found", "target_mismatch"].includes(r.classification)).map(r => r.alias),
    impact: "Aliases mark supplied configuration/lookup discrepancies only. Resource accessibility, runtime errors, deployment effects and operational impact are not established.",
    skillPath: "packages/cloudflare/src/tools/tl_worker_dependency_diagnosis/MIGRATION.md",
    rules: [
      "Use stable anonymized aliases within one supplied account/Worker scope and capture point. Scope, completeness, identity and lookup outcomes are caller assertions, not verified provenance.",
      "Complete describes the supplied selections, not proof that every binding was looked up. An omitted lookup remains unknown even when the lookup selection is declared complete.",
      "Bindings of known unsupported kinds are retained as not applicable; unknown kinds are inconclusive. Unused lookup observations remain visible with empty reverse witnesses.",
      "No raw settings, identifiers, URLs, logs, credentials, network access, runtime-health verdict, deployment causality, rollback recommendation or mutation.",
    ],
    findings,
  }, now);
}
