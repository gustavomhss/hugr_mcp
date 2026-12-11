import { describe, expect, it } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { AddressBindingInput, AddressBindingFindings, assessAddressBinding, TOOL } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
type State = "associated" | "unassociated" | "unknown";
const row = (alias: string, expectedTargetAlias: string | null, observationState: State, observedTargetAlias: string | null) =>
  ({ alias, expectedTargetAlias, observationState, observedTargetAlias });
const base = () => ({
  scopeAlias: "selected_scope",
  capturedAt: 500,
  selectionState: "complete" as const,
  basis: "supplied_selected_address_binding_expectations" as const,
  rows: [
    row("z_unknown", "target_z", "unknown", null),
    row("d_unexpected", null, "associated", "target_shared"),
    row("b_matched_unassociated", null, "unassociated", null),
    row("e_different", "target_a", "associated", "target_b"),
    row("c_missing", "target_missing", "unassociated", null),
    row("a_matched", "target_shared", "associated", "target_shared"),
  ],
});
const mixedCounts = {
  selected: 6, known: 5, unknown: 1, matchedAssociation: 1, matchedUnassociated: 1,
  missingAssociation: 1, unexpectedAssociation: 1, differentTarget: 1, mismatches: 3,
};
const scored = (raw: unknown = base()) => {
  const result = assessAddressBinding(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored binding report");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, AddressBindingFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
};

describe("offline supplied selected address bindings", () => {
  it.each([
    { value: row("a", "target_a", "associated", "target_a"), classification: "matched_association", score: 0 },
    { value: row("a", null, "unassociated", null), classification: "matched_unassociated", score: 0 },
    { value: row("a", "target_a", "unassociated", null), classification: "missing_association", score: 100 },
    { value: row("a", null, "associated", "target_a"), classification: "unexpected_association", score: 100 },
    { value: row("a", "target_a", "associated", "target_b"), classification: "different_target", score: 100 },
    { value: row("a", "target_a", "unknown", null), classification: "unknown", score: null },
  ])("classifies $classification independently", ({ value, classification, score }) => {
    const result = assessAddressBinding({ ...base(), rows: [value] }, now);
    if (score === null) {
      expect(result.kind).toBe("not_scored");
      if (result.kind !== "not_scored") throw Error("Expected unscored unknown observation");
      expect(result.findings.rows).toEqual([{ ...value, classification }]);
      expect(result.findings.counts).toMatchObject({ selected: 1, known: 0, unknown: 1, mismatches: 0 });
      expect(result.findings.mismatchSharePercent).toBeNull();
      expect(AddressBindingFindings.safeParse(result.findings).success).toBe(true);
      return;
    }
    const envelope = scored({ ...base(), rows: [value] });
    expect(envelope.findings.rows).toEqual([{ ...value, classification }]);
    expect(envelope.decision).toMatchObject({ score, confidence: 1 });
    expect(envelope.decision.verdict).toBe(score === 0 ? "selected_address_bindings_match" : "address_binding_mismatches");
    expect(envelope.degraded).toEqual([]);
  });

  it("reconciles all classes using only known observations in the mismatch denominator", () => {
    const envelope = scored();
    expect(envelope.findings).toEqual({
      scopeAlias: "selected_scope",
      capturedAt: 500,
      selectionState: "complete",
      basis: "supplied_selected_address_binding_expectations",
      rows: [
        { ...row("a_matched", "target_shared", "associated", "target_shared"), classification: "matched_association" },
        { ...row("b_matched_unassociated", null, "unassociated", null), classification: "matched_unassociated" },
        { ...row("c_missing", "target_missing", "unassociated", null), classification: "missing_association" },
        { ...row("d_unexpected", null, "associated", "target_shared"), classification: "unexpected_association" },
        { ...row("e_different", "target_a", "associated", "target_b"), classification: "different_target" },
        { ...row("z_unknown", "target_z", "unknown", null), classification: "unknown" },
      ],
      counts: mixedCounts,
      mismatchSharePercent: 60,
    });
    expect(envelope.decision).toMatchObject({ score: 60, confidence: 5 / 6, counts: mixedCounts, verdict: "partial_address_binding_observations" });
    expect(envelope.impact.affected_resources).toEqual(["c_missing", "d_unexpected", "e_different"]);
    expect(envelope.impact.affected_count).toBe(3);
    expect(envelope.join.sources).toEqual([{ source: "supplied_address_binding_observations", status: "degraded", records: 6 }]);
  });

  it("keeps unknown observations distinct from observed unassociated bindings for both expectation kinds", () => {
    const envelope = scored({ ...base(), rows: [
      row("a_unknown_expected_unassociated", null, "unknown", null),
      row("b_unknown_expected_associated", "target", "unknown", null),
      row("c_observed_unassociated", null, "unassociated", null),
      row("d_missing_association", "target", "unassociated", null),
    ] });
    expect(envelope.findings.rows.map(value => value.classification)).toEqual([
      "unknown", "unknown", "matched_unassociated", "missing_association",
    ]);
    expect(envelope.findings.rows.slice(0, 2).map(value => value.expectedTargetAlias)).toEqual([null, "target"]);
    expect(envelope.findings.counts).toMatchObject({ selected: 4, known: 2, unknown: 2, matchedUnassociated: 1, missingAssociation: 1, mismatches: 1 });
    expect(envelope.decision).toMatchObject({ score: 50, confidence: 0.5, verdict: "partial_address_binding_observations" });
  });

  it("allows different selected addresses to reuse expected and observed target aliases", () => {
    const input = { ...base(), rows: [
      row("first", "shared_target", "associated", "shared_target"),
      row("second", "shared_target", "associated", "shared_target"),
    ] };
    expect(AddressBindingInput.safeParse(input).success).toBe(true);
    const envelope = scored(input);
    expect(envelope.findings.counts).toMatchObject({ selected: 2, known: 2, matchedAssociation: 2, mismatches: 0 });
    expect(envelope.decision).toMatchObject({ score: 0, confidence: 1, verdict: "selected_address_bindings_match" });
  });

  it("rounds a known mismatch share without rounding coverage or counting unknown rows", () => {
    const envelope = scored({ ...base(), rows: [
      row("a", "expected", "associated", "different"),
      row("b", "expected", "associated", "expected"),
      row("c", null, "unassociated", null),
      row("d", null, "unknown", null),
    ] });
    expect(envelope.findings.mismatchSharePercent).toBe(33.33);
    expect(envelope.decision).toMatchObject({ score: 33.33, confidence: 0.75 });
  });

  it("marks a declared partial selection even when every supplied observation is known", () => {
    const envelope = scored({ ...base(), selectionState: "partial", rows: [row("a", null, "unassociated", null)] });
    expect(envelope.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_address_binding_observations" });
    expect(envelope.degraded).toHaveLength(1);
    expect(envelope.degraded[0]).toMatchObject({ code: "partial_data", confidence_penalty: 0 });
    expect(envelope.findings.selectionState).toBe("partial");
  });

  it("retains all unknown findings with a valid findings schema and no invented score", () => {
    const input = { ...base(), rows: [row("z_unknown", "target_z", "unknown", null), row("a_unknown", null, "unknown", null)] };
    const result = assessAddressBinding(input, now);
    expect(result.kind).toBe("not_scored");
    if (result.kind !== "not_scored") throw Error("Expected unscored binding report");
    expect(result).toEqual({
      kind: "not_scored",
      reason: "insufficient_evidence",
      findings: {
        scopeAlias: "selected_scope", capturedAt: 500, selectionState: "complete",
        basis: "supplied_selected_address_binding_expectations",
        rows: [
          { ...row("a_unknown", null, "unknown", null), classification: "unknown" },
          { ...row("z_unknown", "target_z", "unknown", null), classification: "unknown" },
        ],
        counts: {
          selected: 2, known: 0, unknown: 2, matchedAssociation: 0, matchedUnassociated: 0,
          missingAssociation: 0, unexpectedAssociation: 0, differentTarget: 0, mismatches: 0,
        },
        mismatchSharePercent: null,
      },
    });
    expect(AddressBindingFindings.parse(JSON.parse(JSON.stringify(result.findings)))).toEqual(result.findings);
    expect(result).not.toHaveProperty("envelope");
    expect(result.findings).not.toHaveProperty("score");
    expect(assessAddressBinding({ ...input, rows: [...input.rows].reverse() }, now)).toEqual(result);
  });

  it.each([
    row("a", "target", "associated", null),
    row("a", null, "unassociated", "target"),
    row("a", "target", "unknown", "target"),
  ])("rejects inconsistent observation target nullability: $observationState", value => {
    expect(AddressBindingInput.safeParse({ ...base(), rows: [value] }).success).toBe(false);
    expect(() => assessAddressBinding({ ...base(), rows: [value] }, now)).toThrow();
  });

  it("requires unique address aliases while rejecting raw and unexpected fields", () => {
    const value = row("a", "target", "associated", "target");
    for (const input of [
      { ...base(), rows: [value, { ...value, expectedTargetAlias: "different" }] },
      { ...base(), accountId: "123456789012" },
      { ...base(), allocation_ids: ["eipalloc-raw"] },
      ...["publicIp", "allocationId", "associationId", "instanceId", "networkInterfaceId", "tags"].map(key =>
        ({ ...base(), rows: [{ ...value, [key]: "raw-provider-field" }] })),
    ]) {
      expect(AddressBindingInput.safeParse(input).success).toBe(false);
    }
  });

  it("rejects malformed aliases, timestamps, basis, states and omitted explicit targets", () => {
    const value = row("a", "target", "associated", "target");
    for (const input of [
      { ...base(), scopeAlias: "" },
      { ...base(), scopeAlias: "s".repeat(49) },
      { ...base(), capturedAt: 0 },
      { ...base(), capturedAt: 1.5 },
      { ...base(), capturedAt: 4_102_444_801 },
      { ...base(), basis: "live_inventory" },
      { ...base(), selectionState: "unknown" },
      { ...base(), rows: [{ ...value, alias: "203.0.113.10" }] },
      { ...base(), rows: [{ ...value, alias: "a".repeat(49) }] },
      { ...base(), rows: [{ ...value, expectedTargetAlias: "target/path" }] },
      { ...base(), rows: [{ ...value, expectedTargetAlias: "e".repeat(49) }] },
      { ...base(), rows: [{ ...value, expectedTargetAlias: undefined }] },
      { ...base(), rows: [{ ...value, observedTargetAlias: "o".repeat(49) }] },
      { ...base(), rows: [{ ...value, observedTargetAlias: undefined }] },
      { ...base(), rows: [{ ...value, observationState: "attached" }] },
    ]) {
      expect(AddressBindingInput.safeParse(input).success).toBe(false);
    }
  });

  it("enforces a nonempty selection of at most 24 addresses", () => {
    expect(AddressBindingInput.safeParse({ ...base(), rows: [] }).success).toBe(false);
    expect(AddressBindingInput.safeParse({ ...base(), rows: Array.from({ length: 25 }, (_, index) => row("a" + index, null, "unassociated", null)) }).success).toBe(false);
  });

  it("rejects findings that misclassify known rows or add unrecognized evidence", () => {
    const findings = scored({ ...base(), rows: [row("a", null, "unassociated", null)] }).findings;
    expect(AddressBindingFindings.safeParse({ ...findings, rows: [{ ...findings.rows[0], classification: "missing_association" }] }).success).toBe(false);
    expect(AddressBindingFindings.safeParse({ ...findings, rows: [{ ...findings.rows[0], publicIp: "203.0.113.10" }] }).success).toBe(false);
    expect(AddressBindingFindings.safeParse({ ...findings, rawInventory: [] }).success).toBe(false);
  });

  it("returns identical complete envelopes across permutations without mutating the supplied rows", () => {
    const input = base();
    const unchanged = JSON.parse(JSON.stringify(input));
    const expected = scored(input);
    const permutations = [
      [...input.rows].reverse(),
      [...input.rows.slice(2), ...input.rows.slice(0, 2)],
      [input.rows[2]!, input.rows[0]!, input.rows[5]!, input.rows[3]!, input.rows[1]!, input.rows[4]!],
    ];
    for (const rows of permutations) expect(scored({ ...input, rows })).toEqual(expected);
    expect(input).toEqual(unchanged);
  });

  it("does not infer cost, onset, network health or executable remediation", () => {
    const envelope = scored();
    expect(envelope.impact.estimated_cost_usd).toBeNull();
    expect(envelope.impact.cost_model).toBeNull();
    expect(envelope.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(envelope.onset.detected).toBe(false);
    expect(envelope.join.edges).toEqual([]);
    expect(envelope.next_actions).toHaveLength(1);
    expect(envelope.next_actions[0]).toMatchObject({ command: "", api_call: "", mutating: false });
  });

  it("preserves 24 maximum-length bindings under the qualified publication bound", () => {
    const rows = Array.from({ length: 24 }, (_, index) => row(
      "a" + String(index).padStart(2, "0") + "x".repeat(45),
      "e" + String(index).padStart(2, "0") + "y".repeat(45),
      "associated",
      "o" + String(index).padStart(2, "0") + "z".repeat(45),
    ));
    const input = { ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, selectionState: "partial", rows };
    const envelope = scored(input);
    expect(envelope).toEqual(scored({ ...input, rows: [...rows].reverse() }));
    expect(envelope.findings.rows).toEqual(rows.map(value => ({ ...value, classification: "different_target" })));
    expect(envelope.findings.counts).toMatchObject({ selected: 24, known: 24, differentTarget: 24, mismatches: 24 });
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_address_binding_observations" });
    expect(envelope.impact.affected_resources).toEqual(rows.map(value => value.alias));
    expect(envelope).not.toHaveProperty("truncated");
    const checked = prepareQualifiedEnvelope(TOOL, envelope, AddressBindingFindings, 20_000);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    console.info("HUGR_BINDING_TOPOLOGY_VALIDITY " + JSON.stringify({
      tool: TOOL, rows: 24, inputBytes: Buffer.byteLength(JSON.stringify(input)),
      envelopeBytes: checked.utf8Bytes, providerCalls: 0,
    }));
  });
});
