import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  assessEnvPresenceTransition, EnvPresenceTransitionInput, EnvPresenceTransitionFindings, TOOL,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", target: "production", baselineAt: 1000, currentAt: 2000,
  selectionState: "complete", basis: "supplied_same_scope_target_env_presence",
  rows: [
    {alias: "d", expected: "absent", baseline: "present", current: "present"},
    {alias: "b", expected: "present", baseline: "confirmed_absent", current: "present"},
    {alias: "a", expected: "absent", baseline: "confirmed_absent", current: "confirmed_absent"},
    {alias: "c", expected: "present", baseline: "present", current: "confirmed_absent"},
  ],
});
const assess = (raw: unknown = base()) => {
  const result = assessEnvPresenceTransition(raw, now);
  if (result.kind !== "validated_candidate") throw Error("expected scored report");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, EnvPresenceTransitionFindings, 20_000);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
};

// Independently specified truth table: no production classifiers or derived oracle logic.
// Each row states expectation, baseline, current, and all four expected classifications.
const truthTable = [
  {expected: "present", baseline: "present", current: "present", baselineCheck: "matched", currentCheck: "matched", presenceTransition: "remained_present", alignmentTransition: "sustained_match", score: 0},
  {expected: "present", baseline: "present", current: "confirmed_absent", baselineCheck: "matched", currentCheck: "mismatched", presenceTransition: "became_absent", alignmentTransition: "new_mismatch", score: 100},
  {expected: "present", baseline: "present", current: "unknown", baselineCheck: "matched", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "present", baseline: "confirmed_absent", current: "present", baselineCheck: "mismatched", currentCheck: "matched", presenceTransition: "became_present", alignmentTransition: "new_match", score: 0},
  {expected: "present", baseline: "confirmed_absent", current: "confirmed_absent", baselineCheck: "mismatched", currentCheck: "mismatched", presenceTransition: "remained_absent", alignmentTransition: "persistent_mismatch", score: 100},
  {expected: "present", baseline: "confirmed_absent", current: "unknown", baselineCheck: "mismatched", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "present", baseline: "unknown", current: "present", baselineCheck: "unknown", currentCheck: "matched", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "present", baseline: "unknown", current: "confirmed_absent", baselineCheck: "unknown", currentCheck: "mismatched", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "present", baseline: "unknown", current: "unknown", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "absent", baseline: "present", current: "present", baselineCheck: "mismatched", currentCheck: "mismatched", presenceTransition: "remained_present", alignmentTransition: "persistent_mismatch", score: 100},
  {expected: "absent", baseline: "present", current: "confirmed_absent", baselineCheck: "mismatched", currentCheck: "matched", presenceTransition: "became_absent", alignmentTransition: "new_match", score: 0},
  {expected: "absent", baseline: "present", current: "unknown", baselineCheck: "mismatched", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "absent", baseline: "confirmed_absent", current: "present", baselineCheck: "matched", currentCheck: "mismatched", presenceTransition: "became_present", alignmentTransition: "new_mismatch", score: 100},
  {expected: "absent", baseline: "confirmed_absent", current: "confirmed_absent", baselineCheck: "matched", currentCheck: "matched", presenceTransition: "remained_absent", alignmentTransition: "sustained_match", score: 0},
  {expected: "absent", baseline: "confirmed_absent", current: "unknown", baselineCheck: "matched", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "absent", baseline: "unknown", current: "present", baselineCheck: "unknown", currentCheck: "mismatched", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "absent", baseline: "unknown", current: "confirmed_absent", baselineCheck: "unknown", currentCheck: "matched", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "absent", baseline: "unknown", current: "unknown", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "unknown", baseline: "present", current: "present", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "remained_present", alignmentTransition: "incomplete", score: null},
  {expected: "unknown", baseline: "present", current: "confirmed_absent", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "became_absent", alignmentTransition: "incomplete", score: null},
  {expected: "unknown", baseline: "present", current: "unknown", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "unknown", baseline: "confirmed_absent", current: "present", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "became_present", alignmentTransition: "incomplete", score: null},
  {expected: "unknown", baseline: "confirmed_absent", current: "confirmed_absent", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "remained_absent", alignmentTransition: "incomplete", score: null},
  {expected: "unknown", baseline: "confirmed_absent", current: "unknown", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "unknown", baseline: "unknown", current: "present", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "unknown", baseline: "unknown", current: "confirmed_absent", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
  {expected: "unknown", baseline: "unknown", current: "unknown", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete", score: null},
] as const;

describe(TOOL, () => {
  it.each(truthTable)("classifies expected=$expected baseline=$baseline current=$current", spec => {
    const {expected, baseline, current, baselineCheck, currentCheck, presenceTransition, alignmentTransition, score} = spec;
    const inputRow = {alias: "entry", expected, baseline, current};
    const result = assessEnvPresenceTransition({...base(), rows: [inputRow]}, now);
    const findings = result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
    expect(findings.rows).toEqual([{...inputRow, baselineCheck, currentCheck, presenceTransition, alignmentTransition}]);
    if (score === null) {
      expect(result.kind).toBe("not_scored");
      expect(findings.counts).toMatchObject({selected: 1, comparable: 0, incomplete: 1});
      expect(findings.baselineMismatchSharePercent).toBeNull();
      expect(findings.currentMismatchSharePercent).toBeNull();
    } else {
      expect(result.kind).toBe("validated_candidate");
      if (result.kind !== "validated_candidate") throw Error("expected scored table row");
      expect(result.envelope.decision).toMatchObject({score, confidence: 1});
      expect(findings.counts).toMatchObject({selected: 1, comparable: 1, incomplete: 0});
      expect(prepareQualifiedEnvelope(TOOL, result.envelope, EnvPresenceTransitionFindings, 20_000).ok).toBe(true);
    }
  });

  it("distinguishes all four alignment transitions and their shared comparison cohort", () => {
    const e = assess();
    expect(e.findings.rows.map(r => [r.alias, r.presenceTransition, r.alignmentTransition])).toEqual([
      ["a", "remained_absent", "sustained_match"],
      ["b", "became_present", "new_match"],
      ["c", "became_absent", "new_mismatch"],
      ["d", "remained_present", "persistent_mismatch"],
    ]);
    expect(e.findings.counts).toEqual({
      selected: 4, baselineComparable: 4, currentComparable: 4, comparable: 4, incomplete: 0,
      baselineMatched: 2, baselineMismatched: 2, currentMatched: 2, currentMismatched: 2,
      sustainedMatch: 1, newMatch: 1, newMismatch: 1, persistentMismatch: 1,
    });
    expect(e.findings.baselineMismatchSharePercent).toBe(50);
    expect(e.findings.currentMismatchSharePercent).toBe(50);
    expect(e.decision).toMatchObject({score: 50, confidence: 1, verdict: "observed_env_presence_transitions"});
    expect(e.impact.affected_resources).toEqual(["c", "d"]);
    expect(e.decision.score_semantics).toContain("not recovery success, value correctness or runtime readiness");
    expect(e.join.sources).toEqual([{source: "supplied_env_presence_observations", status: "ok", records: 4}]);
    expect(e.degraded).toEqual([]);
    expect(e.next_actions).toEqual([]);
  });

  it("keeps one-sided checks and expectation-free presence changes outside the fixed cohort", () => {
    const e = assess({...base(), rows: [...base().rows,
      {alias: "e", expected: "present", baseline: "unknown", current: "confirmed_absent"},
      {alias: "f", expected: "present", baseline: "confirmed_absent", current: "unknown"},
      {alias: "g", expected: "unknown", baseline: "present", current: "confirmed_absent"},
    ]});
    expect(e.findings.rows.slice(4)).toEqual([
      {alias: "e", expected: "present", baseline: "unknown", current: "confirmed_absent", baselineCheck: "unknown", currentCheck: "mismatched", presenceTransition: "unknown", alignmentTransition: "incomplete"},
      {alias: "f", expected: "present", baseline: "confirmed_absent", current: "unknown", baselineCheck: "mismatched", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete"},
      {alias: "g", expected: "unknown", baseline: "present", current: "confirmed_absent", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "became_absent", alignmentTransition: "incomplete"},
    ]);
    expect(e.findings.counts).toEqual({
      selected: 7, baselineComparable: 5, currentComparable: 5, comparable: 4, incomplete: 3,
      baselineMatched: 2, baselineMismatched: 3, currentMatched: 2, currentMismatched: 3,
      sustainedMatch: 1, newMatch: 1, newMismatch: 1, persistentMismatch: 1,
    });
    expect(e.findings.baselineMismatchSharePercent).toBe(50);
    expect(e.findings.currentMismatchSharePercent).toBe(50);
    expect(e.decision).toMatchObject({score: 50, confidence: 4 / 7, verdict: "partial_env_presence_transitions"});
    expect(e.impact.affected_resources).toEqual(["c", "d", "e"]);
    expect(e.impact.affected_count).toBe(3);
    expect(e.degraded[0]?.confidence_penalty).toBe(1 - 4 / 7);
  });

  it("uses equal denominators even when independent baseline and current coverage differ", () => {
    const e = assess({...base(), rows: [
      {alias: "a", expected: "present", baseline: "confirmed_absent", current: "present"},
      {alias: "b", expected: "present", baseline: "present", current: "confirmed_absent"},
      {alias: "c", expected: "absent", baseline: "confirmed_absent", current: "confirmed_absent"},
      {alias: "d", expected: "present", baseline: "unknown", current: "confirmed_absent"},
      {alias: "e", expected: "absent", baseline: "unknown", current: "present"},
    ]});
    expect(e.findings.counts).toEqual({
      selected: 5, baselineComparable: 3, currentComparable: 5, comparable: 3, incomplete: 2,
      baselineMatched: 2, baselineMismatched: 1, currentMatched: 2, currentMismatched: 3,
      sustainedMatch: 1, newMatch: 1, newMismatch: 1, persistentMismatch: 0,
    });
    expect(e.findings.baselineMismatchSharePercent).toBe(33.33);
    expect(e.findings.currentMismatchSharePercent).toBe(33.33);
    expect(e.decision).toMatchObject({score: 33.33, confidence: 0.6});
    expect(e.impact.affected_resources).toEqual(["b", "d", "e"]);
  });

  it("retains partial selection independently of otherwise complete row evidence", () => {
    const e = assess({...base(), selectionState: "partial"});
    expect(e.decision).toMatchObject({score: 50, confidence: 1, verdict: "partial_env_presence_transitions"});
    expect(e.findings.selectionState).toBe("partial");
    expect(e.join.sources[0]?.status).toBe("degraded");
    expect(e.degraded).toHaveLength(1);
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("retains full typed unscored evidence including known mismatches and presence changes", () => {
    const input = {...base(), rows: [
      {alias: "d", expected: "unknown", baseline: "unknown", current: "unknown"},
      {alias: "b", expected: "absent", baseline: "present", current: "unknown"},
      {alias: "a", expected: "present", baseline: "unknown", current: "confirmed_absent"},
      {alias: "c", expected: "unknown", baseline: "confirmed_absent", current: "present"},
    ]};
    const result = assessEnvPresenceTransition(input, now);
    expect(result).toEqual({
      kind: "not_scored", reason: "insufficient_evidence",
      findings: {
        scopeAlias: "sample", target: "production", baselineAt: 1000, currentAt: 2000,
        selectionState: "complete", basis: "supplied_same_scope_target_env_presence",
        rows: [
          {alias: "a", expected: "present", baseline: "unknown", current: "confirmed_absent", baselineCheck: "unknown", currentCheck: "mismatched", presenceTransition: "unknown", alignmentTransition: "incomplete"},
          {alias: "b", expected: "absent", baseline: "present", current: "unknown", baselineCheck: "mismatched", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete"},
          {alias: "c", expected: "unknown", baseline: "confirmed_absent", current: "present", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "became_present", alignmentTransition: "incomplete"},
          {alias: "d", expected: "unknown", baseline: "unknown", current: "unknown", baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete"},
        ],
        counts: {
          selected: 4, baselineComparable: 1, currentComparable: 1, comparable: 0, incomplete: 4,
          baselineMatched: 0, baselineMismatched: 1, currentMatched: 0, currentMismatched: 1,
          sustainedMatch: 0, newMatch: 0, newMismatch: 0, persistentMismatch: 0,
        },
        baselineMismatchSharePercent: null, currentMismatchSharePercent: null,
      },
    });
    if (result.kind !== "not_scored") throw Error("expected unscored report");
    expect(EnvPresenceTransitionFindings.parse(result.findings)).toEqual(result.findings);
    expect(assessEnvPresenceTransition({...input, rows: [...input.rows].reverse()}, now)).toEqual(result);
  });

  it("requires observations and never treats omitted or unknown evidence as absence", () => {
    const incomplete = {alias: "entry", expected: "absent", baseline: "unknown", current: "unknown"};
    expect(assessEnvPresenceTransition({...base(), rows: [incomplete]}, now)).toMatchObject({
      kind: "not_scored", findings: {rows: [{...incomplete, baselineCheck: "unknown", currentCheck: "unknown", presenceTransition: "unknown", alignmentTransition: "incomplete"}]},
    });
    for (const value of [null, undefined, "absent", "missing", false, 0]) {
      for (const field of ["baseline", "current"]) {
        expect(EnvPresenceTransitionInput.safeParse({...base(), rows: [{...incomplete, [field]: value}]}).success).toBe(false);
      }
    }
    for (const value of [null, undefined, "confirmed_absent", "missing", false, 0]) {
      expect(EnvPresenceTransitionInput.safeParse({...base(), rows: [{...incomplete, expected: value}]}).success).toBe(false);
    }
  });

  it("enforces ordered bounded integer timestamps without consulting the system clock", () => {
    for (const value of [0, -1, 1.5, 4_102_444_801, "1000", null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(EnvPresenceTransitionInput.safeParse({...base(), baselineAt: value}).success).toBe(false);
      expect(EnvPresenceTransitionInput.safeParse({...base(), currentAt: value}).success).toBe(false);
    }
    for (const currentAt of [999, 1000]) {
      expect(EnvPresenceTransitionInput.safeParse({...base(), currentAt}).success).toBe(false);
    }
    expect(assess({...base(), baselineAt: 1, currentAt: 2}).findings.currentAt).toBe(2);
    expect(assess({...base(), baselineAt: 4_102_444_799, currentAt: 4_102_444_800}).findings.baselineAt).toBe(4_102_444_799);
    const later = assessEnvPresenceTransition(base(), () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("expected scored report");
    expect(later.envelope.findings).toEqual(assess().findings);
    expect(later.envelope.decision).toEqual(assess().decision);
  });

  it("retains the declared target and rejects unsupported scope or sensitive payload fields", () => {
    for (const target of ["production", "preview", "development"]) {
      const e = assess({...base(), target});
      expect(e.scope.target).toBe(target);
      expect(e.findings.target).toBe(target);
    }
    for (const target of ["", "Production", "staging", "all", null, undefined]) {
      expect(EnvPresenceTransitionInput.safeParse({...base(), target}).success).toBe(false);
    }
    for (const raw of [
      {...base(), basis: "provider_envs"}, {...base(), selectionState: "unavailable"},
      {...base(), projectId: "unsupported"}, {...base(), teamId: "unsupported"},
      {...base(), deploymentId: "unsupported"}, {...base(), value: "unsupported"},
      {...base(), recoveryAt: 2000},
      {...base(), rows: [{...base().rows[0], env_var_key: "unsupported"}]},
      {...base(), rows: [{...base().rows[0], value: "unsupported"}]},
      {...base(), rows: [{...base().rows[0], secret: "unsupported"}]},
      {...base(), rows: [{...base().rows[0], target: "preview"}]},
      {...base(), rows: [{...base().rows[0], recovery: "present"}]},
    ]) expect(EnvPresenceTransitionInput.safeParse(raw).success).toBe(false);
  });

  it("bounds aliases and selections and rejects duplicate aliases without normalization", () => {
    for (const alias of ["", "x".repeat(49), "key.name", "a/b", "a b", "é", " key "]) {
      expect(EnvPresenceTransitionInput.safeParse({...base(), scopeAlias: alias}).success).toBe(false);
      expect(EnvPresenceTransitionInput.safeParse({...base(), rows: [{...base().rows[0], alias}]}).success).toBe(false);
    }
    for (const rows of [[], [base().rows[0], base().rows[0]],
      Array.from({length: 25}, (_, i) => ({...base().rows[0], alias: "a" + i})),
    ]) expect(EnvPresenceTransitionInput.safeParse({...base(), rows}).success).toBe(false);
    expect(assess({...base(), rows: [
      {...base().rows[0], alias: "a"}, {...base().rows[0], alias: "A"},
    ]}).findings.rows.map(r => r.alias)).toEqual(["A", "a"]);
    expect(assess({...base(), scopeAlias: "s", rows: [{...base().rows[0], alias: "a_-0"}]}).findings.scopeAlias).toBe("s");
  });

  it("is permutation invariant and leaves caller data unchanged", () => {
    const input = base();
    const original = JSON.parse(JSON.stringify(input));
    for (const r of input.rows) Object.freeze(r);
    Object.freeze(input.rows);
    Object.freeze(input);
    const result = assess(input);
    expect(assess({...input, rows: [...input.rows].reverse()})).toEqual(result);
    expect(assess({...input, rows: [...input.rows.slice(2), ...input.rows.slice(0, 2)]})).toEqual(result);
    expect(input).toEqual(original);
  });

  it("publishes twenty-four maximum aliases with all current mismatch evidence below 20,000 bytes", () => {
    const rows = Array.from({length: 24}, (_, i) => ({
      alias: "a" + String(i).padStart(2, "0") + "x".repeat(45),
      expected: "present", baseline: "confirmed_absent", current: "confirmed_absent",
    }));
    const input = {...base(), scopeAlias: "s".repeat(48), target: "development", selectionState: "partial", baselineAt: 4_102_444_799, currentAt: 4_102_444_800, rows};
    const e = assess(input);
    expect(e.findings.rows).toHaveLength(24);
    expect(e.findings.rows.every(r => r.alias.length === 48 && r.alignmentTransition === "persistent_mismatch")).toBe(true);
    expect(e.impact.affected_resources).toHaveLength(24);
    expect(e.findings.baselineMismatchSharePercent).toBe(100);
    expect(e.findings.currentMismatchSharePercent).toBe(100);
    expect(e.decision).toMatchObject({score: 100, confidence: 1});
    expect(e.degraded).toHaveLength(1);
    const checked = prepareQualifiedEnvelope(TOOL, e, EnvPresenceTransitionFindings, 20_000);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    console.info("HUGR_EVENT_CHANGE_ENVIRONMENT " + JSON.stringify({
      tool: TOOL, kind: "scored_maximum", rows: 24,
      inputBytes: Buffer.byteLength(JSON.stringify(input)), envelopeBytes: checked.utf8Bytes,
      providerCalls: 0, providerCallEvidence: "source_review_no_provider_import_or_call_path",
    }));
  });

  it("retains twenty-four maximum-alias unscored rows below the publication payload bound", () => {
    const rows = Array.from({length: 24}, (_, i) => ({
      alias: "a" + String(i).padStart(2, "0") + "x".repeat(45),
      expected: "unknown", baseline: "confirmed_absent", current: "confirmed_absent",
    }));
    const input = {...base(), scopeAlias: "s".repeat(48), baselineAt: 4_102_444_799, currentAt: 4_102_444_800, rows};
    const result = assessEnvPresenceTransition(input, now);
    if (result.kind !== "not_scored") throw Error("expected unscored report");
    expect(EnvPresenceTransitionFindings.parse(result.findings)).toEqual(result.findings);
    expect(result.findings.rows).toHaveLength(24);
    expect(result.findings.rows.every(r => r.alias.length === 48 && r.presenceTransition === "remained_absent" && r.alignmentTransition === "incomplete")).toBe(true);
    expect(result.findings.counts).toEqual({
      selected: 24, baselineComparable: 0, currentComparable: 0, comparable: 0, incomplete: 24,
      baselineMatched: 0, baselineMismatched: 0, currentMatched: 0, currentMismatched: 0,
      sustainedMatch: 0, newMatch: 0, newMismatch: 0, persistentMismatch: 0,
    });
    expect(result.findings.baselineMismatchSharePercent).toBeNull();
    expect(result.findings.currentMismatchSharePercent).toBeNull();
    const evidence = {protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: result.findings};
    const evidenceBytes = Buffer.byteLength(JSON.stringify(evidence));
    expect(evidenceBytes).toBeLessThan(20_000);
    console.info("HUGR_EVENT_CHANGE_ENVIRONMENT " + JSON.stringify({
      tool: TOOL, kind: "unscored_maximum", rows: 24,
      inputBytes: Buffer.byteLength(JSON.stringify(input)), evidenceBytes,
      providerCalls: 0, providerCallEvidence: "source_review_no_provider_import_or_call_path",
    }));
  });
});
