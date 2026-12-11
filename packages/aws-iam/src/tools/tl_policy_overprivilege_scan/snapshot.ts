// Compare supplied Action patterns with candidate actions; no IAM access or policy evaluation.
import { z } from "zod";
import {
  observationId,
  epochSeconds,
  pct,
  compare,
  snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_iam_action_pattern_snapshot";
const basis = z.literal("supplied_selected_action_statements_and_candidate_actions");
const selectionState = z.enum(["complete", "partial"]);
const effect = z.enum(["Allow", "Deny"]);
const matchState = z.enum(["matched", "not_matched", "unknown"]);
// Deliberately bounded syntax, not an AWS action catalogue or full IAM grammar.
const candidateAction = z.string().min(1).max(96).regex(/^[A-Za-z0-9-]+:[A-Za-z0-9]+$/);
const actionPattern = z.string().min(1).max(96).regex(/^(?:\*|[A-Za-z0-9-]+:[A-Za-z0-9*?]+)$/);
const statement = z.strictObject({
  alias: observationId,
  effect,
  actionPatterns: z.array(actionPattern).min(1).max(4).nullable(),
});

export const ActionPatternInput = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState,
  basis,
  statements: z.array(statement).max(8),
  candidateActions: z.array(candidateAction).min(1).max(12),
}).superRefine((value, ctx) => {
  const aliases = new Set<string>();
  for (const [index, item] of value.statements.entries()) {
    if (aliases.has(item.alias)) {
      ctx.addIssue({ code: "custom", path: ["statements", index, "alias"], message: "Duplicate statement alias" });
    }
    aliases.add(item.alias);
    const patterns = new Set<string>();
    for (const [patternIndex, pattern] of (item.actionPatterns ?? []).entries()) {
      const key = pattern.toLowerCase();
      if (patterns.has(key)) {
        ctx.addIssue({ code: "custom", path: ["statements", index, "actionPatterns", patternIndex], message: "Case-insensitive duplicate pattern" });
      }
      patterns.add(key);
    }
  }
  const actions = new Set<string>();
  for (const [index, action] of value.candidateActions.entries()) {
    const key = action.toLowerCase();
    if (actions.has(key)) {
      ctx.addIssue({ code: "custom", path: ["candidateActions", index], message: "Case-insensitive duplicate candidate action" });
    }
    actions.add(key);
  }
});
type Input = z.infer<typeof ActionPatternInput>;
type MatchState = z.infer<typeof matchState>;
type Effect = z.infer<typeof effect>;

const compareAction = (left: string, right: string) =>
  compare(left.toLowerCase(), right.toLowerCase()) || compare(left, right);

/** Whole-name ASCII glob matching with bounded dynamic programming and no cache.
 * The namespace is literal; only the action segment can contain * and ?.
 * A global * is the one supported pattern without a namespace.
 */
function matchesAction(pattern: string, action: string): boolean {
  if (pattern === "*") return true;
  const patternColon = pattern.indexOf(":");
  const actionColon = action.indexOf(":");
  if (pattern.slice(0, patternColon).toLowerCase() !== action.slice(0, actionColon).toLowerCase()) return false;
  const name = action.slice(actionColon + 1).toLowerCase();
  const patternName = pattern.slice(patternColon + 1).toLowerCase();
  let previous = Array<boolean>(name.length + 1).fill(false);
  previous[0] = true;
  for (const token of patternName) {
    const current = Array<boolean>(name.length + 1).fill(false);
    if (token === "*") {
      current[0] = previous[0]!;
      for (let index = 1; index <= name.length; index++) {
        current[index] = previous[index]! || current[index - 1]!;
      }
    } else {
      for (let index = 1; index <= name.length; index++) {
        current[index] = previous[index - 1]! && (token === "?" || token === name[index - 1]);
      }
    }
    previous = current;
  }
  return previous[name.length]!;
}

const matchReference = z.strictObject({
  statementAlias: observationId,
  patternIndexes: z.array(z.number().int().min(0).max(3)).min(1).max(4),
});
const candidateCount = z.number().int().min(0).max(12);
const statementCount = z.number().int().min(0).max(8);
const findingsShape = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState,
  basis,
  statements: z.array(statement).max(8),
  candidates: z.array(z.strictObject({
    action: candidateAction,
    allowMatchState: matchState,
    denyMatchState: matchState,
    allowMatches: z.array(matchReference).max(8),
    denyMatches: z.array(matchReference).max(8),
  })).min(1).max(12),
  unknownStatements: z.strictObject({
    allow: z.array(observationId).max(8),
    deny: z.array(observationId).max(8),
  }),
  counts: z.strictObject({
    candidates: candidateCount,
    statements: statementCount,
    knownStatements: statementCount,
    unknownStatements: statementCount,
    allowMatched: candidateCount,
    allowNotMatched: candidateCount,
    allowUnknown: candidateCount,
    allowKnown: candidateCount,
    denyMatched: candidateCount,
    denyNotMatched: candidateCount,
    denyUnknown: candidateCount,
    denyKnown: candidateCount,
    bothMatched: candidateCount,
  }),
  allowMatchSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof findingsShape>;

function derive(input: Input): Findings {
  const statements = input.statements.map(item => ({
    ...item,
    actionPatterns: item.actionPatterns === null ? null : [...item.actionPatterns].sort(compareAction),
  })).sort((left, right) => compare(left.alias, right.alias));
  const unknownStatements = {
    allow: statements.filter(item => item.effect === "Allow" && item.actionPatterns === null).map(item => item.alias),
    deny: statements.filter(item => item.effect === "Deny" && item.actionPatterns === null).map(item => item.alias),
  };
  const matchesFor = (action: string, selectedEffect: Effect) => statements.flatMap(item => {
    if (item.effect !== selectedEffect || item.actionPatterns === null) return [];
    const patternIndexes = item.actionPatterns.flatMap((pattern, index) => matchesAction(pattern, action) ? [index] : []);
    return patternIndexes.length === 0 ? [] : [{ statementAlias: item.alias, patternIndexes }];
  });
  const stateFor = (matches: number, unknown: number): MatchState =>
    matches > 0 ? "matched" : input.selectionState === "partial" || unknown > 0 ? "unknown" : "not_matched";
  const candidates = [...input.candidateActions].sort(compareAction).map(action => {
    const allowMatches = matchesFor(action, "Allow");
    const denyMatches = matchesFor(action, "Deny");
    return {
      action,
      allowMatchState: stateFor(allowMatches.length, unknownStatements.allow.length),
      denyMatchState: stateFor(denyMatches.length, unknownStatements.deny.length),
      allowMatches,
      denyMatches,
    };
  });
  const countState = (key: "allowMatchState" | "denyMatchState", state: MatchState) =>
    candidates.filter(item => item[key] === state).length;
  const allowMatched = countState("allowMatchState", "matched");
  const allowNotMatched = countState("allowMatchState", "not_matched");
  const allowUnknown = countState("allowMatchState", "unknown");
  const allowKnown = allowMatched + allowNotMatched;
  const denyMatched = countState("denyMatchState", "matched");
  const denyNotMatched = countState("denyMatchState", "not_matched");
  const denyUnknown = countState("denyMatchState", "unknown");
  const denyKnown = denyMatched + denyNotMatched;
  const unknownStatementCount = unknownStatements.allow.length + unknownStatements.deny.length;
  return {
    scopeAlias: input.scopeAlias,
    capturedAt: input.capturedAt,
    selectionState: input.selectionState,
    basis: input.basis,
    statements,
    candidates,
    unknownStatements,
    counts: {
      candidates: candidates.length,
      statements: statements.length,
      knownStatements: statements.length - unknownStatementCount,
      unknownStatements: unknownStatementCount,
      allowMatched, allowNotMatched, allowUnknown, allowKnown,
      denyMatched, denyNotMatched, denyUnknown, denyKnown,
      bothMatched: candidates.filter(item => item.allowMatchState === "matched" && item.denyMatchState === "matched").length,
    },
    allowMatchSharePercent: allowKnown === 0 ? null : pct(allowMatched, allowKnown),
  };
}

export const ActionPatternFindings = findingsShape.superRefine((value, ctx) => {
  const input = ActionPatternInput.safeParse({
    scopeAlias: value.scopeAlias,
    capturedAt: value.capturedAt,
    selectionState: value.selectionState,
    basis: value.basis,
    statements: value.statements,
    candidateActions: value.candidates.map(item => item.action),
  });
  // Both objects are constructed in the strict findings schema's field order.
  // Array order is meaningful: indices refer to the emitted canonical patterns.
  if (!input.success || JSON.stringify(value) !== JSON.stringify(derive(input.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain the complete canonical match witnesses, independent states, counts and score for the supplied evidence." });
  }
});

export function assessActionPattern(
  raw: unknown,
  now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const input = ActionPatternInput.parse(raw);
  const findings = ActionPatternFindings.parse(derive(input));
  if (findings.allowMatchSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const counts = findings.counts;
  const coverage = counts.allowKnown / counts.candidates;
  const partial = input.selectionState === "partial" || counts.unknownStatements > 0;
  return snapshotReport({
    tool: TOOL,
    scope: {
      scope: input.scopeAlias,
      captured_at: input.capturedAt,
      source: "operator-supplied selected Action statements and candidate actions",
    },
    decision: {
      verdict: partial ? "partial_action_pattern_observations"
        : counts.allowMatched > 0 ? "allow_action_pattern_matches" : "no_allow_action_pattern_matches",
      headline: `${counts.allowMatched} / ${counts.allowKnown} determinate supplied candidate actions have an observed Allow Action-pattern match; ${counts.denyMatched} have observed Deny matches.`,
      score: findings.allowMatchSharePercent,
      score_semantics: "Supplied candidate actions with an observed Allow Action-pattern match / candidates with a determinate Allow match state (%), rounded to two decimals; unknown states are excluded. This is pattern matching, not effective permissions or risk.",
      confidence: coverage,
      counts,
      rationale: [
        "Allow and Deny witnesses remain independent; resources, conditions, principals, NotAction and policy precedence are not evaluated.",
        "Positive matches remain known. Missing matches are unknown for partial selections or unavailable patterns of that effect.",
        "Excluding unknown Allow states can yield 100% for partial evidence. Confidence is determinate Allow states / supplied candidates, not authorization confidence.",
      ],
    },
    sources: [
      { source: "supplied_action_statements", status: partial ? "degraded" : "ok", records: counts.statements },
      { source: "supplied_candidate_actions", status: "ok", records: counts.candidates },
    ],
    degraded: partial ? [{
      source: "supplied_action_statements",
      code: "partial_data",
      reason: "The selected collection is partial or includes unavailable Action patterns.",
      impact: "Positive witnesses remain known; affected absence claims are unknown. Effective permissions are not assessed.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: findings.statements.filter(item => findings.candidates.some(candidate =>
      [...candidate.allowMatches, ...candidate.denyMatches].some(match => match.statementAlias === item.alias),
    )).map(item => item.alias),
    impact: "Matched statement aliases identify string evidence. Effective permissions, escalation, exposure and operational impact are not assessed.",
    skillPath: "packages/aws-iam/src/tools/tl_policy_overprivilege_scan/MIGRATION.md",
    rules: [
      "Use synthetic aliases. Omit policy documents, ARNs, resources, principals and credentials.",
      "Only bounded ASCII literal namespaces, action-name wildcards and global * are accepted; NotAction is unsupported.",
      "Action existence and provenance are unverified. Complete refers only to the declared selection.",
      "Matches do not establish authorization or overprivilege. No provider calls, persistence or changes.",
    ],
    findings,
    nextAction: partial || counts.bothMatched > 0 ? {
      action: "Review the retained pattern witnesses and fill unknown selected Action evidence.",
      why: "Action-pattern evidence alone cannot resolve resource scope, conditions or effective authorization.",
    } : undefined,
  }, now);
}
