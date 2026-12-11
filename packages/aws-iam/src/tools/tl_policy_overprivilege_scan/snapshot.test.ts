import { describe, expect, it } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { ActionPatternInput, ActionPatternFindings, assessActionPattern, TOOL } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const basis = "supplied_selected_action_statements_and_candidate_actions" as const;
const statement = (alias: string, effect: "Allow" | "Deny", actionPatterns: string[] | null) =>
  ({ alias, effect, actionPatterns });
const base = () => ({
  scopeAlias: "selected_scope", capturedAt: 500, selectionState: "complete" as const, basis,
  statements: [
    statement("z_unknown_deny", "Deny", null),
    statement("c_deny", "Deny", ["s3:Get?bject", "iam:Delete*"]),
    statement("b_allow", "Allow", ["s3:Get*", "iam:PassRole", "IAM:*Role", "iam:Get*"]),
    statement("a_allow", "Allow", ["ec2:Describe*"]),
  ],
  candidateActions: ["s3:GetObject", "IAM:GetRole", "iam:DeleteUser", "ec2:DescribeInstances", "lambda:InvokeFunction", "iam:PassRole"],
});
const mixedCounts = {
  candidates: 6, statements: 4, knownStatements: 3, unknownStatements: 1,
  allowMatched: 4, allowNotMatched: 2, allowUnknown: 0, allowKnown: 6,
  denyMatched: 2, denyNotMatched: 0, denyUnknown: 4, denyKnown: 2, bothMatched: 1,
};
const mixedFindings = (): ReturnType<typeof ActionPatternFindings.parse> => ({
  scopeAlias: "selected_scope", capturedAt: 500, selectionState: "complete", basis,
  statements: [
    statement("a_allow", "Allow", ["ec2:Describe*"]),
    statement("b_allow", "Allow", ["IAM:*Role", "iam:Get*", "iam:PassRole", "s3:Get*"]),
    statement("c_deny", "Deny", ["iam:Delete*", "s3:Get?bject"]),
    statement("z_unknown_deny", "Deny", null),
  ],
  candidates: [
    { action: "ec2:DescribeInstances", allowMatchState: "matched", denyMatchState: "unknown", allowMatches: [{ statementAlias: "a_allow", patternIndexes: [0] }], denyMatches: [] },
    { action: "iam:DeleteUser", allowMatchState: "not_matched", denyMatchState: "matched", allowMatches: [], denyMatches: [{ statementAlias: "c_deny", patternIndexes: [0] }] },
    { action: "IAM:GetRole", allowMatchState: "matched", denyMatchState: "unknown", allowMatches: [{ statementAlias: "b_allow", patternIndexes: [0, 1] }], denyMatches: [] },
    { action: "iam:PassRole", allowMatchState: "matched", denyMatchState: "unknown", allowMatches: [{ statementAlias: "b_allow", patternIndexes: [0, 2] }], denyMatches: [] },
    { action: "lambda:InvokeFunction", allowMatchState: "not_matched", denyMatchState: "unknown", allowMatches: [], denyMatches: [] },
    { action: "s3:GetObject", allowMatchState: "matched", denyMatchState: "matched", allowMatches: [{ statementAlias: "b_allow", patternIndexes: [3] }], denyMatches: [{ statementAlias: "c_deny", patternIndexes: [1] }] },
  ],
  unknownStatements: { allow: [], deny: ["z_unknown_deny"] },
  counts: mixedCounts,
  allowMatchSharePercent: 66.67,
});
const scored = (raw: unknown = base()) => {
  const report = assessActionPattern(raw, now);
  if (report.kind !== "validated_candidate") throw Error("Expected scored Action-pattern report");
  const checked = prepareQualifiedEnvelope(TOOL, report.envelope, ActionPatternFindings);
  if (!checked.ok) throw Error(checked.reason);
  return report.envelope;
};
const findings = (raw: unknown) => {
  const report = assessActionPattern(raw, now);
  return report.kind === "not_scored" ? report.findings : report.envelope.findings;
};
const minimal = (patterns: string[], actions: string[]) => ({
  ...base(), statements: [statement("probe", "Allow", patterns)], candidateActions: actions,
});

describe("offline selected IAM Action-pattern matching", () => {
  it("retains the complete sorted evidence and every Allow/Deny witness with an independently derived score", () => {
    const envelope = scored();
    expect(envelope.findings).toEqual(mixedFindings());
    expect(envelope.decision).toMatchObject({ score: 66.67, confidence: 1, counts: mixedCounts, verdict: "partial_action_pattern_observations" });
    expect(envelope.impact.affected_resources).toEqual(["a_allow", "b_allow", "c_deny"]);
    expect(envelope.join.sources).toEqual([
      { source: "supplied_action_statements", status: "degraded", records: 4 },
      { source: "supplied_candidate_actions", status: "ok", records: 6 },
    ]);
  });

  it.each([
    { pattern: "IAM:getrole", action: "iam:GetRole", matched: true },
    { pattern: "*", action: "s3:GetObject", matched: true },
    { pattern: "iam:*", action: "IAM:PassRole", matched: true },
    { pattern: "iam:*", action: "s3:GetObject", matched: false },
    { pattern: "s3:GetObject*", action: "s3:GetObject", matched: true },
    { pattern: "s3:GetObject*", action: "s3:GetObjectVersion", matched: true },
    { pattern: "s3:Get?bject", action: "s3:GetObject", matched: true },
    { pattern: "s3:Get?bject", action: "s3:Getbject", matched: false },
    { pattern: "s3:Get?bject", action: "s3:GetXXbject", matched: false },
    { pattern: "iam:PassRole", action: "iam:PassRoleExtra", matched: false },
    { pattern: "iam:PassRole", action: "iam:ExtraPassRole", matched: false },
    { pattern: "iam:*Role", action: "iam:GetRole", matched: true },
    { pattern: "iam:*Role", action: "iam:GetRolePolicy", matched: false },
  ])("matches $pattern against $action as $matched", ({ pattern, action, matched }) => {
    const envelope = scored(minimal([pattern], [action]));
    expect(envelope.findings.candidates).toEqual([{
      action, allowMatchState: matched ? "matched" : "not_matched", denyMatchState: "not_matched",
      allowMatches: matched ? [{ statementAlias: "probe", patternIndexes: [0] }] : [], denyMatches: [],
    }]);
    expect(envelope.findings.statements[0]?.actionPatterns).toEqual([pattern]);
    expect(envelope.decision).toMatchObject({ score: matched ? 100 : 0, confidence: 1 });
  });

  it("does not cancel Allow matches when Deny matches exist", () => {
    const input = minimal(["iam:*", "*"], ["iam:PassRole"]);
    const before = scored(input);
    const after = scored({ ...input, statements: [...input.statements, statement("deny", "Deny", ["iam:PassRole", "iam:Pass*"])] });
    expect(after.decision.score).toBe(before.decision.score);
    expect(after.findings.candidates[0]).toEqual({
      action: "iam:PassRole", allowMatchState: "matched", denyMatchState: "matched",
      allowMatches: [{ statementAlias: "probe", patternIndexes: [0, 1] }],
      denyMatches: [{ statementAlias: "deny", patternIndexes: [0, 1] }],
    });
    expect(after.findings.counts.bothMatched).toBe(1);
  });

  it("keeps positive matches while excluding unknown Allow absence claims from the denominator", () => {
    const envelope = scored({ ...base(), statements: [
      statement("unknown_allow", "Allow", null),
      statement("allow", "Allow", ["iam:PassRole"]),
      statement("deny", "Deny", ["s3:GetObject"]),
    ], candidateActions: ["s3:GetObject", "iam:PassRole", "ec2:StartInstances"] });
    expect(envelope.findings.candidates).toEqual([
      { action: "ec2:StartInstances", allowMatchState: "unknown", denyMatchState: "not_matched", allowMatches: [], denyMatches: [] },
      { action: "iam:PassRole", allowMatchState: "matched", denyMatchState: "not_matched", allowMatches: [{ statementAlias: "allow", patternIndexes: [0] }], denyMatches: [] },
      { action: "s3:GetObject", allowMatchState: "unknown", denyMatchState: "matched", allowMatches: [], denyMatches: [{ statementAlias: "deny", patternIndexes: [0] }] },
    ]);
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 1 / 3, verdict: "partial_action_pattern_observations" });
    expect(envelope.findings.counts).toMatchObject({ allowMatched: 1, allowNotMatched: 0, allowUnknown: 2, allowKnown: 1, denyMatched: 1, denyNotMatched: 2, denyUnknown: 0 });
    expect(envelope.decision.score_semantics).toContain("unknown states are excluded");
  });

  it("marks absent matches unknown in a partial selection, even without named unknown statements", () => {
    const envelope = scored({ ...minimal(["iam:PassRole"], ["iam:PassRole", "ec2:StartInstances"]), selectionState: "partial" });
    expect(envelope.findings.candidates.map(item => [item.action, item.allowMatchState, item.denyMatchState])).toEqual([
      ["ec2:StartInstances", "unknown", "unknown"], ["iam:PassRole", "matched", "unknown"],
    ]);
    expect(envelope.findings.unknownStatements).toEqual({ allow: [], deny: [] });
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 0.5, verdict: "partial_action_pattern_observations" });
  });

  it("distinguishes a complete empty selected Action set from a partial empty set", () => {
    const input = { ...base(), statements: [], candidateActions: ["iam:PassRole"] };
    const complete = scored(input);
    expect(complete.findings.candidates).toEqual([{
      action: "iam:PassRole", allowMatchState: "not_matched", denyMatchState: "not_matched", allowMatches: [], denyMatches: [],
    }]);
    expect(complete.decision).toMatchObject({ score: 0, confidence: 1, verdict: "no_allow_action_pattern_matches" });
    expect(complete.degraded).toEqual([]);
    const partial = assessActionPattern({ ...input, selectionState: "partial" }, now);
    expect(partial.kind).toBe("not_scored");
    if (partial.kind !== "not_scored") throw Error("Expected unknown empty selection");
    expect(partial.findings.candidates).toEqual([{
      action: "iam:PassRole", allowMatchState: "unknown", denyMatchState: "unknown", allowMatches: [], denyMatches: [],
    }]);
    expect(partial.findings.allowMatchSharePercent).toBeNull();
    expect(ActionPatternFindings.parse(partial.findings)).toEqual(partial.findings);
  });

  it("retains known Deny evidence when every Allow match state is unknown and no score exists", () => {
    const input = { ...base(), statements: [
      statement("z_unknown_allow", "Allow", null),
      statement("b_known_deny", "Deny", ["s3:Get*", "iam:*"]),
      statement("a_unknown_deny", "Deny", null),
    ], candidateActions: ["s3:GetObject", "ec2:StartInstances", "IAM:PassRole"] };
    const report = assessActionPattern(input, now);
    expect(report).toEqual({
      kind: "not_scored", reason: "insufficient_evidence", findings: {
        scopeAlias: "selected_scope", capturedAt: 500, selectionState: "complete", basis,
        statements: [
          statement("a_unknown_deny", "Deny", null),
          statement("b_known_deny", "Deny", ["iam:*", "s3:Get*"]),
          statement("z_unknown_allow", "Allow", null),
        ],
        candidates: [
          { action: "ec2:StartInstances", allowMatchState: "unknown", denyMatchState: "unknown", allowMatches: [], denyMatches: [] },
          { action: "IAM:PassRole", allowMatchState: "unknown", denyMatchState: "matched", allowMatches: [], denyMatches: [{ statementAlias: "b_known_deny", patternIndexes: [0] }] },
          { action: "s3:GetObject", allowMatchState: "unknown", denyMatchState: "matched", allowMatches: [], denyMatches: [{ statementAlias: "b_known_deny", patternIndexes: [1] }] },
        ],
        unknownStatements: { allow: ["z_unknown_allow"], deny: ["a_unknown_deny"] },
        counts: {
          candidates: 3, statements: 3, knownStatements: 1, unknownStatements: 2,
          allowMatched: 0, allowNotMatched: 0, allowUnknown: 3, allowKnown: 0,
          denyMatched: 2, denyNotMatched: 0, denyUnknown: 1, denyKnown: 2, bothMatched: 0,
        },
        allowMatchSharePercent: null,
      },
    });
    if (report.kind !== "not_scored") throw Error("Expected unscored report");
    expect(ActionPatternFindings.parse(JSON.parse(JSON.stringify(report.findings)))).toEqual(report.findings);
    expect(report).not.toHaveProperty("envelope");
    expect(report.findings).not.toHaveProperty("score");
    expect(report.findings).not.toHaveProperty("generated_at");
  });

  it("rounds descriptive shares while distinguishing known Deny-only evidence", () => {
    const envelope = scored({ ...minimal(["iam:GetRole"], ["iam:GetRole", "s3:GetObject", "ec2:StartInstances"]), statements: [
      statement("a", "Allow", ["iam:GetRole"]), statement("d", "Deny", ["s3:GetObject"]),
    ] });
    expect(envelope.decision).toMatchObject({ score: 33.33, confidence: 1 });
    expect(envelope.findings.counts).toMatchObject({ allowMatched: 1, allowNotMatched: 2, allowKnown: 3, denyMatched: 1, bothMatched: 0 });
    const denyOnly = scored({ ...base(), statements: [statement("d", "Deny", ["*"])], candidateActions: ["iam:PassRole"] });
    expect(denyOnly.decision.score).toBe(0);
    expect(denyOnly.findings.candidates[0]).toMatchObject({ allowMatchState: "not_matched", denyMatchState: "matched" });
  });

  it("is deterministic across candidate, statement and pattern permutations without changing original case or inputs", () => {
    const input = base();
    const unchanged = JSON.parse(JSON.stringify(input));
    const permuted = {
      ...input,
      statements: [...input.statements].reverse().map(item => ({ ...item, actionPatterns: item.actionPatterns === null ? null : [...item.actionPatterns].reverse() })),
      candidateActions: [...input.candidateActions].reverse(),
    };
    expect(scored(permuted)).toEqual(scored(input));
    expect(input).toEqual(unchanged);
  });

  it("rejects duplicate aliases and case-insensitive duplicates without discarding evidence", () => {
    for (const input of [
      { ...base(), statements: [statement("same", "Allow", ["iam:*"]), statement("same", "Deny", ["s3:*"])] },
      { ...base(), candidateActions: ["IAM:PassRole", "iam:passrole"] },
      { ...base(), statements: [statement("a", "Allow", ["IAM:Get*", "iam:get*"])] },
    ]) expect(ActionPatternInput.safeParse(input).success).toBe(false);
    expect(ActionPatternInput.safeParse({ ...base(), statements: [statement("a", "Allow", ["iam:*"]), statement("b", "Deny", ["iam:*"])] }).success).toBe(true);
  });

  it("rejects unsupported policy fields, namespace wildcards and nonliteral candidate actions", () => {
    for (const input of [
      { ...base(), policyDocument: {} },
      ...["NotAction", "Action", "Resource", "NotResource", "Condition", "Principal", "Sid", "policyArn"].map(key => ({ ...base(), statements: [{ ...statement("a", "Allow", ["iam:*"]), [key]: "raw" }] })),
      ...["*", "iam:*", "iam:Get?", "iam:", ":Get", "iam:Get.Role", "iam:Get Role", "iam:Get\nRole", "iam:GetRole$", "iam:GetRole:Extra", "iám:GetRole"].map(action => ({ ...base(), candidateActions: [action] })),
      ...["*:GetRole", "ia?:GetRole", "ia*:GetRole", "iam:", "iam:(GetRole)", "iam:Get.Role", "iam:[A-Z]", "iam:GetRole|iam:PassRole", "iam:GetRole\n", "iam:${Action}", " iam:*"]
        .map(pattern => ({ ...base(), statements: [statement("a", "Allow", [pattern])] })),
    ]) expect(ActionPatternInput.safeParse(input).success).toBe(false);
  });

  it("enforces required states, strict types, alias/time limits and every collection boundary", () => {
    const valid = minimal(["iam:*"], ["iam:GetRole"]);
    for (const input of [
      { ...valid, scopeAlias: "" }, { ...valid, scopeAlias: "s".repeat(49) }, { ...valid, scopeAlias: "scope/raw" },
      ...[0, -1, 0.5, 4_102_444_801, Infinity, NaN, "500"].map(capturedAt => ({ ...valid, capturedAt })),
      { ...valid, capturedAt: undefined }, { ...valid, selectionState: "unavailable" }, { ...valid, basis: "live_policies" },
      { ...valid, statements: null }, { ...valid, candidateActions: [] },
      { ...valid, candidateActions: Array.from({ length: 13 }, (_, index) => "s:Action" + index) },
      { ...valid, candidateActions: ["s:" + "a".repeat(95)] },
      { ...valid, statements: Array.from({ length: 9 }, (_, index) => statement("s" + index, "Allow", ["*"])) },
      { ...valid, statements: [statement("a".repeat(49), "Allow", ["*"])] },
      { ...valid, statements: [statement("a/raw", "Allow", ["*"])] },
      { ...valid, statements: [statement("a", "Allow", [])] },
      { ...valid, statements: [statement("a", "Allow", ["*", "s:a", "s:b", "s:c", "s:d"])] },
      { ...valid, statements: [statement("a", "Allow", ["s:" + "*".repeat(95)])] },
      { ...valid, statements: [{ alias: "a", effect: "allow", actionPatterns: ["*"] }] },
      { ...valid, statements: [{ alias: "a", effect: "Allow" }] },
      { ...valid, statements: [{ alias: "a", effect: "Allow", actionPatterns: "*" }] },
    ]) expect(ActionPatternInput.safeParse(input).success).toBe(false);
    for (const capturedAt of [1, 4_102_444_800]) expect(ActionPatternInput.safeParse({ ...valid, capturedAt }).success).toBe(true);
    expect(() => assessActionPattern({ ...valid, candidateActions: [] }, now)).toThrow();
  });

  it("rejects incomplete, misindexed, misclassified, fabricated and noncanonical findings", () => {
    const original = mixedFindings();
    const mutations: Array<(value: typeof original) => void> = [
      value => { value.candidates[2]!.allowMatches[0]!.patternIndexes = [0]; },
      value => { value.candidates[2]!.allowMatches[0]!.patternIndexes = [0, 2]; },
      value => { value.candidates[2]!.allowMatches[0]!.statementAlias = "c_deny"; },
      value => { value.candidates[2]!.allowMatches[0]!.patternIndexes = [0, 0, 1]; },
      value => { value.candidates[2]!.allowMatches.push({ statementAlias: "b_allow", patternIndexes: [0, 1] }); },
      value => { value.candidates[1]!.allowMatchState = "matched"; },
      value => { value.candidates[5]!.denyMatches = []; },
      value => { value.candidates[0]!.denyMatchState = "not_matched"; },
      value => { value.unknownStatements.deny = []; },
      value => { value.counts.allowKnown = 5; },
      value => { value.counts.bothMatched = 0; },
      value => { value.allowMatchSharePercent = 100; },
      value => { value.statements.reverse(); },
      value => { value.statements[1]!.actionPatterns!.reverse(); },
      value => { value.candidates.reverse(); },
    ];
    for (const mutate of mutations) {
      const changed = JSON.parse(JSON.stringify(original)) as typeof original;
      mutate(changed);
      expect(ActionPatternFindings.safeParse(changed).success).toBe(false);
    }
    expect(ActionPatternFindings.safeParse({ ...original, effectivePermissions: [] }).success).toBe(false);
    expect(ActionPatternFindings.safeParse({ ...original, statements: [...original.statements, original.statements[0]] }).success).toBe(false);
    expect(ActionPatternFindings.safeParse({ ...original, candidates: [...original.candidates, original.candidates[0]] }).success).toBe(false);
  });

  it("checks every short wildcard pattern against an independent recursive partition oracle", () => {
    const words = (alphabet: string[], maxLength: number) => {
      const all: string[] = [];
      let level = [""];
      for (let length = 1; length <= maxLength; length++) {
        level = level.flatMap(prefix => alphabet.map(letter => prefix + letter));
        all.push(...level);
      }
      return all;
    };
    // This enumerates each possible * substring length; it does not use the DP recurrence.
    const referenceMatch = (pattern: string, action: string) => {
      const p = pattern.toLowerCase(), target = action.toLowerCase();
      const visit = (pi: number, si: number): boolean => {
        if (pi === p.length) return si === target.length;
        if (p[pi] === "*") {
          for (let end = si; end <= target.length; end++) if (visit(pi + 1, end)) return true;
          return false;
        }
        return si < target.length && (p[pi] === "?" || p[pi] === target[si]) && visit(pi + 1, si + 1);
      };
      return visit(0, 0);
    };
    const patterns = words(["a", "b", "*", "?"], 3).map(value => "SvC:" + value);
    const actions = words(["a", "b"], 3).map(value => "sVc:" + value);
    for (let pi = 0; pi < patterns.length; pi += 4) {
      for (let ai = 0; ai < actions.length; ai += 12) {
        const output = findings(minimal(patterns.slice(pi, pi + 4), actions.slice(ai, ai + 12)));
        const sortedPatterns = output.statements[0]!.actionPatterns!;
        for (const candidate of output.candidates) {
          const expectedIndexes = sortedPatterns.flatMap((pattern, index) => referenceMatch(pattern, candidate.action) ? [index] : []);
          expect(candidate.allowMatches).toEqual(expectedIndexes.length === 0 ? [] : [{ statementAlias: "probe", patternIndexes: expectedIndexes }]);
          expect(candidate.allowMatchState).toBe(expectedIndexes.length === 0 ? "not_matched" : "matched");
          expect(candidate.denyMatchState).toBe("not_matched");
        }
      }
    }
  });

  it("handles maximum-length adversarial repeated stars without regex backtracking", () => {
    const pattern = "s:" + "*a".repeat(46) + "*b";
    const misses = "s:" + "a".repeat(94);
    const matches = "s:" + "a".repeat(93) + "b";
    expect(pattern).toHaveLength(96);
    const envelope = scored(minimal([pattern], [matches, misses]));
    expect(envelope.findings.candidates.map(item => [item.action, item.allowMatchState])).toEqual([
      [misses, "not_matched"], [matches, "matched"],
    ]);
    expect(envelope.decision.score).toBe(50);
  });

  it("omits effective permissions, policy precedence, operational estimates and executable remediation", () => {
    const envelope = scored();
    expect(envelope.impact.estimated_cost_usd).toBeNull();
    expect(envelope.impact.cost_model).toBeNull();
    expect(envelope.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(envelope.onset.detected).toBe(false);
    expect(envelope.memory.store).toBe("disabled");
    expect(envelope.findings).not.toHaveProperty("effectivePermissions");
    expect(envelope.next_actions).toEqual([]);
  });

  it("retains all maximum-sized positive witnesses beneath the 20,000-byte publication cap", () => {
    const input = {
      ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, selectionState: "partial" as const,
      statements: Array.from({ length: 8 }, (_, index) => statement(
        "s" + index + "x".repeat(46), index < 4 ? "Allow" : "Deny",
        Array.from({ length: 4 }, (_, wildcards) => "s:" + "*".repeat(94 - wildcards) + "?".repeat(wildcards)),
      )),
      candidateActions: Array.from({ length: 12 }, (_, index) => "s:" + "a".repeat(92) + String(index).padStart(2, "0")),
    };
    const report = assessActionPattern(input, now);
    if (report.kind !== "validated_candidate") throw Error("Expected scored maximum Action-pattern report");
    const envelope = report.envelope;
    console.info("HUGR_ACTION_ROTATION_REFERENCE " + JSON.stringify({
      tool: TOOL, reference: "source-reviewed", stage: "before_publication_check", statements: 8, candidates: 12,
      inputBytes: Buffer.byteLength(JSON.stringify(input)), envelopeBytes: Buffer.byteLength(JSON.stringify(envelope)), providerCalls: 0,
    }));
    expect(envelope.findings.statements).toEqual(input.statements);
    expect(envelope.findings.candidates).toHaveLength(12);
    for (const candidate of envelope.findings.candidates) {
      expect(candidate.allowMatches).toEqual(input.statements.slice(0, 4).map(item => ({ statementAlias: item.alias, patternIndexes: [0, 1, 2, 3] })));
      expect(candidate.denyMatches).toEqual(input.statements.slice(4).map(item => ({ statementAlias: item.alias, patternIndexes: [0, 1, 2, 3] })));
    }
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_action_pattern_observations" });
    const checked = prepareQualifiedEnvelope(TOOL, envelope, ActionPatternFindings, 20_000);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    expect(envelope).not.toHaveProperty("truncated");
  });

  it("bounds maximum unscored evidence while retaining all known Deny witnesses", () => {
    const input = {
      ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, selectionState: "partial" as const,
      statements: Array.from({ length: 8 }, (_, index) => statement(
        "s" + index + "x".repeat(46), "Deny",
        Array.from({ length: 4 }, (_, wildcards) => "s:" + "*".repeat(94 - wildcards) + "?".repeat(wildcards)),
      )),
      candidateActions: Array.from({ length: 12 }, (_, index) => "s:" + "a".repeat(92) + String(index).padStart(2, "0")),
    };
    const report = assessActionPattern(input, now);
    expect(report.kind).toBe("not_scored");
    if (report.kind !== "not_scored") throw Error("Expected unknown Allow states in the partial selection");
    expect(report.findings.statements).toEqual(input.statements);
    expect(report.findings.candidates).toHaveLength(12);
    for (const candidate of report.findings.candidates) {
      expect(candidate.allowMatchState).toBe("unknown");
      expect(candidate.denyMatches).toEqual(input.statements.map(item => ({ statementAlias: item.alias, patternIndexes: [0, 1, 2, 3] })));
    }
    const record = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: report.findings };
    expect(Buffer.byteLength(JSON.stringify(record))).toBeLessThan(20_000);
    expect(ActionPatternFindings.parse(report.findings)).toEqual(report.findings);
    expect(report.findings.allowMatchSharePercent).toBeNull();
  });
});
