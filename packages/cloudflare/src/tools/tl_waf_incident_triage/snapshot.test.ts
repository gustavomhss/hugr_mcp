import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, WafCustomRuleStateInput, WafCustomRuleStateFindings, assessWafCustomRuleState } from "./snapshot.js";

type Input = z.infer<typeof WafCustomRuleStateInput>;
type Findings = z.infer<typeof WafCustomRuleStateFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const base = (): Input => ({ scopeAlias: "scope", accountAlias: "account", zoneAlias: "zone", capturedAt: 1000, basis: "supplied_waf_custom_rule_states",
  rulesets: { state: "complete", zoneAlias: "zone", observedAt: 990, records: [
    { alias: "beta", zoneAlias: "zone", kind: "custom", phase: "custom_firewall", versionAlias: "v2", updatedAt: 950 },
    { alias: "alpha", zoneAlias: "zone", kind: "zone", phase: "custom_firewall", versionAlias: "v1", updatedAt: 900 },
  ] },
  rules: { state: "complete", zoneAlias: "zone", observedAt: 995, records: [
    { alias: "rule_c", zoneAlias: "zone", rulesetAlias: "beta", enabled: null, action: "log", position: 3, updatedAt: 975 },
    { alias: "rule_b", zoneAlias: "zone", rulesetAlias: "alpha", enabled: false, action: "skip", position: 2, updatedAt: 970 },
    { alias: "rule_a", zoneAlias: "zone", rulesetAlias: "alpha", enabled: true, action: "block", position: 1, updatedAt: 960 },
  ] },
  ipAccess: { state: "complete", zoneAlias: "zone", observedAt: 998, records: [
    { alias: "ip_b", scopeKind: "account", scopeAlias: "account", mode: "whitelist", targetKind: "asn", targetAlias: "as_alias" },
    { alias: "ip_a", scopeKind: "zone", scopeAlias: "zone", mode: "block", targetKind: "ip", targetAlias: "address_alias" },
  ] },
});
// Complete expectation authored from the contract; no analyzer output is consulted.
function expected(): Findings {
  const s = base();
  return { scopeAlias: "scope", accountAlias: "account", zoneAlias: "zone", capturedAt: 1000, basis: "supplied_waf_custom_rule_states",
    rulesets: { state: "complete", zoneAlias: "zone", observedAt: 990, records: [
      { ...s.rulesets.records[1]!, zoneIdentity: "matched", updatedOffsetSeconds: -100, referencingRuleIndexes: [0, 1] },
      { ...s.rulesets.records[0]!, zoneIdentity: "matched", updatedOffsetSeconds: -50, referencingRuleIndexes: [2] },
    ], zoneIdentity: "matched", observedOffsetSeconds: -10 },
    rules: { state: "complete", zoneAlias: "zone", observedAt: 995, records: [
      { ...s.rules.records[2]!, zoneIdentity: "matched", updatedOffsetSeconds: -40, rulesetIndex: 0, rulesetReference: "supplied", comparison: "enabled", comparisonReason: "comparable" },
      { ...s.rules.records[1]!, zoneIdentity: "matched", updatedOffsetSeconds: -30, rulesetIndex: 0, rulesetReference: "supplied", comparison: "disabled", comparisonReason: "comparable" },
      { ...s.rules.records[0]!, zoneIdentity: "matched", updatedOffsetSeconds: -25, rulesetIndex: 1, rulesetReference: "supplied", comparison: "unknown", comparisonReason: "enabled_unknown" },
    ], zoneIdentity: "matched", observedOffsetSeconds: -5 },
    ipAccess: { state: "complete", zoneAlias: "zone", observedAt: 998, records: [
      { ...s.ipAccess.records[1]!, focalScope: "zone" }, { ...s.ipAccess.records[0]!, focalScope: "account" },
    ], zoneIdentity: "matched", observedOffsetSeconds: -2 },
    summary: { rules: 3, rulesets: 2, ipAccessRules: 2, rawEnabledRules: 1, rawDisabledRules: 1, rawUnknownEnabledRules: 1,
      comparableRules: 2, enabledRules: 1, disabledRules: 1, unresolvedRules: 1, suppliedRulesetReferences: 3, missingRulesetReferences: 0, unknownRulesetReferences: 0, referencedRulesets: 2, unusedRulesets: 0,
      zoneKindRulesets: 1, customKindRulesets: 1, otherKindRulesets: 0, unknownKindRulesets: 0, customPhaseRulesets: 2, managedPhaseRulesets: 0, otherPhaseRulesets: 0, unknownPhaseRulesets: 0,
      zoneIpAccessRules: 1, accountIpAccessRules: 1, otherIpAccessRules: 0, unknownIpAccessRules: 0, blockIpAccessRules: 1, challengeIpAccessRules: 0, whitelistIpAccessRules: 1, otherModeIpAccessRules: 0, unknownModeIpAccessRules: 0 },
    disabledRuleSharePercent: 50, ruleComparisonCoverage: 2 / 3, dataQuality: "partial",
  };
}
const single = (): Input => { const s = base(); s.rules.records = [s.rules.records[2]!]; s.rulesets.records = [s.rulesets.records[1]!]; return s; };
function findings(s: unknown): Findings { const r = assessWafCustomRuleState(s, now); return r.kind === "not_scored" ? r.findings : r.envelope.findings; }
function scored(s: unknown = base()) { const r = assessWafCustomRuleState(s, now); if (r.kind !== "validated_candidate") throw Error("Expected score"); const c = prepareQualifiedEnvelope(TOOL, r.envelope, WafCustomRuleStateFindings); if (!c.ok) throw Error(c.reason); expect(c.envelope).toEqual(r.envelope); return r.envelope; }
function unscored(s: unknown) { const r = assessWafCustomRuleState(s, now); if (r.kind !== "not_scored") throw Error("Expected unscored evidence"); expect(WafCustomRuleStateFindings.safeParse(r.findings).success).toBe(true); return r; }

describe(TOOL, () => {
  it("matches the complete handwritten reference/flag oracle", () => {
    const e = scored(); expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3, counts: expected().summary, verdict: "partial_waf_custom_rule_states" });
    expect(e.impact.affected_resources).toEqual(["rule_b"]); expect(e.join.correlations).toEqual([]);
    expect(e.onset.detected).toBe(false); expect(e.memory.persisted).toBe(false);
    expect(e.next_actions[0]).toMatchObject({ mutating: false, command: "", api_call: "" });
  });
  it("retains the complete unscored oracle with raw flags and reciprocal references", () => {
    const s = base(); s.rules.zoneAlias = "wrong"; const f = expected(); f.rules.zoneAlias = "wrong"; f.rules.zoneIdentity = "mismatch";
    for (const r of f.rules.records) { r.comparison = "unknown"; r.comparisonReason = "rule_collection_zone_mismatch"; }
    f.summary.comparableRules = 0; f.summary.enabledRules = 0; f.summary.disabledRules = 0; f.summary.unresolvedRules = 3; f.disabledRuleSharePercent = null; f.ruleComparisonCoverage = 0;
    expect(unscored(s)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: f });
  });
  const reasonCases: Array<[string, (s: Input) => void]> = [
    ["rulesets_unavailable", s => { s.rulesets = { state: "unavailable", zoneAlias: null, observedAt: null, records: [] }; }],
    ["rule_collection_zone_mismatch", s => { s.rules.zoneAlias = "wrong"; }], ["ruleset_collection_zone_mismatch", s => { s.rulesets.zoneAlias = "wrong"; }],
    ["rule_zone_mismatch", s => { s.rules.records[0]!.zoneAlias = "wrong"; }], ["referenced_ruleset_zone_mismatch", s => { s.rulesets.records[0]!.zoneAlias = "wrong"; }],
    ["rule_collection_zone_unknown", s => { s.rules.zoneAlias = null; }], ["ruleset_collection_zone_unknown", s => { s.rulesets.zoneAlias = null; }],
    ["rule_zone_unknown", s => { s.rules.records[0]!.zoneAlias = null; }], ["ruleset_reference_unknown", s => { s.rules.records[0]!.rulesetAlias = null; }],
    ["ruleset_not_supplied", s => { s.rules.records[0]!.rulesetAlias = "missing"; }], ["referenced_ruleset_zone_unknown", s => { s.rulesets.records[0]!.zoneAlias = null; }],
    ["ruleset_kind_other", s => { s.rulesets.records[0]!.kind = "root"; }], ["ruleset_kind_unknown", s => { s.rulesets.records[0]!.kind = "unknown"; }],
    ["ruleset_phase_other", s => { s.rulesets.records[0]!.phase = "managed_firewall"; }], ["ruleset_phase_unknown", s => { s.rulesets.records[0]!.phase = "unknown"; }],
    ["enabled_unknown", s => { s.rules.records[0]!.enabled = null; }], ["comparable", () => {}],
  ];
  it.each(reasonCases)("classifies %s without altering independent raw observations", (reason, mutate) => {
    const s = single(); mutate(s); const f = findings(s);
    expect(f.rules.records[0]!.comparisonReason).toBe(reason);
    expect(f.rules.records[0]!.comparison).toBe(reason === "comparable" ? "enabled" : "unknown");
    expect(f.rules.records[0]!.enabled).toBe(s.rules.records[0]!.enabled);
    expect(f.ipAccess.records.map(r => r.alias)).toEqual(["ip_a", "ip_b"]);
  });
  it("orders known mismatches ahead of unknown identities while retaining both", () => {
    const s = single(); s.rules.zoneAlias = null; s.rules.records[0]!.zoneAlias = "wrong"; s.rulesets.records[0]!.zoneAlias = "other";
    const f = unscored(s).findings; expect(f.rules.records[0]).toMatchObject({ zoneIdentity: "mismatch", comparisonReason: "rule_zone_mismatch", rulesetIndex: 0 });
    expect(f.rulesets.records[0]).toMatchObject({ zoneIdentity: "mismatch", referencingRuleIndexes: [0] });
    s.rulesets = { state: "unavailable", zoneAlias: null, observedAt: null, records: [] };
    expect(unscored(s).findings.rules.records[0]!.comparisonReason).toBe("rulesets_unavailable");
  });
  it("does not infer ruleset absence from a complete empty selection", () => {
    const s = single(); s.rulesets.records = []; const f = unscored(s).findings;
    expect(f.rules.records[0]).toMatchObject({ rulesetReference: "not_supplied", rulesetIndex: null, comparisonReason: "ruleset_not_supplied" });
    expect(f.summary.missingRulesetReferences).toBe(1);
  });
  it.each(["managed", "other", "root"] as const)("retains noncomparable kind %s and independent phase", kind => {
    const s = single(); s.rulesets.records[0]!.kind = kind; const f = unscored(s).findings;
    expect(f.summary).toMatchObject({ otherKindRulesets: 1, customPhaseRulesets: 1 });
    expect(f.rules.records[0]!.comparisonReason).toBe("ruleset_kind_other");
  });
  it("keeps false as a scored disabled state and zero disabled as a valid score", () => {
    const s = single(); expect(scored(s).decision.score).toBe(0); expect(scored(s).next_actions).toEqual([]);
    s.rules.records[0]!.enabled = false; expect(scored(s).decision).toMatchObject({ score: 100, confidence: 1 });
    s.rules.records[0]!.enabled = null; expect(unscored(s).findings.ruleComparisonCoverage).toBe(0);
  });
  it("keeps partial positive evidence and separates contextual gaps from coverage", () => {
    const s = single(); s.rules.state = "partial"; s.ipAccess.observedAt = null;
    expect(scored(s).decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_waf_custom_rule_states" });
    s.rules.state = "complete"; s.ipAccess.observedAt = 1000;
    s.rulesets.records.push({ alias: "unused", zoneAlias: "zone", kind: "unknown", phase: "other", versionAlias: null, updatedAt: null });
    const f = scored(s).findings; expect(f).toMatchObject({ dataQuality: "partial", ruleComparisonCoverage: 1, summary: { unusedRulesets: 1, referencedRulesets: 1 } });
    expect(f.rulesets.records[1]!.referencingRuleIndexes).toEqual([]);
  });
  it.each([
    ["zone", "zone", "zone"], ["account", "account", "account"], ["zone", "account", "other"], ["account", "zone", "other"],
    ["zone", null, "unknown"], ["account", null, "unknown"], ["other", null, "other"], ["unknown", "zone", "unknown"],
  ] as const)("retains contextual IP scope %s/%s as %s independently of collection", (kind, scope, expectedScope) => {
    const s = single(); s.ipAccess.zoneAlias = "wrong"; s.ipAccess.records = [{ ...s.ipAccess.records[0]!, scopeKind: kind, scopeAlias: scope }];
    const f = scored(s).findings; expect(f.ipAccess.records[0]!.focalScope).toBe(expectedScope); expect(f.ipAccess.zoneIdentity).toBe("mismatch"); expect(f.ruleComparisonCoverage).toBe(1);
  });
  it("counts every IP mode without using it as a rule state", () => {
    const s = single(); const ip = s.ipAccess.records[0]!;
    s.ipAccess.records = ["challenge", "js_challenge", "other", "unknown"].map((mode, i) => ({ ...ip, alias: `ip_${i}`, mode: mode as Input["ipAccess"]["records"][number]["mode"] }));
    expect(scored(s).findings.summary).toMatchObject({ challengeIpAccessRules: 2, otherModeIpAccessRules: 1, unknownModeIpAccessRules: 1, enabledRules: 1, disabledRules: 0 });
  });
  it("distinguishes complete emptiness from unavailable sources", () => {
    const s = single(); s.rules.records = []; s.rulesets.records = []; s.ipAccess.records = [];
    expect(unscored(s).findings).toMatchObject({ disabledRuleSharePercent: null, ruleComparisonCoverage: null, dataQuality: "complete" });
    s.rules = { state: "unavailable", zoneAlias: null, observedAt: null, records: [] }; s.rulesets = { ...s.rules }; s.ipAccess = { ...s.rules };
    expect(unscored(s).findings.dataQuality).toBe("unavailable");
  });
  it("retains signed future offsets and contextual position without changing classification", () => {
    const s = single(); s.rules.observedAt = 1100; s.rules.records[0]!.updatedAt = 1200; s.rules.records[0]!.position = 999999;
    const e = scored(s); expect(e.findings.rules.observedOffsetSeconds).toBe(100); expect(e.findings.rules.records[0]!.updatedOffsetSeconds).toBe(200); expect(e.findings.dataQuality).toBe("complete");
  });
  it("canonicalizes record and key order without mutating input", () => {
    const s = base(), saved = structuredClone(s); s.rules.records.reverse(); s.rulesets.records.reverse(); s.ipAccess.records.reverse();
    const before = structuredClone(s); expect(findings(s)).toEqual(expected()); expect(s).toEqual(before);
    expect(findings(saved)).toEqual(expected());
    const f = expected(); expect(WafCustomRuleStateFindings.parse(Object.fromEntries(Object.entries(f).reverse()))).toEqual(f);
  });
  it("rejects invalid, duplicate, unavailable-with-data and out-of-bound inputs", () => {
    const mutations: Array<(s: any) => void> = [s => { s.scopeAlias = "https://secret.invalid"; }, s => { s.zoneAlias = "x".repeat(49); }, s => { s.rules.records[0].enabled = "false"; }, s => { s.rules.records[0].position = 0; }, s => { s.rules.records[0].updatedAt = 0; }, s => { s.rules.records.push(s.rules.records[0]); }, s => { s.rulesets.records.push(s.rulesets.records[0]); }, s => { s.ipAccess.records.push(s.ipAccess.records[0]); }, s => { s.rules.state = "unavailable"; }, s => { s.rulesets.state = "unavailable"; }, s => { s.ipAccess.state = "unavailable"; }, s => { s.rules.records[0].expression = "unaccepted"; }, s => { s.rules.records = Array.from({ length: 9 }, (_, i) => ({ ...s.rules.records[0], alias: `r_${i}` })); }, s => { s.rulesets.records = Array.from({ length: 7 }, (_, i) => ({ ...s.rulesets.records[0], alias: `s_${i}` })); }, s => { s.ipAccess.records = Array.from({ length: 5 }, (_, i) => ({ ...s.ipAccess.records[0], alias: `i_${i}` })); }];
    for (const mutate of mutations) { const s = base(); mutate(s); expect(WafCustomRuleStateInput.safeParse(s).success).toBe(false); expect(() => assessWafCustomRuleState(s, now)).toThrow(); }
  });
  it("rejects invented or missing derived fields and every tampered summary counter", () => {
    for (const key of Object.keys(expected().summary) as Array<keyof Findings["summary"]>) { const f = expected(); f.summary[key]++; expect(WafCustomRuleStateFindings.safeParse(f).success).toBe(false); }
    const mutations: Array<(f: any) => void> = [f => { f.rules.records.reverse(); }, f => { f.rulesets.records[0].referencingRuleIndexes.reverse(); }, f => { f.rulesets.records[0].referencingRuleIndexes.pop(); }, f => { f.rules.records[0].rulesetIndex = 1; }, f => { f.rules.records[0].comparison = "disabled"; }, f => { f.rules.records[0].comparisonReason = "enabled_unknown"; }, f => { f.rules.records[0].updatedOffsetSeconds = 0; }, f => { f.ipAccess.records[0].focalScope = "account"; }, f => { f.rules.zoneIdentity = "unknown"; }, f => { f.disabledRuleSharePercent = 49; }, f => { f.ruleComparisonCoverage = 1; }, f => { f.dataQuality = "complete"; }, f => { delete f.rules.records[0].action; }, f => { f.enforced = true; }];
    for (const mutate of mutations) { const f = expected(); mutate(f); expect(WafCustomRuleStateFindings.safeParse(f).success).toBe(false); }
  });
  it("fits maximum dense, degraded, sparse, mixed and unscored observations under the canonical cap", () => {
    const id = (prefix: string, i: number) => `${prefix}_${i}`.padEnd(48, "x"), zone = id("zone", 0), account = id("account", 0);
    const dense: Input = { scopeAlias: id("scope", 0), accountAlias: account, zoneAlias: zone, capturedAt: 4_102_444_800, basis: "supplied_waf_custom_rule_states",
      rulesets: { state: "complete", zoneAlias: zone, observedAt: 1_000_000_000, records: Array.from({ length: 6 }, (_, i) => ({ alias: id("set", i), zoneAlias: zone, kind: "custom", phase: "custom_firewall", versionAlias: id("version", i), updatedAt: 1_000_000_000 })) },
      rules: { state: "complete", zoneAlias: zone, observedAt: 1_000_000_000, records: Array.from({ length: 8 }, (_, i) => ({ alias: id("rule", i), zoneAlias: zone, rulesetAlias: id("set", i % 6), enabled: false, action: "managed_challenge", position: 1_000_000, updatedAt: 1_000_000_000 })) },
      ipAccess: { state: "complete", zoneAlias: zone, observedAt: 1_000_000_000, records: Array.from({ length: 4 }, (_, i) => ({ alias: id("ip", i), scopeKind: "account", scopeAlias: account, mode: "js_challenge", targetKind: "ip_range", targetAlias: id("target", i) })) },
    };
    const e = scored(dense); expect(e.findings.summary).toMatchObject({ rules: 8, rulesets: 6, ipAccessRules: 4, comparableRules: 8, disabledRules: 8, referencedRulesets: 6 });
    const degraded = structuredClone(dense); degraded.rulesets.state = degraded.rules.state = degraded.ipAccess.state = "partial"; const d = scored(degraded);
    const sparse = structuredClone(dense); for (const r of sparse.rules.records) r.rulesetAlias = id("not_supplied", 0); const sp = unscored(sparse);
    const mixed = structuredClone(dense); mixed.rulesets.records[1]!.zoneAlias = id("different_zone", 0); for (const r of mixed.rules.records.slice(1)) r.rulesetAlias = id("set", 1); const m = scored(mixed);
    expect(m.findings).toMatchObject({ ruleComparisonCoverage: 1 / 8, summary: { disabledRules: 1, unresolvedRules: 7 } });
    const unknown = structuredClone(dense); for (const r of unknown.rulesets.records) { r.zoneAlias = id("different_zone", 0); r.kind = "managed"; r.phase = "managed_firewall"; } const u = unscored(unknown);
    const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8"), outer = (f: Findings) => ({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: f });
    const measurement = { tool: TOOL, rulesets: 6, rules: 8, ipAccessRules: 4, aliasLength: 48, inputBytes: bytes(dense), denseBytes: bytes(e), degradedDenseBytes: bytes(d), sparseBytes: bytes(outer(sp.findings)), mixedBytes: bytes(m), unscoredBytes: bytes(outer(u.findings)), providerCalls: 0, providerCallBasis: "source_review_only" };
    for (const key of ["denseBytes", "degradedDenseBytes", "sparseBytes", "mixedBytes", "unscoredBytes"] as const) expect(measurement[key]).toBeLessThanOrEqual(20_000);
    console.log("HUGR_WAF_CUSTOM_RULE_STATE_BOUND", JSON.stringify(measurement));
  });
});
