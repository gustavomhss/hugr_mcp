import { describe, expect, it } from "vitest";
import { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  FirewallExceptionReferenceInput, FirewallExceptionReferenceFindings, assessFirewallExceptionReference, TOOL,
} from "./snapshot.js";

type Input = z.infer<typeof FirewallExceptionReferenceInput>;
type Findings = z.infer<typeof FirewallExceptionReferenceFindings>;
type Rule = Input["rules"]["records"][number];
type Condition = Rule["conditions"]["records"][number];
const now = () => new Date("2026-01-01T00:00:00Z");
function base(): Input {
  return {
    scopeAlias: "scope", teamAlias: "team", projectAlias: "project", capturedAt: 1000, basis: "supplied_literal_address_references",
    bypasses: { state: "complete", teamAlias: "team", projectAlias: "project", records: [
      { alias: "a", targetAlias: "alpha", action: "allow", noteAlias: "note_a", createdAt: 900 },
    ] },
    rules: { state: "complete", teamAlias: "team", projectAlias: "project", records: [
      { alias: "r_a", nameAlias: "name_a", active: true, action: "block", updatedAt: 900,
        conditions: { state: "complete", records: [{ alias: "c_a", kind: "address", targetAlias: "alpha", operator: "eq", negated: false }] } },
    ] },
  };
}
function manual(): Input {
  const input = base();
  input.bypasses.records = [
    { alias: "d", targetAlias: "charlie", action: "other", noteAlias: "note_d", createdAt: 1000 },
    { alias: "c", targetAlias: null, action: "unknown", noteAlias: "note_c", createdAt: null },
    { alias: "b", targetAlias: "bravo", action: "block", noteAlias: null, createdAt: 1100 },
    input.bypasses.records[0]!,
  ];
  input.rules.records = [
    { alias: "r_c", nameAlias: null, active: null, action: "deny", updatedAt: 1100,
      conditions: { state: "complete", records: [{ alias: "c_a", kind: "address", targetAlias: "bravo", operator: "eq", negated: false }] } },
    { alias: "r_b", nameAlias: "name_b", active: false, action: "unknown", updatedAt: null, conditions: { state: "unavailable", records: [] } },
    { ...input.rules.records[0]!, conditions: { state: "complete", records: [
      { alias: "c_b", kind: "other", targetAlias: null, operator: "unknown", negated: null },
      { alias: "c_a", kind: "address", targetAlias: "alpha", operator: "neq", negated: true },
    ] } },
  ];
  return input;
}
function manualExpected(): Findings {
  return {
    scopeAlias: "scope", teamAlias: "team", projectAlias: "project", capturedAt: 1000, basis: "supplied_literal_address_references",
    bypasses: { state: "complete", teamAlias: "team", projectAlias: "project", records: [
      { alias: "a", targetAlias: "alpha", action: "allow", noteAlias: "note_a", createdAt: 900, createdOffsetSeconds: -100,
        referencingRuleIndexes: [0], unknownRuleIndexes: [], reference: "referenced", reason: "known_reference" },
      { alias: "b", targetAlias: "bravo", action: "block", noteAlias: null, createdAt: 1100, createdOffsetSeconds: 100,
        referencingRuleIndexes: [], unknownRuleIndexes: [2], reference: "unknown", reason: "unresolved_rule_pairs" },
      { alias: "c", targetAlias: null, action: "unknown", noteAlias: "note_c", createdAt: null, createdOffsetSeconds: null,
        referencingRuleIndexes: [], unknownRuleIndexes: [0, 2], reference: "unknown", reason: "unresolved_rule_pairs" },
      { alias: "d", targetAlias: "charlie", action: "other", noteAlias: "note_d", createdAt: 1000, createdOffsetSeconds: 0,
        referencingRuleIndexes: [], unknownRuleIndexes: [], reference: "not_referenced", reason: "complete_no_reference" },
    ], scopeIdentity: "matched" },
    rules: { state: "complete", teamAlias: "team", projectAlias: "project", records: [
      { alias: "r_a", nameAlias: "name_a", active: true, action: "block", updatedAt: 900,
        conditions: { state: "complete", records: [
          { alias: "c_a", kind: "address", targetAlias: "alpha", operator: "neq", negated: true, equalBypassIndexes: [0], unknownBypassIndexes: [2] },
          { alias: "c_b", kind: "other", targetAlias: null, operator: "unknown", negated: null, equalBypassIndexes: [], unknownBypassIndexes: [] },
        ] }, updatedOffsetSeconds: -100, activity: "active_blocking", referencingBypassIndexes: [0], unknownBypassIndexes: [2] },
      { alias: "r_b", nameAlias: "name_b", active: false, action: "unknown", updatedAt: null, conditions: { state: "unavailable", records: [] },
        updatedOffsetSeconds: null, activity: "not_active_blocking", referencingBypassIndexes: [], unknownBypassIndexes: [] },
      { alias: "r_c", nameAlias: null, active: null, action: "deny", updatedAt: 1100,
        conditions: { state: "complete", records: [
          { alias: "c_a", kind: "address", targetAlias: "bravo", operator: "eq", negated: false, equalBypassIndexes: [1], unknownBypassIndexes: [2] },
        ] }, updatedOffsetSeconds: 100, activity: "unknown", referencingBypassIndexes: [], unknownBypassIndexes: [1, 2] },
    ], scopeIdentity: "matched" },
    summary: { bypasses: 4, referencedBypasses: 1, unreferencedBypasses: 1, unresolvedBypasses: 2, rules: 3,
      activeBlockingRules: 1, inactiveOrNonblockingRules: 1, unknownRuleActivity: 1, conditions: 3, equalConditionPairs: 2, unknownConditionPairs: 2 },
    referenceSharePercent: 50, comparisonCoverage: 1 / 2, dataQuality: "partial",
  };
}
function findings(input: unknown = manual()): Findings {
  const report = assessFirewallExceptionReference(input, now);
  return report.kind === "not_scored" ? report.findings : report.envelope.findings;
}
function scored(input: unknown = manual()) {
  const report = assessFirewallExceptionReference(input, now);
  if (report.kind !== "validated_candidate") throw Error("Expected scored literal references");
  const checked = prepareQualifiedEnvelope(TOOL, report.envelope, FirewallExceptionReferenceFindings);
  if (!checked.ok) throw Error(checked.reason);
  return report.envelope;
}

describe("offline firewall exception literal references", () => {
  it("retains complete hand-computed raw observations, independent relations and scoped findings", () => {
    expect(findings()).toEqual(manualExpected());
    expect(scored().decision).toMatchObject({ score: 50, confidence: 1 / 2, verdict: "partial_firewall_exception_references" });
  });

  it("retains a full nonempty unscored record after scope disagreement", () => {
    const input = manual(), expected = manualExpected();
    input.bypasses.teamAlias = null; input.bypasses.projectAlias = "wrong";
    input.rules.teamAlias = "wrong"; input.rules.projectAlias = null;
    expected.bypasses.teamAlias = null; expected.bypasses.projectAlias = "wrong"; expected.bypasses.scopeIdentity = "mismatch";
    expected.rules.teamAlias = "wrong"; expected.rules.projectAlias = null; expected.rules.scopeIdentity = "mismatch";
    for (const b of expected.bypasses.records) {
      b.referencingRuleIndexes = []; b.unknownRuleIndexes = [0, 1, 2]; b.reference = "unknown"; b.reason = "bypass_scope_mismatch";
    }
    for (const r of expected.rules.records) { r.referencingBypassIndexes = []; r.unknownBypassIndexes = [0, 1, 2, 3]; }
    expected.summary = { ...expected.summary, referencedBypasses: 0, unreferencedBypasses: 0, unresolvedBypasses: 4 };
    expected.referenceSharePercent = null; expected.comparisonCoverage = 0;
    expect(assessFirewallExceptionReference(input, now)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: expected });
  });

  it("produces a known zero only for a determinate no-reference", () => {
    const input = base(); input.bypasses.records[0]!.targetAlias = "different";
    expect(scored(input).decision).toMatchObject({ score: 0, confidence: 1, verdict: "no_observed_firewall_exception_references" });
    expect(findings(input)).toMatchObject({ dataQuality: "complete", summary: { unreferencedBypasses: 1, unresolvedBypasses: 0, equalConditionPairs: 0 } });
  });

  it("rounds only the reference share, retaining exact coverage fractions", () => {
    const input = base();
    input.bypasses.records.push({ ...input.bypasses.records[0]!, alias: "b", targetAlias: "bravo" }, { ...input.bypasses.records[0]!, alias: "c", targetAlias: "charlie" });
    expect(scored(input).decision).toMatchObject({ score: 33.33, confidence: 1 });
    input.bypasses.records.push({ ...input.bypasses.records[0]!, alias: "d", targetAlias: null });
    expect(scored(input).decision).toMatchObject({ score: 33.33, confidence: 3 / 4 });
  });

  it("retains every operator and negation without turning literal references into predicate evaluation", () => {
    for (const operator of ["eq", "neq", "in", "not_in", "other", "unknown"] as const) {
      for (const negated of [true, false, null]) {
        const input = base(); Object.assign(input.rules.records[0]!.conditions.records[0]!, { operator, negated });
        const result = findings(input);
        expect(result.bypasses.records[0]!.reference).toBe("referenced");
        expect(result.rules.records[0]!.conditions.records[0]).toMatchObject({ operator, negated, equalBypassIndexes: [0], unknownBypassIndexes: [] });
        expect(result.referenceSharePercent).toBe(100);
      }
    }
  });

  it("uses exact case-sensitive alias relations with false-component precedence", () => {
    const cases: Array<[Condition["kind"], string | null, string | null, "equal" | "negative" | "unknown"]> = [
      ["address", "alpha", "alpha", "equal"], ["address", "Alpha", "alpha", "negative"],
      ["address", "alpha", "bravo", "negative"], ["address", null, "alpha", "unknown"], ["address", "alpha", null, "unknown"],
      ["unknown", "alpha", "alpha", "unknown"], ["unknown", "alpha", "bravo", "negative"], ["unknown", null, null, "unknown"],
      ["other", "alpha", "alpha", "negative"], ["other", null, null, "negative"],
    ];
    for (const [kind, target, conditionTarget, status] of cases) {
      const input = base(); input.bypasses.records[0]!.targetAlias = target;
      Object.assign(input.rules.records[0]!.conditions.records[0]!, { kind, targetAlias: conditionTarget });
      const row = findings(input).rules.records[0]!.conditions.records[0]!;
      expect(row.equalBypassIndexes, JSON.stringify([kind, target, conditionTarget])).toEqual(status === "equal" ? [0] : []);
      expect(row.unknownBypassIndexes).toEqual(status === "unknown" ? [0] : []);
      expect(findings(input).bypasses.records[0]!.reference).toBe(status === "equal" ? "referenced" : status === "negative" ? "not_referenced" : "unknown");
    }
  });

  it("keeps inactive or known nonblocking activity decisive when another component is unknown", () => {
    const cases: Array<[boolean | null, Rule["action"], Findings["rules"]["records"][number]["activity"]]> = [
      [true, "block", "active_blocking"], [true, "deny", "active_blocking"], [true, "drop", "active_blocking"],
      [false, "unknown", "not_active_blocking"], [null, "allow", "not_active_blocking"], [null, "challenge", "not_active_blocking"],
      [null, "log", "not_active_blocking"], [null, "other", "not_active_blocking"], [true, "other", "not_active_blocking"],
      [true, "unknown", "unknown"], [null, "block", "unknown"], [null, "deny", "unknown"], [null, "unknown", "unknown"],
    ];
    for (const [active, action, activity] of cases) {
      const input = base(); Object.assign(input.rules.records[0]!, { active, action });
      const f = findings(input);
      expect(f.rules.records[0]!.activity, JSON.stringify([active, action])).toBe(activity);
      expect(f.rules.records[0]!.conditions.records[0]!.equalBypassIndexes).toEqual([0]);
      expect(f.bypasses.records[0]!.reference).toBe(activity === "active_blocking" ? "referenced" : activity === "not_active_blocking" ? "not_referenced" : "unknown");
    }
  });

  it("retains a known positive under partial condition and rule selections", () => {
    const input = base(); input.rules.state = "partial"; input.rules.records[0]!.conditions.state = "partial";
    expect(findings(input).bypasses.records[0]).toMatchObject({ reference: "referenced", reason: "known_reference", referencingRuleIndexes: [0] });
    expect(scored(input).decision).toMatchObject({ score: 100, confidence: 1 });
    expect(findings(input).dataQuality).toBe("partial");
  });

  it("does not treat partial nonmatching conditions as a complete absence", () => {
    const input = base(); input.rules.records[0]!.conditions.state = "partial"; input.bypasses.records[0]!.targetAlias = "different";
    const f = findings(input);
    expect(f.rules.records[0]!.conditions.records[0]).toMatchObject({ equalBypassIndexes: [], unknownBypassIndexes: [] });
    expect(f.bypasses.records[0]).toMatchObject({ reference: "unknown", reason: "unresolved_rule_pairs", unknownRuleIndexes: [0] });
    expect(f).toMatchObject({ referenceSharePercent: null, comparisonCoverage: 0 });
  });

  it("lets known inactive activity exclude a rule with unavailable conditions", () => {
    const input = base(); input.rules.records[0]!.active = false; input.rules.records[0]!.conditions = { state: "unavailable", records: [] };
    expect(findings(input).bypasses.records[0]).toMatchObject({ reference: "not_referenced", unknownRuleIndexes: [] });
    expect(scored(input).decision).toMatchObject({ score: 0, confidence: 1 });
  });

  it("lets complete negative literal evidence exclude a rule with unknown activity", () => {
    const input = base(); input.rules.records[0]!.active = null; input.rules.records[0]!.action = "unknown";
    input.rules.records[0]!.conditions.records[0]!.kind = "other"; input.rules.records[0]!.conditions.records[0]!.targetAlias = null;
    input.bypasses.records[0]!.targetAlias = null;
    expect(findings(input)).toMatchObject({ rules: { records: [{ activity: "unknown" }] }, summary: { unreferencedBypasses: 1, unknownRuleActivity: 1 }, referenceSharePercent: 0 });
    input.rules.records[0]!.conditions.records = [];
    expect(findings(input).bypasses.records[0]!.reference).toBe("not_referenced");
  });

  it("distinguishes complete, partial and unavailable empty conditions", () => {
    for (const state of ["complete", "partial", "unavailable"] as const) {
      const input = base(); input.rules.records[0]!.conditions = { state, records: [] };
      expect(findings(input).bypasses.records[0]!.reference).toBe(state === "complete" ? "not_referenced" : "unknown");
    }
  });

  it("keeps partial rule selection from converting pair negatives into overall absence", () => {
    const input = base(); input.rules.state = "partial"; input.bypasses.records[0]!.targetAlias = "other";
    expect(findings(input).bypasses.records[0]).toMatchObject({ referencingRuleIndexes: [], unknownRuleIndexes: [], reference: "unknown", reason: "partial_rule_selection" });
  });

  it("gives known no-reference for matched complete-empty rules even with an unknown target", () => {
    const input = base(); input.rules.records = []; input.bypasses.records[0]!.targetAlias = null;
    expect(scored(input).decision).toMatchObject({ score: 0, confidence: 1 });
    expect(findings(input).bypasses.records[0]).toMatchObject({ reference: "not_referenced", reason: "complete_no_reference" });
    input.rules.state = "partial";
    expect(findings(input).bypasses.records[0]).toMatchObject({ reference: "unknown", reason: "partial_rule_selection" });
  });

  it("retains unavailable rules distinctly from empty complete or partial selections", () => {
    const input = base(); input.rules = { state: "unavailable", teamAlias: null, projectAlias: null, records: [] };
    expect(findings(input).bypasses.records[0]).toMatchObject({ reference: "unknown", reason: "rule_source_unavailable", referencingRuleIndexes: [], unknownRuleIndexes: [] });
    expect(findings(input)).toMatchObject({ summary: { bypasses: 1, rules: 0, unresolvedBypasses: 1 }, referenceSharePercent: null, comparisonCoverage: 0 });
  });

  it("does not drop accepted exception rows when their selection is partial", () => {
    const input = base(); input.bypasses.state = "partial";
    expect(findings(input)).toMatchObject({ summary: { bypasses: 1, referencedBypasses: 1 }, comparisonCoverage: 1, dataQuality: "partial" });
  });

  it.each([
    [null, "wrong", "team", "project", "mismatch", "matched", "bypass_scope_mismatch"],
    ["team", "project", "wrong", null, "matched", "mismatch", "rule_scope_mismatch"],
    [null, "project", "wrong", null, "unknown", "mismatch", "rule_scope_mismatch"],
    ["wrong", null, null, "project", "mismatch", "unknown", "bypass_scope_mismatch"],
    [null, "project", "team", "project", "unknown", "matched", "bypass_scope_unknown"],
    ["team", "project", "team", null, "matched", "unknown", "rule_scope_unknown"],
    [null, null, null, null, "unknown", "unknown", "bypass_scope_unknown"],
  ] as const)("retains independent collection identity and precedence for %s / %s / %s / %s", (bt, bp, rt, rp, bs, rs, reason) => {
    const input = base(); Object.assign(input.bypasses, { teamAlias: bt, projectAlias: bp }); Object.assign(input.rules, { teamAlias: rt, projectAlias: rp });
    input.rules.records[0]!.active = false;
    const f = findings(input);
    expect(f.bypasses.scopeIdentity).toBe(bs); expect(f.rules.scopeIdentity).toBe(rs);
    expect(f.bypasses.records[0]).toMatchObject({ reference: "unknown", reason, referencingRuleIndexes: [], unknownRuleIndexes: [0] });
    expect(f.rules.records[0]).toMatchObject({ activity: "not_active_blocking", referencingBypassIndexes: [], unknownBypassIndexes: [0] });
    expect(f.rules.records[0]!.conditions.records[0]!.equalBypassIndexes).toEqual([0]);
  });

  it("checks collection scope case-sensitively and before a complete-empty no-reference", () => {
    const input = base(); input.rules.records = []; input.rules.teamAlias = "Team";
    expect(findings(input).bypasses.records[0]).toMatchObject({ reference: "unknown", reason: "rule_scope_mismatch" });
    input.rules.teamAlias = "team"; input.rules.projectAlias = null;
    expect(findings(input).bypasses.records[0]!.reason).toBe("rule_scope_unknown");
  });

  it("keeps source-unavailable reason ahead of scope uncertainty", () => {
    const input = base(); input.bypasses.teamAlias = "wrong"; input.rules = { state: "unavailable", teamAlias: null, projectAlias: null, records: [] };
    expect(findings(input).bypasses.records[0]!.reason).toBe("rule_source_unavailable");
  });

  it("sorts each independent namespace and preserves input without collapsing repeated targets", () => {
    const input = manual(), original = structuredClone(input), expected = manualExpected();
    expect(findings(input)).toEqual(expected); expect(input).toEqual(original);
    input.bypasses.records.reverse(); input.rules.records.reverse(); input.rules.records.forEach(r => r.conditions.records.reverse());
    expect(findings(input)).toEqual(expected);
    const repeated = base(); repeated.bypasses.records.push({ ...repeated.bypasses.records[0]!, alias: "r_a" });
    repeated.rules.records[0]!.conditions.records.push({ ...repeated.rules.records[0]!.conditions.records[0]!, alias: "r_a" });
    expect(findings(repeated)).toMatchObject({ summary: { bypasses: 2, conditions: 2, equalConditionPairs: 4, referencedBypasses: 2 } });
    expect(findings(repeated).rules.records[0]!.conditions.records.map(c => c.equalBypassIndexes)).toEqual([[0, 1], [0, 1]]);
  });

  it("uses ASCII order for indexes across bypass, rule and condition rows", () => {
    const input = base(), labels = ["a", "Z", "A", "_"];
    input.bypasses.records = labels.map(alias => ({ ...input.bypasses.records[0]!, alias }));
    input.rules.records = labels.map(alias => ({ ...input.rules.records[0]!, alias, conditions: { state: "complete", records: labels.map(alias => ({ ...input.rules.records[0]!.conditions.records[0]!, alias })) } }));
    const f = findings(input);
    expect(f.bypasses.records.map(b => b.alias)).toEqual(["A", "Z", "_", "a"]);
    expect(f.rules.records.map(r => r.alias)).toEqual(["A", "Z", "_", "a"]);
    expect(f.rules.records[0]!.conditions.records.map(c => c.alias)).toEqual(["A", "Z", "_", "a"]);
    expect(f.bypasses.records.map(b => b.referencingRuleIndexes)).toEqual(Array(4).fill([0, 1, 2, 3]));
  });

  it("makes all known negative pairs recoverable and indexes positives and unknowns in both directions", () => {
    const f = findings();
    const relations = f.bypasses.records.map(b => f.rules.records.map((_, ri) => b.referencingRuleIndexes.includes(ri) ? "positive" : b.unknownRuleIndexes.includes(ri) ? "unknown" : "negative"));
    expect(relations).toEqual([
      ["positive", "negative", "negative"], ["negative", "negative", "unknown"],
      ["unknown", "negative", "unknown"], ["negative", "negative", "negative"],
    ]);
    for (const [bi, row] of relations.entries()) for (const [ri, relation] of row.entries()) {
      expect(f.rules.records[ri]!.referencingBypassIndexes.includes(bi)).toBe(relation === "positive");
      expect(f.rules.records[ri]!.unknownBypassIndexes.includes(bi)).toBe(relation === "unknown");
    }
    const raw = f.rules.records.flatMap(r => r.conditions.records.map(c => f.bypasses.records.map((_, bi) => c.equalBypassIndexes.includes(bi) ? "equal" : c.unknownBypassIndexes.includes(bi) ? "unknown" : "negative")));
    expect(raw).toEqual([["equal", "negative", "unknown", "negative"], ["negative", "negative", "negative", "negative"], ["negative", "equal", "unknown", "negative"]]);
  });

  it("preserves future and extreme signed times without a staleness or applicability inference", () => {
    const input = base(); input.capturedAt = 1; input.bypasses.records[0]!.createdAt = 4_102_444_800; input.rules.records[0]!.updatedAt = 4_102_444_800;
    const future = findings(input);
    expect(future.bypasses.records[0]!.createdOffsetSeconds).toBe(4_102_444_799);
    expect(future.rules.records[0]!.updatedOffsetSeconds).toBe(4_102_444_799);
    expect(future).toMatchObject({ referenceSharePercent: 100, comparisonCoverage: 1, dataQuality: "partial" });
    input.capturedAt = 4_102_444_800; input.bypasses.records[0]!.createdAt = 1; input.rules.records[0]!.updatedAt = 1;
    expect(findings(input).bypasses.records[0]!.createdOffsetSeconds).toBe(-4_102_444_799);
    expect(findings(input).rules.records[0]!.updatedOffsetSeconds).toBe(-4_102_444_799);
    expect(findings(input).dataQuality).toBe("complete");
  });

  it("keeps known other categories distinct from unknown metadata", () => {
    const input = base(); input.bypasses.records[0]!.action = "other"; input.rules.records[0]!.conditions.records[0]!.operator = "other";
    expect(findings(input)).toMatchObject({ referenceSharePercent: 100, dataQuality: "complete" });
    input.rules.records[0]!.conditions.records[0]!.kind = "other";
    expect(findings(input)).toMatchObject({ referenceSharePercent: 0, dataQuality: "complete" });
    input.rules.records[0]!.action = "other";
    expect(findings(input).rules.records[0]!.activity).toBe("not_active_blocking");
  });

  it("separates full numerical coverage from independent contextual gaps", () => {
    const variants: Array<(s: Input) => void> = [
      s => { s.bypasses.state = "partial"; }, s => { s.rules.state = "partial"; },
      s => { s.bypasses.records[0]!.noteAlias = null; }, s => { s.bypasses.records[0]!.action = "unknown"; },
      s => { s.bypasses.records[0]!.createdAt = null; }, s => { s.rules.records[0]!.nameAlias = null; },
      s => { s.rules.records[0]!.updatedAt = null; }, s => { s.rules.records[0]!.conditions.state = "partial"; },
      s => { s.rules.records[0]!.conditions.records[0]!.operator = "unknown"; },
      s => { s.rules.records[0]!.conditions.records[0]!.negated = null; },
    ];
    for (const mutate of variants) {
      const input = base(); mutate(input);
      expect(scored(input).decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_firewall_exception_references" });
      expect(findings(input).dataQuality).toBe("partial");
    }
  });

  it("preserves a complete empty denominator without inventing a score or zero coverage", () => {
    const input = base(); input.bypasses.records = []; input.rules.records = [];
    expect(assessFirewallExceptionReference(input, now)).toMatchObject({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      referenceSharePercent: null, comparisonCoverage: null, dataQuality: "complete", summary: { bypasses: 0, rules: 0, conditions: 0, equalConditionPairs: 0, unknownConditionPairs: 0 },
    } });
  });

  it("marks quality unavailable only when both collections are unavailable", () => {
    const input = base(); input.bypasses = { state: "unavailable", teamAlias: null, projectAlias: null, records: [] };
    input.rules = { state: "unavailable", teamAlias: null, projectAlias: null, records: [] };
    expect(findings(input)).toMatchObject({ dataQuality: "unavailable", referenceSharePercent: null, comparisonCoverage: null });
    input.bypasses = { state: "complete", teamAlias: "team", projectAlias: "project", records: [] };
    expect(findings(input).dataQuality).toBe("partial");
  });

  it("rejects unsupported input, malformed fields, duplicates and cardinality excess", () => {
    const variants: Array<(s: any) => void> = [
      s => { s.extra = true; }, s => { s.scopeAlias = ""; }, s => { s.teamAlias = "raw/team"; }, s => { s.projectAlias = "p".repeat(49); },
      s => { s.capturedAt = 0; }, s => { s.capturedAt = 1.5; }, s => { s.capturedAt = 4_102_444_801; }, s => { s.basis = "risk"; },
      s => { s.bypasses.state = "denied"; }, s => { delete s.rules.teamAlias; }, s => { s.bypasses.extra = []; },
      s => { s.bypasses.records[0].ip = "192.0.2.1"; }, s => { s.bypasses.records[0].targetAlias = "192.0.2.1"; },
      s => { s.bypasses.records[0].action = "execute"; }, s => { s.bypasses.records[0].createdAt = -1; },
      s => { s.bypasses.records.push(structuredClone(s.bypasses.records[0])); },
      s => { s.bypasses.records = Array.from({ length: 9 }, (_, i) => ({ ...s.bypasses.records[0], alias: "b" + i })); },
      s => { s.rules.records.push(structuredClone(s.rules.records[0])); },
      s => { s.rules.records = Array.from({ length: 9 }, (_, i) => ({ ...s.rules.records[0], alias: "r" + i })); },
      s => { s.rules.records[0].active = "false"; }, s => { s.rules.records[0].updatedAt = NaN; },
      s => { s.rules.records[0].expression = "raw"; }, s => { s.rules.records[0].conditions.extra = true; },
      s => { s.rules.records[0].conditions.records.push(structuredClone(s.rules.records[0].conditions.records[0])); },
      s => { s.rules.records[0].conditions.records = Array.from({ length: 5 }, (_, i) => ({ ...s.rules.records[0].conditions.records[0], alias: "c" + i })); },
      s => { s.rules.records[0].conditions.records[0].kind = "ip"; }, s => { s.rules.records[0].conditions.records[0].operator = "regex"; },
      s => { s.rules.records[0].conditions.records[0].negated = "false"; }, s => { delete s.rules.records[0].conditions.records[0].targetAlias; },
      s => { s.rules.records[0].conditions.records[0].value = "raw"; },
    ];
    for (const [i, mutate] of variants.entries()) {
      const input = base(); mutate(input);
      expect(FirewallExceptionReferenceInput.safeParse(input).success, "input mutation " + i).toBe(false);
      expect(() => assessFirewallExceptionReference(input, now)).toThrow();
    }
  });

  it("requires unavailable sources to retain empty records and unknown collection identities", () => {
    for (const key of ["bypasses", "rules"] as const) {
      const input = base(); input[key].state = "unavailable";
      expect(FirewallExceptionReferenceInput.safeParse(input).success).toBe(false);
      input[key].records = [];
      for (const [teamAlias, projectAlias] of [["team", null], [null, "project"]] as const) {
        Object.assign(input[key], { teamAlias, projectAlias });
        expect(FirewallExceptionReferenceInput.safeParse(input).success).toBe(false);
      }
    }
    const input = base(); input.rules.records[0]!.conditions.state = "unavailable";
    expect(FirewallExceptionReferenceInput.safeParse(input).success).toBe(false);
  });

  it("rejects forged references, reciprocal indexes, reasons, counts, offsets and canonical order", () => {
    const variants: Array<(f: Findings) => void> = [
      f => { f.bypasses.scopeIdentity = "unknown"; }, f => { f.rules.scopeIdentity = "mismatch"; },
      f => { f.bypasses.records[0]!.createdOffsetSeconds = 100; }, f => { f.rules.records[0]!.updatedOffsetSeconds = null; },
      f => { f.bypasses.records[0]!.reference = "not_referenced"; }, f => { f.bypasses.records[1]!.reason = "partial_rule_selection"; },
      f => { f.bypasses.records[0]!.referencingRuleIndexes = []; }, f => { f.bypasses.records[0]!.unknownRuleIndexes = [0]; },
      f => { f.bypasses.records[2]!.unknownRuleIndexes.reverse(); }, f => { f.bypasses.records[2]!.unknownRuleIndexes = [0, 0, 2]; },
      f => { f.rules.records[0]!.referencingBypassIndexes = [0, 3]; }, f => { f.rules.records[2]!.unknownBypassIndexes = []; },
      f => { f.rules.records[1]!.activity = "unknown"; }, f => { f.rules.records[0]!.conditions.records[0]!.equalBypassIndexes = []; },
      f => { f.rules.records[0]!.conditions.records[0]!.unknownBypassIndexes = [1, 2]; },
      f => { f.summary.bypasses = 3; }, f => { f.summary.referencedBypasses = 2; }, f => { f.summary.unreferencedBypasses = 0; },
      f => { f.summary.unresolvedBypasses = 0; }, f => { f.summary.rules = 2; }, f => { f.summary.activeBlockingRules = 2; },
      f => { f.summary.inactiveOrNonblockingRules = 0; }, f => { f.summary.unknownRuleActivity = 0; }, f => { f.summary.conditions = 2; },
      f => { f.summary.equalConditionPairs = 1; }, f => { f.summary.unknownConditionPairs = 0; },
      f => { f.referenceSharePercent = 25; }, f => { f.comparisonCoverage = 1; }, f => { f.dataQuality = "complete"; },
      f => { f.bypasses.records.reverse(); }, f => { f.rules.records.reverse(); }, f => { f.rules.records[0]!.conditions.records.reverse(); },
      f => { f.rules.state = "unavailable"; }, f => { f.rules.teamAlias = "other"; },
    ];
    for (const [i, mutate] of variants.entries()) {
      const f = manualExpected(); mutate(f);
      expect(FirewallExceptionReferenceFindings.safeParse(f).success, "finding mutation " + i).toBe(false);
    }
    expect(FirewallExceptionReferenceFindings.safeParse(manualExpected()).success).toBe(true);
    expect(FirewallExceptionReferenceFindings.safeParse({ ...manualExpected(), extra: true }).success).toBe(false);
  });

  it("retains dense, degraded, sparse, mixed and unscored full-bound evidence under the canonical cap", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const dense = base(); dense.scopeAlias = "s".repeat(48); dense.teamAlias = "t".repeat(48); dense.projectAlias = "p".repeat(48); dense.capturedAt = 4_102_444_800;
    dense.bypasses = { state: "complete", teamAlias: dense.teamAlias, projectAlias: dense.projectAlias, records: Array.from({ length: 8 }, (_, i) => ({
      alias: alias("b", i), targetAlias: "x".repeat(48), action: "challenge", noteAlias: alias("n", i), createdAt: 1,
    })) };
    dense.rules = { state: "complete", teamAlias: dense.teamAlias, projectAlias: dense.projectAlias, records: Array.from({ length: 8 }, (_, i) => ({
      alias: alias("r", i), nameAlias: alias("n", i), active: true, action: "block", updatedAt: 1,
      conditions: { state: "complete", records: Array.from({ length: 4 }, (_, j) => ({ alias: alias("c", j), kind: "address", targetAlias: "x".repeat(48), operator: "not_in", negated: false })) },
    })) };
    const measure = (input: Input) => {
      const envelope = scored(input), checked = prepareQualifiedEnvelope(TOOL, envelope, FirewallExceptionReferenceFindings, 20_000);
      if (!checked.ok) throw Error(checked.reason);
      expect(checked.utf8Bytes).toBeLessThan(20_000);
      expect(envelope.findings.bypasses.records).toHaveLength(8); expect(envelope.findings.rules.records).toHaveLength(8);
      for (const r of envelope.findings.rules.records) expect(r.conditions.records).toHaveLength(4);
      return checked.utf8Bytes;
    };
    const denseBytes = measure(dense);
    expect(findings(dense)).toMatchObject({ dataQuality: "complete", referenceSharePercent: 100, comparisonCoverage: 1, summary: { conditions: 32, equalConditionPairs: 256, unknownConditionPairs: 0 } });
    const degraded = structuredClone(dense); degraded.bypasses.state = "partial"; degraded.rules.state = "partial"; degraded.rules.records.forEach(r => { r.conditions.state = "partial"; });
    const degradedDenseBytes = measure(degraded);
    const sparse = structuredClone(dense);
    for (const b of sparse.bypasses.records) { b.targetAlias = null; b.noteAlias = null; b.createdAt = null; b.action = "unknown"; }
    for (const r of sparse.rules.records) {
      r.active = false; r.action = "unknown"; r.nameAlias = null; r.updatedAt = null;
      for (const c of r.conditions.records) { c.kind = "unknown"; c.targetAlias = null; c.operator = "unknown"; c.negated = null; }
    }
    const sparseBytes = measure(sparse);
    expect(findings(sparse)).toMatchObject({ referenceSharePercent: 0, comparisonCoverage: 1, summary: { unreferencedBypasses: 8, equalConditionPairs: 0, unknownConditionPairs: 256 } });
    const mixed = structuredClone(dense); mixed.capturedAt = 1; mixed.rules.state = "partial"; mixed.bypasses.records[0]!.targetAlias = null;
    for (const b of mixed.bypasses.records) b.createdAt = 4_102_444_800;
    for (const r of mixed.rules.records) r.updatedAt = 4_102_444_800;
    mixed.rules.records[0]!.active = null;
    const mixedBytes = measure(mixed);
    expect(findings(mixed)).toMatchObject({ referenceSharePercent: 100, comparisonCoverage: 7 / 8, summary: { referencedBypasses: 7, unresolvedBypasses: 1, unknownConditionPairs: 32 } });
    const unscored = structuredClone(dense); unscored.bypasses.teamAlias = "u".repeat(48); unscored.bypasses.projectAlias = null;
    const report = assessFirewallExceptionReference(unscored, now);
    if (report.kind !== "not_scored") throw Error("Expected a complete unscored record");
    const unscoredBytes = Buffer.byteLength(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: report.findings }));
    expect(unscoredBytes).toBeLessThan(20_000);
    expect(report.findings).toMatchObject({ referenceSharePercent: null, comparisonCoverage: 0, summary: { bypasses: 8, rules: 8, conditions: 32, unresolvedBypasses: 8, equalConditionPairs: 256 } });
    console.info("HUGR_FIREWALL_EXCEPTION_REFERENCE_BOUND " + JSON.stringify({
      tool: TOOL, bypasses: 8, rules: 8, conditionsPerRule: 4, rulePairDomain: 64, conditionPairDomain: 256, aliasLength: 48,
      inputBytes: Buffer.byteLength(JSON.stringify(dense)), denseBytes, degradedDenseBytes, sparseBytes, mixedBytes, unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
