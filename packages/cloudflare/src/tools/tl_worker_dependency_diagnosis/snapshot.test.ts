import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, WorkerBindingTargetInput, WorkerBindingTargetFindings, assessWorkerBindingTarget } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", workerAlias: "worker", capturedAt: 1000,
  basis: "supplied_worker_binding_target_observations", bindingsState: "complete", lookupsState: "complete",
  bindings: [
    { alias: "c", kind: "kv_namespace", reference: { state: "known", alias: "kv_missing" } },
    { alias: "b", kind: "d1", reference: { state: "known", alias: "db_b" } },
    { alias: "a", kind: "d1", reference: { state: "known", alias: "db_a" } },
  ],
  lookups: [
    { alias: "unused", kind: "kv_namespace", requestedTargetAlias: "kv_other", outcome: "found", returnedKind: "kv_namespace", returnedTargetAlias: "kv_other" },
    { alias: "lookup_b", kind: "d1", requestedTargetAlias: "db_b", outcome: "not_found", returnedKind: null, returnedTargetAlias: null },
    { alias: "lookup_a", kind: "d1", requestedTargetAlias: "db_a", outcome: "found", returnedKind: "d1", returnedTargetAlias: "db_a" },
  ],
});
const expected = () => ({
  scopeAlias: "sample", workerAlias: "worker", capturedAt: 1000,
  basis: "supplied_worker_binding_target_observations", bindingsState: "complete", lookupsState: "complete",
  bindings: [
    { alias: "a", kind: "d1", reference: { state: "known", alias: "db_a" }, lookupAlias: "lookup_a", classification: "matched", reason: "matching_observation" },
    { alias: "b", kind: "d1", reference: { state: "known", alias: "db_b" }, lookupAlias: "lookup_b", classification: "target_not_found", reason: "reported_not_found" },
    { alias: "c", kind: "kv_namespace", reference: { state: "known", alias: "kv_missing" }, lookupAlias: null, classification: "inconclusive", reason: "lookup_not_supplied" },
  ],
  lookups: [
    { alias: "lookup_a", kind: "d1", requestedTargetAlias: "db_a", outcome: "found", returnedKind: "d1", returnedTargetAlias: "db_a", bindingIndexes: [0] },
    { alias: "lookup_b", kind: "d1", requestedTargetAlias: "db_b", outcome: "not_found", returnedKind: null, returnedTargetAlias: null, bindingIndexes: [1] },
    { alias: "unused", kind: "kv_namespace", requestedTargetAlias: "kv_other", outcome: "found", returnedKind: "kv_namespace", returnedTargetAlias: "kv_other", bindingIndexes: [] },
  ],
  counts: { selectedBindings: 3, supportedBindings: 3, notApplicableBindings: 0, unknownKindBindings: 0,
    matchedBindings: 1, missingReferenceBindings: 0, notFoundBindings: 1, mismatchedBindings: 0,
    inconclusiveBindings: 1, determinateBindings: 2, discrepancyBindings: 1,
    suppliedLookups: 3, usedLookups: 2, unusedLookups: 1 },
  comparisonFraction: 2 / 3, discrepancySharePercent: 50,
});
const knownBinding = () => ({ alias: "binding", kind: "d1", reference: { state: "known", alias: "target" } });
const knownLookup = () => ({ alias: "lookup", kind: "d1", requestedTargetAlias: "target", outcome: "found", returnedKind: "d1", returnedTargetAlias: "target" });
function scored(raw: unknown = base()) {
  const result = assessWorkerBindingTarget(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored target evidence");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, WorkerBindingTargetFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
}

describe(TOOL, () => {
  it("joins each target independently instead of reusing the first D1 response", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ verdict: "partial_binding_target_evidence", score: 50, confidence: 2 / 3, counts: expected().counts });
    expect(e.impact.affected_resources).toEqual(["b"]);
    expect(e.next_actions).toEqual([]);
    expect(e.onset.detected).toBe(false);
    expect(e.memory.persisted).toBe(false);
  });

  it("retains shared-target reverse witnesses without inventing extra lookups", () => {
    const e = scored({ ...base(), bindings: [{ ...knownBinding(), alias: "z" }, { ...knownBinding(), alias: "a" }], lookups: [knownLookup()] });
    expect(e.findings.bindings.map(r => [r.alias, r.lookupAlias, r.classification])).toEqual([["a", "lookup", "matched"], ["z", "lookup", "matched"]]);
    expect(e.findings.lookups[0]?.bindingIndexes).toEqual([0, 1]);
    expect(e.findings.counts).toMatchObject({ selectedBindings: 2, matchedBindings: 2, suppliedLookups: 1, usedLookups: 1, unusedLookups: 0 });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_binding_target_evidence" });
  });

  it("uses the target kind as part of the join key", () => {
    const e = scored({ ...base(), bindings: [knownBinding(), { ...knownBinding(), alias: "kv", kind: "kv_namespace" }],
      lookups: [knownLookup(), { ...knownLookup(), alias: "kv_lookup", kind: "kv_namespace", outcome: "not_found", returnedKind: null, returnedTargetAlias: null }] });
    expect(e.findings.bindings.map(r => [r.alias, r.classification])).toEqual([["binding", "matched"], ["kv", "target_not_found"]]);
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
  });

  it("distinguishes confirmed missing reference, unknown reference, unknown kind and unsupported kind", () => {
    const e = scored({ ...base(), lookups: [], bindings: [
      { alias: "missing", kind: "d1", reference: { state: "missing" } },
      { alias: "unknown_reference", kind: "kv_namespace", reference: { state: "unknown" } },
      { alias: "unknown_kind", kind: "unknown", reference: { state: "missing" } },
      { alias: "other", kind: "other", reference: { state: "known", alias: "opaque" } },
    ] });
    expect(e.findings.bindings.map(r => [r.alias, r.classification, r.reason])).toEqual([
      ["missing", "reference_missing", "reference_missing"], ["other", "not_applicable", "unsupported_binding_kind"],
      ["unknown_kind", "inconclusive", "unknown_binding_kind"], ["unknown_reference", "inconclusive", "unknown_reference"],
    ]);
    expect(e.findings.counts).toMatchObject({ selectedBindings: 4, supportedBindings: 2, notApplicableBindings: 1, unknownKindBindings: 1,
      missingReferenceBindings: 1, inconclusiveBindings: 2, determinateBindings: 1, discrepancyBindings: 1 });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 / 3 });
  });

  it.each([
    { returnedKind: "kv_namespace", returnedTargetAlias: "target", reason: "returned_kind_mismatch" },
    { returnedKind: "d1", returnedTargetAlias: "different", reason: "returned_alias_mismatch" },
    { returnedKind: "kv_namespace", returnedTargetAlias: "different", reason: "returned_kind_and_alias_mismatch" },
    { returnedKind: null, returnedTargetAlias: "different", reason: "returned_alias_mismatch" },
    { returnedKind: "kv_namespace", returnedTargetAlias: null, reason: "returned_kind_mismatch" },
  ])("retains a known identity disagreement with reason $reason", ({ reason, ...identity }) => {
    const e = scored({ ...base(), bindings: [knownBinding()], lookups: [{ ...knownLookup(), ...identity }] });
    expect(e.findings.bindings[0]).toMatchObject({ classification: "target_mismatch", reason, lookupAlias: "lookup" });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
  });

  it("keeps incomplete returned identity unknown when no known field disagrees", () => {
    for (const identity of [
      { returnedKind: null, returnedTargetAlias: "target" },
      { returnedKind: "d1", returnedTargetAlias: null },
      { returnedKind: null, returnedTargetAlias: null },
    ]) {
      const result = assessWorkerBindingTarget({ ...base(), bindings: [knownBinding()], lookups: [{ ...knownLookup(), ...identity }] }, now);
      expect(result).toMatchObject({ kind: "not_scored", findings: {
        bindings: [{ classification: "inconclusive", reason: "returned_identity_unknown", lookupAlias: "lookup" }],
        lookups: [{ ...identity, outcome: "found", bindingIndexes: [0] }], comparisonFraction: 0, discrepancySharePercent: null,
      } });
    }
  });

  it("does not turn an unavailable lookup into reported absence", () => {
    const raw = { ...base(), bindings: [knownBinding()], lookups: [{ ...knownLookup(), outcome: "unavailable", returnedKind: null, returnedTargetAlias: null }] };
    const result = assessWorkerBindingTarget(raw, now);
    expect(result).toMatchObject({ kind: "not_scored", findings: { bindings: [{ classification: "inconclusive", reason: "lookup_unavailable" }], counts: { notFoundBindings: 0, inconclusiveBindings: 1 } } });
    const foundAbsent = scored({ ...raw, lookups: [{ ...raw.lookups[0], outcome: "not_found" }] });
    expect(foundAbsent.findings.bindings[0]).toMatchObject({ classification: "target_not_found", reason: "reported_not_found" });
    expect(foundAbsent.decision.score).toBe(100);
  });

  it.each(["complete", "partial", "unavailable"] as const)("retains all references with a %s empty lookup selection", lookupsState => {
    const result = assessWorkerBindingTarget({ ...base(), lookupsState, lookups: [] }, now);
    expect(result).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      ...expected(), lookupsState,
      bindings: [
        { alias: "a", kind: "d1", reference: { state: "known", alias: "db_a" }, lookupAlias: null, classification: "inconclusive", reason: "lookup_not_supplied" },
        { alias: "b", kind: "d1", reference: { state: "known", alias: "db_b" }, lookupAlias: null, classification: "inconclusive", reason: "lookup_not_supplied" },
        { alias: "c", kind: "kv_namespace", reference: { state: "known", alias: "kv_missing" }, lookupAlias: null, classification: "inconclusive", reason: "lookup_not_supplied" },
      ], lookups: [],
      counts: { selectedBindings: 3, supportedBindings: 3, notApplicableBindings: 0, unknownKindBindings: 0,
        matchedBindings: 0, missingReferenceBindings: 0, notFoundBindings: 0, mismatchedBindings: 0,
        inconclusiveBindings: 3, determinateBindings: 0, discrepancyBindings: 0,
        suppliedLookups: 0, usedLookups: 0, unusedLookups: 0 },
      comparisonFraction: 0, discrepancySharePercent: null,
    } });
  });

  it("distinguishes empty, only unsupported and unknown-kind denominators", () => {
    for (const bindings of [[], [{ alias: "other", kind: "other", reference: { state: "unknown" } }]]) {
      const result = assessWorkerBindingTarget({ ...base(), bindings }, now);
      expect(result).toMatchObject({ kind: "not_scored", findings: { comparisonFraction: null, discrepancySharePercent: null, counts: { usedLookups: 0, unusedLookups: 3 } } });
    }
    const unknown = assessWorkerBindingTarget({ ...base(), bindings: [{ alias: "unknown", kind: "unknown", reference: { state: "unknown" } }] }, now);
    expect(unknown).toMatchObject({ kind: "not_scored", findings: { comparisonFraction: 0, counts: { unknownKindBindings: 1, inconclusiveBindings: 1 } } });
  });

  it("retains source degradation independently from comparison coverage", () => {
    const e = scored({ ...base(), bindingsState: "partial", lookupsState: "partial", bindings: [knownBinding()], lookups: [knownLookup()] });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_binding_target_evidence" });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
    expect(e.join.sources.map(s => s.status)).toEqual(["degraded", "degraded"]);
  });

  it("rejects duplicate identity, ambiguous target joins and contradictory outcomes", () => {
    const invalid = [
      { ...base(), bindings: [knownBinding(), knownBinding()] },
      { ...base(), lookups: [knownLookup(), { ...knownLookup(), requestedTargetAlias: "other" }] },
      { ...base(), lookups: [knownLookup(), { ...knownLookup(), alias: "another" }] },
      { ...base(), bindingsState: "unavailable" }, { ...base(), lookupsState: "unavailable" },
    ];
    for (const outcome of ["not_found", "unavailable"]) {
      invalid.push({ ...base(), lookups: [{ ...knownLookup(), outcome }] });
      expect(WorkerBindingTargetInput.safeParse({ ...base(), lookups: [{ ...knownLookup(), outcome, returnedKind: null, returnedTargetAlias: null }] }).success).toBe(true);
    }
    for (const raw of invalid) expect(WorkerBindingTargetInput.safeParse(raw).success).toBe(false);
  });

  it("rejects malformed fields, over-limit selections and unsupported raw payloads", () => {
    for (const capturedAt of [0, -1, 1.5, 4_102_444_801, "1000", Infinity, Number.NaN]) {
      expect(WorkerBindingTargetInput.safeParse({ ...base(), capturedAt }).success).toBe(false);
    }
    for (const alias of ["", "a".repeat(49), "raw/id", "a.b", "é", "a b", undefined]) {
      expect(WorkerBindingTargetInput.safeParse({ ...base(), scopeAlias: alias }).success).toBe(false);
      expect(WorkerBindingTargetInput.safeParse({ ...base(), bindings: [{ ...knownBinding(), reference: { state: "known", alias } }] }).success).toBe(false);
    }
    for (const raw of [
      { ...base(), basis: "live_configuration" },
      { ...base(), bindings: [{ ...knownBinding(), reference: { state: "missing", alias: "hidden" } }] },
      { ...base(), bindings: [{ ...knownBinding(), reference: { state: "unknown", alias: "hidden" } }] },
      { ...base(), bindings: [{ ...knownBinding(), kind: "secret_text" }] },
      { ...base(), lookups: [{ ...knownLookup(), returnedKind: undefined }] },
      { ...base(), lookups: [{ ...knownLookup(), outcome: "timeout" }] },
      { ...base(), bindings: Array.from({ length: 13 }, (_, i) => ({ ...knownBinding(), alias: "b" + i })) },
      { ...base(), lookups: Array.from({ length: 13 }, (_, i) => ({ ...knownLookup(), alias: "l" + i, requestedTargetAlias: "t" + i })) },
      { ...base(), rawSettings: "unsupported" },
      { ...base(), bindings: [{ ...knownBinding(), value: "unsupported" }] },
      { ...base(), lookups: [{ ...knownLookup(), response: { secret: "unsupported" } }] },
    ]) expect(WorkerBindingTargetInput.safeParse(raw).success).toBe(false);
  });

  it("rejects fabricated classifications, reverse witnesses, counts, fractions and order", () => {
    const f = expected();
    const variants = [
      { ...f, bindings: [{ ...f.bindings[0], lookupAlias: "lookup_b" }, ...f.bindings.slice(1)] },
      { ...f, bindings: [{ ...f.bindings[0], classification: "target_not_found" }, ...f.bindings.slice(1)] },
      { ...f, bindings: [f.bindings[0], { ...f.bindings[1], reason: "matching_observation" }, f.bindings[2]] },
      { ...f, bindings: [...f.bindings].reverse() },
      { ...f, lookups: [{ ...f.lookups[0], bindingIndexes: [0, 1] }, ...f.lookups.slice(1)] },
      { ...f, lookups: [...f.lookups].reverse() },
      { ...f, counts: { ...f.counts, usedLookups: 3 } },
      { ...f, counts: { ...f.counts, discrepancyBindings: 2 } },
      { ...f, comparisonFraction: 1 }, { ...f, discrepancySharePercent: 100 },
      { ...f, bindingsState: "unavailable" },
      { ...f, lookups: [{ ...f.lookups[0], hidden: true }, ...f.lookups.slice(1)] },
      { ...f, hidden: true },
    ];
    for (const value of variants) expect(WorkerBindingTargetFindings.safeParse(value).success).toBe(false);
  });

  it("is deterministic across input ordering and clocks without mutating observations", () => {
    const input = base(), before = JSON.stringify(input), e = scored(input);
    expect(scored({ ...input, bindings: [...input.bindings].reverse(), lookups: [...input.lookups].reverse() })).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessWorkerBindingTarget(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected comparable observations");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains all maximum-cardinality aliases and witnesses under the canonical cap", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const input = { ...base(), scopeAlias: "s".repeat(48), workerAlias: "w".repeat(48), capturedAt: 4_102_444_800,
      bindingsState: "partial", lookupsState: "partial",
      bindings: Array.from({ length: 12 }, (_, i) => ({ alias: alias("b", i), kind: "kv_namespace", reference: { state: "known", alias: alias("t", i) } })),
      lookups: Array.from({ length: 12 }, (_, i) => ({ alias: alias("l", i), kind: "kv_namespace", requestedTargetAlias: alias("t", i), outcome: "found", returnedKind: "d1", returnedTargetAlias: alias("r", i) })),
    };
    const e = scored(input);
    expect(e.findings.bindings).toHaveLength(12);
    expect(e.findings.lookups).toHaveLength(12);
    expect(e.impact.affected_resources).toHaveLength(12);
    const unscored = assessWorkerBindingTarget({ ...input, lookups: input.lookups.map(r => ({ ...r, returnedKind: null, returnedTargetAlias: r.requestedTargetAlias })) }, now);
    if (unscored.kind !== "not_scored") throw Error("Expected unknown returned kinds");
    const record = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings };
    const envelopeBytes = Buffer.byteLength(JSON.stringify(e)), unscoredBytes = Buffer.byteLength(JSON.stringify(record));
    console.info("HUGR_WORKER_BINDING_TARGET_BOUND " + JSON.stringify({ tool: TOOL, bindings: 12, lookups: 12, envelopeBytes, unscoredBytes, providerCalls: 0, providerCallBasis: "source_review_only" }));
    expect(envelopeBytes).toBeLessThanOrEqual(20_000);
    expect(unscoredBytes).toBeLessThanOrEqual(20_000);
    expect(unscored.findings.bindings).toHaveLength(12);
    expect(unscored.findings.lookups).toHaveLength(12);
    expect(unscored.findings.lookups.map(r => r.bindingIndexes)).toEqual(Array.from({ length: 12 }, (_, i) => [i]));
  });
});
