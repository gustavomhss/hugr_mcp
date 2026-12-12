import { describe, expect, it } from "vitest";
import { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  FirewallControlComparisonInput, FirewallControlComparisonFindings, assessFirewallControlComparison, TOOL,
} from "./snapshot.js";

type Input = z.infer<typeof FirewallControlComparisonInput>;
type Findings = z.infer<typeof FirewallControlComparisonFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const missingAttack = (outcome: "confirmed_absent" | "unknown", state: Input["attackMode"]["state"] = "complete"): Input["attackMode"] => ({
  state, outcome, returnedTeamAlias: null, returnedProjectAlias: null, enabled: null, enabledAt: null, disabledAt: null,
});
const missingConfiguration = (outcome: "confirmed_absent" | "unknown", state: Input["configuration"]["state"] = "complete"): Input["configuration"] => ({
  state, outcome, returnedTeamAlias: null, returnedProjectAlias: null, configAlias: null,
  firewallEnabled: null, managedRulesetEnabled: null, updatedAt: null,
});
function base(): Input {
  return {
    scopeAlias: "scope", teamAlias: "team", projectAlias: "project", capturedAt: 1000,
    basis: "supplied_firewall_control_expectations",
    expectations: { attackMode: "disabled", firewall: "enabled", managedRuleset: "disabled" },
    attackMode: { state: "complete", outcome: "found", returnedTeamAlias: "team", returnedProjectAlias: "project", enabled: false, enabledAt: 100, disabledAt: 900 },
    configuration: { state: "complete", outcome: "found", returnedTeamAlias: "team", returnedProjectAlias: "project", configAlias: "config", firewallEnabled: true, managedRulesetEnabled: false, updatedAt: 950 },
    rules: { state: "complete", teamAlias: "team", projectAlias: "project", records: [
      { alias: "b", nameAlias: "rule_b", conditionAlias: "condition_b", action: "block", active: false },
      { alias: "a", nameAlias: "rule_a", conditionAlias: "condition_a", action: "challenge", active: true },
    ] },
    bypasses: { state: "complete", teamAlias: "team", projectAlias: "project", records: [
      { alias: "a", targetAlias: "target_a", action: "allow", noteAlias: "note_a", createdAt: 800 },
    ] },
  };
}
function manual(): Input {
  const s = base();
  s.configuration.firewallEnabled = false;
  s.configuration.managedRulesetEnabled = null;
  s.rules.records.push({ alias: "c", nameAlias: null, conditionAlias: null, action: "other", active: null });
  s.bypasses = { state: "partial", teamAlias: "other_team", projectAlias: null, records: [
    { alias: "z", targetAlias: null, action: "other", noteAlias: "note_z", createdAt: 1100 },
    s.bypasses.records[0]!,
  ] };
  return s;
}
function manualExpected(s: Input = manual()): Findings {
  return {
    scopeAlias: "scope", teamAlias: "team", projectAlias: "project", capturedAt: 1000,
    basis: "supplied_firewall_control_expectations", expectations: s.expectations,
    attackMode: { ...s.attackMode, teamIdentity: "matched", projectIdentity: "matched", enabledOffsetSeconds: -900, disabledOffsetSeconds: -100 },
    configuration: { ...s.configuration, teamIdentity: "matched", projectIdentity: "matched", updatedOffsetSeconds: -50 },
    rules: { state: "complete", teamAlias: "team", projectAlias: "project", records: [
      s.rules.records[1]!, s.rules.records[0]!, s.rules.records[2]!,
    ], scopeIdentity: "matched" },
    bypasses: { state: "partial", teamAlias: "other_team", projectAlias: null, records: [
      { ...s.bypasses.records[1]!, createdOffsetSeconds: -200 },
      { ...s.bypasses.records[0]!, createdOffsetSeconds: 100 },
    ], scopeIdentity: "mismatch" },
    comparisons: {
      attackMode: { comparison: "match", reason: "comparable" },
      firewall: { comparison: "mismatch", reason: "comparable" },
      managedRuleset: { comparison: "unknown", reason: "value_unknown" },
    },
    summary: {
      requestedControls: 3, comparableControls: 2, matchingControls: 1, differentControls: 1,
      unknownControls: 1, notRequestedControls: 0, rules: 3, activeRules: 1, inactiveRules: 1, unknownRuleActivity: 1, bypassEntries: 2,
    },
    deviationSharePercent: 50, comparisonCoverage: 2 / 3, dataQuality: "partial",
  };
}
function findings(input: unknown = manual()): Findings {
  const report = assessFirewallControlComparison(input, now);
  return report.kind === "not_scored" ? report.findings : report.envelope.findings;
}
function scored(input: unknown = manual()) {
  const report = assessFirewallControlComparison(input, now);
  if (report.kind !== "validated_candidate") throw Error("Expected a scored control comparison");
  const checked = prepareQualifiedEnvelope(TOOL, report.envelope, FirewallControlComparisonFindings);
  if (!checked.ok) throw Error(checked.reason);
  return report.envelope;
}

describe("offline firewall control comparison", () => {
  it("retains the complete manual findings with scoped comparisons and independent context", () => {
    expect(findings()).toEqual(manualExpected());
    expect(scored().decision).toMatchObject({ score: 50, confidence: 2 / 3, verdict: "partial_firewall_control_comparison" });
  });

  it("preserves known false and permits an explicit disabled expectation with a real zero score", () => {
    const input = base();
    const result = scored(input);
    expect(result.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_firewall_control_agreement" });
    expect(result.findings).toMatchObject({ dataQuality: "complete", summary: { requestedControls: 3, comparableControls: 3, matchingControls: 3, differentControls: 0 } });
    expect(result.findings.attackMode.enabled).toBe(false);
    expect(result.findings.configuration.managedRulesetEnabled).toBe(false);
  });

  it("rounds only the descriptive share while retaining exact coverage fractions", () => {
    const input = base(); input.configuration.firewallEnabled = false;
    expect(scored(input).decision).toMatchObject({ score: 33.33, confidence: 1 });
    input.configuration.managedRulesetEnabled = null;
    expect(scored(input).decision).toMatchObject({ score: 50, confidence: 2 / 3 });
  });

  it("keeps three requested controls independent despite sharing the configuration lookup", () => {
    const input = base(); input.attackMode.enabled = null;
    input.configuration.firewallEnabled = false;
    expect(findings(input).comparisons).toEqual({
      attackMode: { comparison: "unknown", reason: "value_unknown" },
      firewall: { comparison: "mismatch", reason: "comparable" },
      managedRuleset: { comparison: "match", reason: "comparable" },
    });
    input.configuration.managedRulesetEnabled = null;
    expect(scored(input).decision).toMatchObject({ score: 100, confidence: 1 / 3 });
  });

  it.each([
    ["wrong", "project", "team_identity_mismatch", "mismatch", "matched"],
    ["team", "wrong", "project_identity_mismatch", "matched", "mismatch"],
    ["wrong", "wrong", "team_identity_mismatch", "mismatch", "mismatch"],
    ["wrong", null, "team_identity_mismatch", "mismatch", "unknown"],
    [null, "wrong", "project_identity_mismatch", "unknown", "mismatch"],
    [null, null, "team_identity_unknown", "unknown", "unknown"],
    [null, "project", "team_identity_unknown", "unknown", "matched"],
    ["team", null, "project_identity_unknown", "matched", "unknown"],
  ] as const)("keeps both identity witnesses and reason precedence for %s / %s", (team, project, reason, teamIdentity, projectIdentity) => {
    const input = base();
    input.configuration.returnedTeamAlias = team; input.configuration.returnedProjectAlias = project;
    const f = findings(input);
    expect(f.configuration).toMatchObject({ teamIdentity, projectIdentity, firewallEnabled: true, managedRulesetEnabled: false });
    expect(f.comparisons.firewall).toEqual({ comparison: "unknown", reason });
    expect(f.comparisons.managedRuleset).toEqual({ comparison: "unknown", reason });
    expect(f.comparisons.attackMode).toEqual({ comparison: "match", reason: "comparable" });
    expect(f.summary).toMatchObject({ comparableControls: 1, unknownControls: 2 });
  });

  it("applies the same identity checks to attack mode without borrowing the configuration identity", () => {
    const input = base(); input.attackMode.returnedTeamAlias = null; input.attackMode.returnedProjectAlias = "other";
    expect(findings(input)).toMatchObject({
      attackMode: { teamIdentity: "unknown", projectIdentity: "mismatch" },
      comparisons: { attackMode: { comparison: "unknown", reason: "project_identity_mismatch" } },
      summary: { comparableControls: 2, matchingControls: 2, unknownControls: 1 },
    });
  });

  it("compares identities exactly and case-sensitively", () => {
    const input = base(); input.configuration.returnedTeamAlias = "Team";
    expect(findings(input).comparisons.firewall.reason).toBe("team_identity_mismatch");
    input.configuration.returnedTeamAlias = "team"; input.configuration.returnedProjectAlias = "Project";
    expect(findings(input).comparisons.firewall.reason).toBe("project_identity_mismatch");
  });

  it.each([
    ["confirmed_absent", "complete", "lookup_absent"],
    ["unknown", "complete", "lookup_unknown"],
    ["unknown", "unavailable", "source_unavailable"],
  ] as const)("distinguishes %s configuration in a %s source", (outcome, state, reason) => {
    const input = base(); input.configuration = missingConfiguration(outcome, state);
    const f = findings(input);
    expect(f.configuration).toMatchObject({ outcome, firewallEnabled: null, managedRulesetEnabled: null, teamIdentity: "not_applicable", projectIdentity: "not_applicable", updatedOffsetSeconds: null });
    expect(f.comparisons.firewall).toEqual({ comparison: "unknown", reason });
    expect(f.comparisons.managedRuleset).toEqual({ comparison: "unknown", reason });
    expect(f.summary).toMatchObject({ comparableControls: 1, differentControls: 0, unknownControls: 2 });
    expect(f.dataQuality).toBe("partial");
  });

  it("retains not_requested before missing, unknown, mismatched or unavailable evidence", () => {
    const variants: Input["attackMode"][] = [
      missingAttack("confirmed_absent"), missingAttack("unknown"),
      missingAttack("unknown", "unavailable"), { ...base().attackMode, returnedTeamAlias: "other" },
    ];
    for (const attackMode of variants) {
      const input = base(); input.attackMode = attackMode; input.expectations.attackMode = "not_requested";
      expect(findings(input).comparisons.attackMode).toEqual({ comparison: "not_requested", reason: "not_requested" });
      expect(findings(input).summary).toMatchObject({ requestedControls: 2, comparableControls: 2, unknownControls: 0, notRequestedControls: 1 });
    }
  });

  it("returns complete unscored findings when all controls are explicitly unrequested", () => {
    const input = base(); input.expectations = { attackMode: "not_requested", firewall: "not_requested", managedRuleset: "not_requested" };
    const report = assessFirewallControlComparison(input, now);
    expect(report.kind).toBe("not_scored");
    const f = findings(input);
    expect(f).toMatchObject({ summary: { requestedControls: 0, comparableControls: 0, unknownControls: 0, notRequestedControls: 3 }, deviationSharePercent: null, comparisonCoverage: null, dataQuality: "complete" });
    expect(f.rules.records).toHaveLength(2); expect(f.bypasses.records).toHaveLength(1);
    expect(f.comparisons).toEqual({
      attackMode: { comparison: "not_requested", reason: "not_requested" },
      firewall: { comparison: "not_requested", reason: "not_requested" },
      managedRuleset: { comparison: "not_requested", reason: "not_requested" },
    });
  });

  it("keeps complete raw flags and inventory evidence when both lookup scopes prevent all comparisons", () => {
    const input = manual(), expected = manualExpected(input);
    input.attackMode.returnedTeamAlias = "wrong"; input.attackMode.returnedProjectAlias = null;
    input.configuration.returnedTeamAlias = null; input.configuration.returnedProjectAlias = "wrong";
    expected.attackMode.returnedTeamAlias = "wrong"; expected.attackMode.returnedProjectAlias = null;
    expected.attackMode.teamIdentity = "mismatch"; expected.attackMode.projectIdentity = "unknown";
    expected.configuration.returnedTeamAlias = null; expected.configuration.returnedProjectAlias = "wrong";
    expected.configuration.teamIdentity = "unknown"; expected.configuration.projectIdentity = "mismatch";
    expected.comparisons = {
      attackMode: { comparison: "unknown", reason: "team_identity_mismatch" },
      firewall: { comparison: "unknown", reason: "project_identity_mismatch" },
      managedRuleset: { comparison: "unknown", reason: "project_identity_mismatch" },
    };
    expected.summary = { ...expected.summary, comparableControls: 0, matchingControls: 0, differentControls: 0, unknownControls: 3 };
    expected.deviationSharePercent = null; expected.comparisonCoverage = 0;
    expect(assessFirewallControlComparison(input, now)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: expected });
  });

  it("retains rule activity and bypass rows even under mismatched or unknown collection scopes", () => {
    const input = base();
    input.rules.teamAlias = null; input.rules.projectAlias = "wrong";
    input.bypasses.teamAlias = "team"; input.bypasses.projectAlias = null;
    const result = scored(input);
    expect(result.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(result.findings).toMatchObject({ rules: { scopeIdentity: "mismatch" }, bypasses: { scopeIdentity: "unknown" }, summary: { rules: 2, activeRules: 1, inactiveRules: 1, bypassEntries: 1 }, dataQuality: "partial" });
    expect(result.findings.rules.records.map(r => r.alias)).toEqual(["a", "b"]);
    expect(result.findings.rules.records[1]!.active).toBe(false);
  });

  it("sorts both collections in ASCII order without changing input or merging independent namespaces", () => {
    const input = manual(), copy = structuredClone(input);
    const original = findings(input);
    input.rules.records.reverse(); input.bypasses.records.reverse();
    expect(findings(input)).toEqual(original);
    expect(manual()).toEqual(copy);
    const ascii = base(); ascii.rules.records = ["a", "Z", "A", "_"].map(alias => ({ ...ascii.rules.records[0]!, alias }));
    ascii.bypasses.records = ["a", "Z", "A", "_"].map(alias => ({ ...ascii.bypasses.records[0]!, alias }));
    expect(findings(ascii).rules.records.map(r => r.alias)).toEqual(["A", "Z", "_", "a"]);
    expect(findings(ascii).bypasses.records.map(r => r.alias)).toEqual(["A", "Z", "_", "a"]);
    const frozen = manual(), before = structuredClone(frozen); findings(frozen); expect(frozen).toEqual(before);
  });

  it("allows repeated metadata aliases without collapsing independent inventory rows", () => {
    const input = base();
    input.rules.records[0]!.conditionAlias = input.rules.records[1]!.conditionAlias;
    input.bypasses.records.push({ ...input.bypasses.records[0]!, alias: "b" });
    expect(findings(input).summary).toMatchObject({ rules: 2, bypassEntries: 2 });
    expect(findings(input).bypasses.records.map(r => r.targetAlias)).toEqual(["target_a", "target_a"]);
  });

  it("separates independent contextual degradation from complete numerical coverage", () => {
    const variants: Array<(s: Input) => void> = [
      s => { s.attackMode.state = "partial"; }, s => { s.configuration.state = "partial"; },
      s => { s.rules.state = "partial"; }, s => { s.bypasses.state = "partial"; },
      s => { s.attackMode.enabledAt = null; }, s => { s.attackMode.disabledAt = null; },
      s => { s.configuration.configAlias = null; }, s => { s.configuration.updatedAt = null; },
      s => { s.rules.records[0]!.nameAlias = null; }, s => { s.rules.records[0]!.conditionAlias = null; },
      s => { s.rules.records[0]!.action = "unknown"; }, s => { s.rules.records[0]!.active = null; },
      s => { s.bypasses.records[0]!.targetAlias = null; }, s => { s.bypasses.records[0]!.noteAlias = null; },
      s => { s.bypasses.records[0]!.action = "unknown"; }, s => { s.bypasses.records[0]!.createdAt = null; },
      s => { s.rules = { state: "unavailable", teamAlias: null, projectAlias: null, records: [] }; },
      s => { s.bypasses = { state: "unavailable", teamAlias: null, projectAlias: null, records: [] }; },
    ];
    for (const mutate of variants) {
      const input = base(); mutate(input);
      expect(scored(input).decision).toMatchObject({ score: 0, confidence: 1 });
      expect(findings(input).dataQuality).toBe("partial");
    }
  });

  it("retains other as known action metadata without inferring actual filtering", () => {
    const input = base(); input.rules.records[0]!.action = "other"; input.bypasses.records[0]!.action = "other";
    expect(findings(input).dataQuality).toBe("complete");
    expect(scored(input).decision.score).toBe(0);
  });

  it("retains signed offsets and future dates without changing known flag comparisons or imposing event order", () => {
    const input = base();
    input.attackMode.enabledAt = 1100; input.attackMode.disabledAt = 100;
    input.configuration.updatedAt = 1200; input.bypasses.records[0]!.createdAt = 1300;
    const result = scored(input);
    expect(result.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(result.findings).toMatchObject({
      attackMode: { enabledOffsetSeconds: 100, disabledOffsetSeconds: -900 },
      configuration: { updatedOffsetSeconds: 200 },
      bypasses: { records: [{ createdOffsetSeconds: 300 }] }, dataQuality: "partial",
    });
    input.attackMode.enabledAt = 900; input.attackMode.disabledAt = 100;
    input.configuration.updatedAt = 1; input.bypasses.records[0]!.createdAt = 1000;
    expect(findings(input).dataQuality).toBe("complete");
    expect(findings(input).bypasses.records[0]!.createdOffsetSeconds).toBe(0);
  });

  it("keeps confirmed absence distinct from unknown lookup outcomes with empty unrequested comparisons", () => {
    const input = base(); input.expectations = { attackMode: "not_requested", firewall: "not_requested", managedRuleset: "not_requested" };
    input.attackMode = missingAttack("confirmed_absent"); input.configuration = missingConfiguration("confirmed_absent");
    input.rules.records = []; input.bypasses.records = [];
    expect(findings(input)).toMatchObject({ comparisonCoverage: null, deviationSharePercent: null, dataQuality: "complete" });
    input.configuration = missingConfiguration("unknown");
    expect(findings(input).dataQuality).toBe("partial");
  });

  it("classifies quality unavailable only when all four observation sources are unavailable", () => {
    const input = base();
    input.attackMode = missingAttack("unknown", "unavailable");
    input.configuration = missingConfiguration("unknown", "unavailable");
    input.rules = { state: "unavailable", teamAlias: null, projectAlias: null, records: [] };
    input.bypasses = { state: "unavailable", teamAlias: null, projectAlias: null, records: [] };
    const f = findings(input);
    expect(f).toMatchObject({ deviationSharePercent: null, comparisonCoverage: 0, dataQuality: "unavailable", summary: { unknownControls: 3, rules: 0, bypassEntries: 0 } });
    expect(Object.values(f.comparisons).map(r => r.reason)).toEqual(["source_unavailable", "source_unavailable", "source_unavailable"]);
    input.rules = { state: "complete", teamAlias: "team", projectAlias: "project", records: [] };
    expect(findings(input).dataQuality).toBe("partial");
  });

  it("rejects malformed inputs, excess cardinalities, duplicate rows and unsupported details", () => {
    const changes: Array<(s: any) => void> = [
      s => { s.extra = true; }, s => { s.scopeAlias = "raw/path"; }, s => { s.projectAlias = "x".repeat(49); },
      s => { s.teamAlias = ""; }, s => { s.capturedAt = 0; }, s => { s.capturedAt = 1.5; }, s => { s.capturedAt = 4_102_444_801; },
      s => { s.basis = "incident"; }, s => { s.expectations.attackMode = true; }, s => { delete s.expectations.firewall; },
      s => { s.expectations.extra = "enabled"; }, s => { s.attackMode.state = "denied"; }, s => { s.configuration.outcome = "absent"; },
      s => { s.attackMode.enabled = "false"; }, s => { s.configuration.managedRulesetEnabled = 0; },
      s => { s.rules.records.push(structuredClone(s.rules.records[0])); }, s => { s.bypasses.records.push(structuredClone(s.bypasses.records[0])); },
      s => { s.rules.records = Array.from({ length: 9 }, (_, i) => ({ ...s.rules.records[0], alias: "r" + i })); },
      s => { s.bypasses.records = Array.from({ length: 9 }, (_, i) => ({ ...s.bypasses.records[0], alias: "b" + i })); },
      s => { s.rules.records[0].active = "true"; }, s => { s.rules.records[0].action = "execute"; },
      s => { s.rules.records[0].condition = "ip.src == 192.0.2.1"; }, s => { s.bypasses.records[0].ip = "192.0.2.1"; },
      s => { s.bypasses.records[0].targetAlias = "192.0.2.1"; }, s => { s.bypasses.records[0].createdAt = -1; },
      s => { delete s.configuration.configAlias; }, s => { delete s.rules.records[0].nameAlias; },
    ];
    for (const [index, change] of changes.entries()) {
      const input = base(); change(input);
      expect(FirewallControlComparisonInput.safeParse(input).success, "input mutation " + index).toBe(false);
      expect(() => assessFirewallControlComparison(input, now)).toThrow();
    }
  });

  it("rejects every independent identity or metadata field on nonfound lookups", () => {
    for (const outcome of ["confirmed_absent", "unknown"] as const) {
      for (const [field, value] of [["returnedTeamAlias", "team"], ["returnedProjectAlias", "project"], ["enabled", false], ["enabledAt", 10], ["disabledAt", 20]] as const) {
        const input = base(); input.attackMode = missingAttack(outcome);
        (input.attackMode as unknown as Record<string, unknown>)[field] = value;
        expect(FirewallControlComparisonInput.safeParse(input).success, "attack " + field).toBe(false);
      }
      for (const [field, value] of [["returnedTeamAlias", "team"], ["returnedProjectAlias", "project"], ["configAlias", "config"], ["firewallEnabled", false], ["managedRulesetEnabled", false], ["updatedAt", 20]] as const) {
        const input = base(); input.configuration = missingConfiguration(outcome);
        (input.configuration as unknown as Record<string, unknown>)[field] = value;
        expect(FirewallControlComparisonInput.safeParse(input).success, "configuration " + field).toBe(false);
      }
    }
  });

  it("requires unavailable lookups and collections to retain their honest empty placeholders", () => {
    const changes: Array<(s: Input) => void> = [
      s => { s.attackMode = { ...missingAttack("confirmed_absent"), state: "unavailable" }; },
      s => { s.configuration = { ...missingConfiguration("confirmed_absent"), state: "unavailable" }; },
      s => { s.attackMode.state = "unavailable"; }, s => { s.configuration.state = "unavailable"; },
      s => { s.rules.state = "unavailable"; }, s => { s.bypasses.state = "unavailable"; },
      s => { s.rules = { state: "unavailable", teamAlias: "team", projectAlias: null, records: [] }; },
      s => { s.rules = { state: "unavailable", teamAlias: null, projectAlias: "project", records: [] }; },
      s => { s.bypasses = { state: "unavailable", teamAlias: "team", projectAlias: null, records: [] }; },
      s => { s.bypasses = { state: "unavailable", teamAlias: null, projectAlias: "project", records: [] }; },
    ];
    for (const change of changes) { const input = base(); change(input); expect(FirewallControlComparisonInput.safeParse(input).success).toBe(false); }
  });

  it("rejects forged identities, comparisons, precedence, ordering, offsets, summaries and quality", () => {
    const original = manualExpected();
    const changes: Array<(f: Findings) => void> = [
      f => { f.attackMode.teamIdentity = "mismatch"; }, f => { f.attackMode.projectIdentity = "unknown"; },
      f => { f.configuration.teamIdentity = "unknown"; }, f => { f.configuration.projectIdentity = "not_applicable"; },
      f => { f.attackMode.enabledOffsetSeconds = 100; }, f => { f.attackMode.disabledOffsetSeconds = null; },
      f => { f.configuration.updatedOffsetSeconds = 50; }, f => { f.bypasses.records[0]!.createdOffsetSeconds = null; },
      f => { f.rules.scopeIdentity = "unknown"; }, f => { f.bypasses.scopeIdentity = "unknown"; },
      f => { f.comparisons.attackMode.comparison = "mismatch"; }, f => { f.comparisons.firewall.reason = "value_unknown"; },
      f => { f.comparisons.managedRuleset.reason = "project_identity_unknown"; },
      f => { f.summary.requestedControls = 2; }, f => { f.summary.comparableControls = 3; },
      f => { f.summary.matchingControls = 2; }, f => { f.summary.differentControls = 0; },
      f => { f.summary.unknownControls = 0; }, f => { f.summary.notRequestedControls = 1; },
      f => { f.summary.rules = 2; }, f => { f.summary.activeRules = 2; },
      f => { f.summary.inactiveRules = 0; }, f => { f.summary.unknownRuleActivity = 0; },
      f => { f.summary.bypassEntries = 1; }, f => { f.deviationSharePercent = 100; },
      f => { f.comparisonCoverage = 0.67; }, f => { f.dataQuality = "complete"; },
      f => { f.rules.records.reverse(); }, f => { f.bypasses.records.reverse(); },
      f => { f.configuration.returnedTeamAlias = "wrong"; }, f => { f.rules.state = "unavailable"; },
    ];
    for (const [index, change] of changes.entries()) {
      const f = structuredClone(original); change(f);
      expect(FirewallControlComparisonFindings.safeParse(f).success, "findings mutation " + index).toBe(false);
    }
    expect(FirewallControlComparisonFindings.safeParse({ ...original, extra: true }).success).toBe(false);
    expect(FirewallControlComparisonFindings.safeParse(original).success).toBe(true);
  });

  it("keeps dense, degraded, sparse, mixed and full unscored evidence under the unchanged canonical limit", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const dense = base(); dense.scopeAlias = "s".repeat(48); dense.teamAlias = "t".repeat(48); dense.projectAlias = "p".repeat(48);
    dense.capturedAt = 4_102_444_800;
    dense.attackMode = { ...dense.attackMode, returnedTeamAlias: dense.teamAlias, returnedProjectAlias: dense.projectAlias, enabledAt: 1, disabledAt: 4_102_444_800 };
    dense.configuration = { ...dense.configuration, returnedTeamAlias: dense.teamAlias, returnedProjectAlias: dense.projectAlias, configAlias: "c".repeat(48), firewallEnabled: false, updatedAt: 1 };
    dense.rules = { state: "complete", teamAlias: dense.teamAlias, projectAlias: dense.projectAlias, records: Array.from({ length: 8 }, (_, i) => ({
      alias: alias("r", i), nameAlias: alias("n", i), conditionAlias: alias("c", i), action: "challenge", active: i % 2 === 0,
    })) };
    dense.bypasses = { state: "complete", teamAlias: dense.teamAlias, projectAlias: dense.projectAlias, records: Array.from({ length: 8 }, (_, i) => ({
      alias: alias("b", i), targetAlias: alias("t", i), action: "challenge", noteAlias: alias("n", i), createdAt: 1,
    })) };
    const measure = (input: Input) => {
      const result = scored(input); const prepared = prepareQualifiedEnvelope(TOOL, result, FirewallControlComparisonFindings, 20_000);
      if (!prepared.ok) throw Error(prepared.reason);
      expect(prepared.utf8Bytes).toBeLessThan(20_000);
      expect(result.findings.rules.records).toHaveLength(8); expect(result.findings.bypasses.records).toHaveLength(8);
      return prepared.utf8Bytes;
    };
    const denseBytes = measure(dense);
    expect(findings(dense)).toMatchObject({ dataQuality: "complete", deviationSharePercent: 33.33, comparisonCoverage: 1, attackMode: { enabledOffsetSeconds: -4_102_444_799, disabledOffsetSeconds: 0 } });
    const degraded = structuredClone(dense);
    degraded.attackMode.state = "partial"; degraded.configuration.state = "partial"; degraded.rules.state = "partial"; degraded.bypasses.state = "partial";
    const degradedDenseBytes = measure(degraded);
    const sparse = structuredClone(dense);
    sparse.configuration.firewallEnabled = null; sparse.configuration.managedRulesetEnabled = null;
    for (const r of sparse.rules.records) { r.nameAlias = null; r.conditionAlias = null; r.active = null; r.action = "unknown"; }
    for (const r of sparse.bypasses.records) { r.targetAlias = null; r.noteAlias = null; r.createdAt = null; r.action = "unknown"; }
    const sparseBytes = measure(sparse);
    expect(findings(sparse)).toMatchObject({ deviationSharePercent: 0, comparisonCoverage: 1 / 3, summary: { unknownRuleActivity: 8, comparableControls: 1 } });
    const mixed = structuredClone(dense); mixed.capturedAt = 1;
    mixed.attackMode.returnedTeamAlias = alias("x", 0); mixed.attackMode.returnedProjectAlias = null;
    mixed.rules.teamAlias = null; mixed.rules.projectAlias = alias("x", 1);
    mixed.configuration.updatedAt = 4_102_444_800;
    for (const [i, r] of mixed.bypasses.records.entries()) { r.createdAt = i % 2 ? null : 4_102_444_800; if (i % 2) r.action = "unknown"; }
    const mixedBytes = measure(mixed);
    expect(findings(mixed)).toMatchObject({ deviationSharePercent: 50, comparisonCoverage: 2 / 3, configuration: { updatedOffsetSeconds: 4_102_444_799 }, rules: { scopeIdentity: "mismatch" } });
    const unscored = structuredClone(dense);
    unscored.attackMode.returnedTeamAlias = alias("u", 0); unscored.configuration.returnedProjectAlias = alias("u", 1);
    const report = assessFirewallControlComparison(unscored, now);
    if (report.kind !== "not_scored") throw Error("Expected full unscored evidence");
    const unscoredBytes = Buffer.byteLength(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: report.findings }));
    expect(unscoredBytes).toBeLessThan(20_000);
    expect(report.findings).toMatchObject({ summary: { comparableControls: 0, unknownControls: 3, rules: 8, bypassEntries: 8 }, deviationSharePercent: null, comparisonCoverage: 0 });
    expect(report.findings.rules.records).toHaveLength(8); expect(report.findings.bypasses.records).toHaveLength(8);
    console.info("HUGR_FIREWALL_CONTROL_COMPARISON_BOUND " + JSON.stringify({
      tool: TOOL, controls: 3, rules: 8, bypassEntries: 8, aliasLength: 48,
      inputBytes: Buffer.byteLength(JSON.stringify(dense)), denseBytes, degradedDenseBytes, sparseBytes, mixedBytes, unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
