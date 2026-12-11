import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, JwtConfigurationInventoryInput, JwtConfigurationInventoryFindings, assessJwtConfigurationInventory } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_jwt_configuration_inventory",
  postgrest: { state: "complete", legacySecretConfigured: false, signingKeyReference: "present" },
  functions: { state: "partial", records: [
    { alias: "c_unknown", verifyJwt: null }, { alias: "b_disabled", verifyJwt: false }, { alias: "a_enabled", verifyJwt: true },
  ] },
  secrets: { state: "complete", nameRuleAlias: "jwt_name_rule", records: [
    { alias: "c_unknown", nameMatchesRule: null }, { alias: "b_other", nameMatchesRule: false }, { alias: "a_match", nameMatchesRule: true },
  ] },
});
const expectedCounts = {
  selectedFunctions: 3, knownVerificationFlags: 2, verificationEnabled: 1, verificationDisabled: 1, verificationUnknown: 1,
  selectedSecrets: 3, knownNameClassifications: 2, nameRuleMatches: 1, nameRuleNonmatches: 1, nameClassificationUnknown: 1,
};
const expected = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_jwt_configuration_inventory",
  postgrest: { state: "complete", legacySecretConfigured: false, signingKeyReference: "present" },
  functions: { state: "partial", records: [
    { alias: "a_enabled", verifyJwt: true }, { alias: "b_disabled", verifyJwt: false }, { alias: "c_unknown", verifyJwt: null },
  ] },
  secrets: { state: "complete", nameRuleAlias: "jwt_name_rule", records: [
    { alias: "a_match", nameMatchesRule: true }, { alias: "b_other", nameMatchesRule: false }, { alias: "c_unknown", nameMatchesRule: null },
  ] },
  counts: expectedCounts,
  coverage: { state: "partial", knownFunctionFlagFraction: 2 / 3 },
  functionVerificationSharePercent: 50,
});
function scored(raw: unknown = base()) {
  const result = assessJwtConfigurationInventory(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected a scored function-flag inventory");
  const prepared = prepareQualifiedEnvelope(TOOL, result.envelope, JwtConfigurationInventoryFindings);
  if (!prepared.ok) throw Error(prepared.reason);
  return result.envelope;
}
const known = () => ({
  ...base(),
  functions: { state: "complete", records: [{ alias: "one", verifyJwt: true }] },
  secrets: { state: "complete", nameRuleAlias: "jwt_name_rule", records: [] },
});

describe(TOOL, () => {
  it("retains three independent evidence families with hand-calculated function share and counts", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({
      verdict: "partial_jwt_configuration_inventory", score: 50, confidence: 2 / 3, counts: expectedCounts,
      headline: "1 / 2 supplied functions with known flags report JWT verification enabled.",
    });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(e.next_actions).toEqual([]);
    expect(e.join.edges).toEqual([]);
    expect(e.memory.persisted).toBe(false);
  });

  it("preserves known PostgREST and secret evidence when all function flags are unknown", () => {
    const input = { ...base(), functions: { state: "partial", records: [{ alias: "c_unknown", verifyJwt: null }] } };
    const findings = {
      ...expected(), functions: { state: "partial", records: [{ alias: "c_unknown", verifyJwt: null }] },
      counts: { ...expectedCounts, selectedFunctions: 1, knownVerificationFlags: 0, verificationEnabled: 0, verificationDisabled: 0, verificationUnknown: 1 },
      coverage: { state: "partial", knownFunctionFlagFraction: 0 }, functionVerificationSharePercent: null,
    };
    expect(assessJwtConfigurationInventory(input, now)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings });
    expect(JwtConfigurationInventoryFindings.parse(findings)).toEqual(findings);
  });

  it.each(["complete", "partial", "unavailable"] as const)("preserves empty %s function collection without creating a zero score", state => {
    const result = assessJwtConfigurationInventory({ ...known(), functions: { state, records: [] } }, now);
    expect(result).toMatchObject({ kind: "not_scored", findings: {
      postgrest: { legacySecretConfigured: false, signingKeyReference: "present" },
      functions: { state, records: [] },
      counts: { selectedFunctions: 0, knownVerificationFlags: 0, verificationEnabled: 0, verificationDisabled: 0, verificationUnknown: 0 },
      coverage: { state: state === "complete" ? "complete" : "partial", knownFunctionFlagFraction: null },
      functionVerificationSharePercent: null,
    } });
    expect(result).not.toHaveProperty("envelope");
  });

  it.each([false, true])("retains the known flag %s without interpreting rotation impact or safety", verifyJwt => {
    const e = scored({ ...known(), functions: { state: "complete", records: [{ alias: "one", verifyJwt }] } });
    expect(e.findings.functions.records).toEqual([{ alias: "one", verifyJwt }]);
    expect(e.decision).toMatchObject({ verdict: "observed_jwt_configuration_inventory", score: verifyJwt ? 100 : 0, confidence: 1 });
    expect(e.impact.affected_count).toBe(0);
    expect(e.degraded).toEqual([]);
  });

  it("does not mix secret-name classifications into the function score or its coverage denominator", () => {
    const input = { ...known(), functions: { state: "complete", records: [{ alias: "one", verifyJwt: false }] } };
    const empty = scored(input);
    const matches = scored({ ...input, secrets: { state: "complete", nameRuleAlias: "jwt_name_rule", records: Array.from({ length: 24 }, (_, i) => ({ alias: "s" + i, nameMatchesRule: true })) } });
    expect(matches.decision.score).toBe(empty.decision.score);
    expect(matches.decision.confidence).toBe(empty.decision.confidence);
    expect(matches.findings.counts).toMatchObject({ verificationDisabled: 1, nameRuleMatches: 24, selectedSecrets: 24 });
    expect(matches.impact.affected_resources).toEqual([]);
  });

  it("accepts independent PostgREST presence flags without inventing mutually exclusive signing modes", () => {
    for (const legacySecretConfigured of [false, true]) {
      for (const signingKeyReference of ["present", "absent"]) {
        const postgrest = { state: "complete", legacySecretConfigured, signingKeyReference };
        const e = scored({ ...known(), postgrest });
        expect(e.findings.postgrest).toEqual(postgrest);
        expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "observed_jwt_configuration_inventory" });
      }
    }
  });

  it("keeps metadata source degradation visible even with full function-flag coverage", () => {
    const input = { ...known(), postgrest: { state: "unavailable", legacySecretConfigured: null, signingKeyReference: "unknown" }, secrets: { state: "unavailable", nameRuleAlias: "jwt_name_rule", records: [] } };
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_jwt_configuration_inventory" });
    expect(e.findings.coverage).toEqual({ state: "partial", knownFunctionFlagFraction: 1 });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
    expect(e.join.sources).toEqual([
      { source: "supplied_postgrest_configuration_flags", status: "degraded", records: 0 },
      { source: "supplied_function_verification_flags", status: "ok", records: 1 },
      { source: "supplied_secret_name_rule_classifications", status: "degraded", records: 0 },
    ]);
  });

  it("retains field-level unknowns within complete caller-declared sources", () => {
    const e = scored({ ...known(), postgrest: { state: "complete", legacySecretConfigured: null, signingKeyReference: "unknown" }, secrets: { state: "complete", nameRuleAlias: "jwt_name_rule", records: [{ alias: "unknown", nameMatchesRule: null }] } });
    expect(e.findings.postgrest).toEqual({ state: "complete", legacySecretConfigured: null, signingKeyReference: "unknown" });
    expect(e.findings.counts.nameClassificationUnknown).toBe(1);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_jwt_configuration_inventory" });
    expect(e.join.sources.map(s => s.status)).toEqual(["degraded", "ok", "degraded"]);
  });

  it("does not infer absence from a partial empty secret collection", () => {
    const complete = scored(known());
    const partial = scored({ ...known(), secrets: { state: "partial", nameRuleAlias: "jwt_name_rule", records: [] } });
    expect(complete.findings.secrets.state).toBe("complete");
    expect(partial.findings.secrets.state).toBe("partial");
    expect(partial.findings.counts.selectedSecrets).toBe(0);
    expect(partial.decision.verdict).toBe("partial_jwt_configuration_inventory");
    expect(partial.findings).not.toHaveProperty("noJwtSecrets");
    expect(partial.findings).not.toHaveProperty("unaffectedFunctions");
  });

  it("keeps function and secret aliases in independent namespaces", () => {
    const e = scored({ ...known(), functions: { state: "complete", records: [{ alias: "same", verifyJwt: true }] }, secrets: { state: "complete", nameRuleAlias: "jwt_name_rule", records: [{ alias: "same", nameMatchesRule: false }] } });
    expect(e.findings.counts).toMatchObject({ selectedFunctions: 1, selectedSecrets: 1, verificationEnabled: 1, nameRuleNonmatches: 1 });
  });

  it("requires explicit flags, collection states, capture time and a bounded name-rule alias", () => {
    const input = known();
    for (const invalid of [
      { ...input, capturedAt: 0 }, { ...input, capturedAt: 1.5 }, { ...input, capturedAt: 4_102_444_801 },
      { ...input, capturedAt: "1000" }, { ...input, capturedAt: Number.NaN }, { ...input, capturedAt: Infinity },
      { ...input, basis: "live_project_jwt" },
      { ...input, postgrest: { ...input.postgrest, legacySecretConfigured: undefined } },
      { ...input, postgrest: { ...input.postgrest, signingKeyReference: undefined } },
      { ...input, functions: { state: "complete", records: [{ alias: "one" }] } },
      { ...input, functions: { state: "failed", records: [] } },
      { ...input, secrets: { ...input.secrets, nameRuleAlias: undefined } },
      { ...input, secrets: { ...input.secrets, nameRuleAlias: "" } },
      { ...input, secrets: { ...input.secrets, nameRuleAlias: "x".repeat(49) } },
      { ...input, secrets: { ...input.secrets, records: [{ alias: "one" }] } },
    ]) expect(JwtConfigurationInventoryInput.safeParse(invalid).success).toBe(false);
    expect(JwtConfigurationInventoryInput.safeParse({ ...input, capturedAt: 1 }).success).toBe(true);
    expect(JwtConfigurationInventoryInput.safeParse({ ...input, capturedAt: 4_102_444_800 }).success).toBe(true);
  });

  it("rejects unavailable sources with known observations and duplicate or oversized collections", () => {
    const input = base();
    for (const invalid of [
      { ...input, postgrest: { ...input.postgrest, state: "unavailable" } },
      { ...input, postgrest: { state: "unavailable", legacySecretConfigured: false, signingKeyReference: "unknown" } },
      { ...input, postgrest: { state: "unavailable", legacySecretConfigured: null, signingKeyReference: "absent" } },
      { ...input, functions: { ...input.functions, state: "unavailable" } },
      { ...input, secrets: { ...input.secrets, state: "unavailable" } },
      { ...input, functions: { state: "complete", records: [{ alias: "same", verifyJwt: true }, { alias: "same", verifyJwt: false }] } },
      { ...input, secrets: { ...input.secrets, records: [{ alias: "same", nameMatchesRule: true }, { alias: "same", nameMatchesRule: null }] } },
      { ...input, functions: { state: "complete", records: Array.from({ length: 25 }, (_, i) => ({ alias: "f" + i, verifyJwt: true })) } },
      { ...input, secrets: { ...input.secrets, records: Array.from({ length: 25 }, (_, i) => ({ alias: "s" + i, nameMatchesRule: false })) } },
    ]) expect(JwtConfigurationInventoryInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects raw secrets, keys, JWTs, raw names and unsupported provider details as dedicated fields", () => {
    const input = known();
    for (const field of ["jwt_secret", "jwt_signing_key_id", "secret", "value", "token", "name", "project_ref", "credential"]) {
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, [field]: "unsupported" }).success).toBe(false);
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, postgrest: { ...input.postgrest, [field]: "unsupported" } }).success).toBe(false);
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, functions: { state: "complete", records: [{ alias: "one", verifyJwt: true, [field]: "unsupported" }] } }).success).toBe(false);
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, secrets: { ...input.secrets, records: [{ alias: "one", nameMatchesRule: true, [field]: "unsupported" }] } }).success).toBe(false);
    }
    for (const value of ["true", 1, 0, "", undefined]) {
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, postgrest: { ...input.postgrest, legacySecretConfigured: value } }).success).toBe(false);
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, functions: { state: "complete", records: [{ alias: "one", verifyJwt: value }] } }).success).toBe(false);
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, secrets: { ...input.secrets, records: [{ alias: "one", nameMatchesRule: value }] } }).success).toBe(false);
    }
    for (const alias of ["", "a.b.c", "x".repeat(49), "a b", "a/b", "á", "person@example.invalid"]) {
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, scopeAlias: alias }).success).toBe(false);
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, functions: { state: "complete", records: [{ alias, verifyJwt: true }] } }).success).toBe(false);
      expect(JwtConfigurationInventoryInput.safeParse({ ...input, secrets: { ...input.secrets, records: [{ alias, nameMatchesRule: true }] } }).success).toBe(false);
    }
  });

  it("rejects fabricated source, count, coverage, share and order claims in findings", () => {
    const f = expected();
    for (const invalid of [
      { ...f, counts: { ...f.counts, selectedFunctions: 2 } },
      { ...f, counts: { ...f.counts, verificationEnabled: 2 } },
      { ...f, counts: { ...f.counts, knownNameClassifications: 3 } },
      { ...f, counts: { ...f.counts, nameRuleMatches: 2 } },
      { ...f, coverage: { state: "complete", knownFunctionFlagFraction: 2 / 3 } },
      { ...f, coverage: { state: "partial", knownFunctionFlagFraction: 1 } },
      { ...f, functionVerificationSharePercent: 33.33 },
      { ...f, functionVerificationSharePercent: null },
      { ...f, functions: { ...f.functions, records: [...f.functions.records].reverse() } },
      { ...f, secrets: { ...f.secrets, records: [...f.secrets.records].reverse() } },
      { ...f, postgrest: { ...f.postgrest, state: "unavailable" } },
      { ...f, functions: { ...f.functions, state: "unavailable" } },
      { ...f, hidden: true }, { ...f, counts: { ...f.counts, hidden: 1 } },
    ]) expect(JwtConfigurationInventoryFindings.safeParse(invalid).success).toBe(false);
  });

  it("sorts deterministically without mutating input and leaves analysis independent of report generation time", () => {
    const input = base();
    const original = JSON.stringify(input);
    const e = scored(input);
    expect(scored({ ...input, functions: { ...input.functions, records: [...input.functions.records].reverse() }, secrets: { ...input.secrets, records: [...input.secrets.records].reverse() } })).toEqual(e);
    expect(JSON.stringify(input)).toBe(original);
    const later = assessJwtConfigurationInventory(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored inventory");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum-cardinality and maximum-alias observations under the complete canonical cap", () => {
    const input = {
      ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800,
      postgrest: { state: "partial", legacySecretConfigured: null, signingKeyReference: "unknown" },
      functions: { state: "partial", records: Array.from({ length: 24 }, (_, i) => ({ alias: "f" + String(i).padStart(2, "0") + "x".repeat(45), verifyJwt: i === 0 ? true : i === 1 ? false : null })) },
      secrets: { state: "partial", nameRuleAlias: "r".repeat(48), records: Array.from({ length: 24 }, (_, i) => ({ alias: "s" + String(i).padStart(2, "0") + "x".repeat(45), nameMatchesRule: false })) },
    };
    const envelope = scored(input);
    const checked = prepareQualifiedEnvelope(TOOL, envelope, JwtConfigurationInventoryFindings);
    if (!checked.ok) throw Error(checked.reason);
    const unscored = assessJwtConfigurationInventory({ ...input, functions: { ...input.functions, records: input.functions.records.map(r => ({ ...r, verifyJwt: null })) } }, now);
    if (unscored.kind !== "not_scored") throw Error("Expected complete unscored evidence");
    const unscoredRecord = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings };
    const unscoredBytes = Buffer.byteLength(JSON.stringify(unscoredRecord), "utf8");
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    expect(unscoredBytes).toBeLessThan(20_000);
    expect(envelope.findings.functions.records).toHaveLength(24);
    expect(envelope.findings.secrets.records).toHaveLength(24);
    expect(unscored.findings.functions.records).toHaveLength(24);
    expect(unscored.findings.secrets.records).toHaveLength(24);
    expect(unscored.findings.counts.nameRuleNonmatches).toBe(24);
    console.info("HUGR_JWT_CONFIGURATION_INVENTORY_BOUND " + JSON.stringify({
      tool: TOOL, functions: 24, secrets: 24, envelopeBytes: checked.utf8Bytes, unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
