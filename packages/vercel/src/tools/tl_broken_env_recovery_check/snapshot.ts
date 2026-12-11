// Supplied target-scoped presence observations only; no values or provider client.
import { z } from "zod";
import {
  observationId, epochSeconds, pct, compare, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_env_presence_transition_snapshot";
const expectedPresence = z.enum(["present", "absent", "unknown"]);
const observedPresence = z.enum(["present", "confirmed_absent", "unknown"]);
const presenceCheck = z.enum(["matched", "mismatched", "unknown"]);
const count = z.number().int().min(0).max(24);
const percentage = z.number().min(0).max(100).nullable();
const row = z.strictObject({
  alias: observationId,
  expected: expectedPresence,
  baseline: observedPresence,
  current: observedPresence,
});

export const EnvPresenceTransitionInput = z.strictObject({
  scopeAlias: observationId,
  target: z.enum(["production", "preview", "development"]),
  baselineAt: epochSeconds,
  currentAt: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
  basis: z.literal("supplied_same_scope_target_env_presence"),
  rows: z.array(row).min(1).max(24),
}).superRefine((s, ctx) => {
  if (new Set(s.rows.map(r => r.alias)).size !== s.rows.length) {
    ctx.addIssue({code: "custom", message: "Duplicate observation alias"});
  }
  if (s.currentAt <= s.baselineAt) {
    ctx.addIssue({code: "custom", message: "Current observation must be later than baseline"});
  }
});

export const EnvPresenceTransitionFindings = z.strictObject({
  scopeAlias: observationId,
  target: EnvPresenceTransitionInput.shape.target,
  baselineAt: epochSeconds,
  currentAt: epochSeconds,
  selectionState: EnvPresenceTransitionInput.shape.selectionState,
  basis: EnvPresenceTransitionInput.shape.basis,
  rows: z.array(row.extend({
    baselineCheck: presenceCheck,
    currentCheck: presenceCheck,
    presenceTransition: z.enum([
      "remained_present", "remained_absent", "became_present", "became_absent", "unknown",
    ]),
    alignmentTransition: z.enum([
      "sustained_match", "new_match", "new_mismatch", "persistent_mismatch", "incomplete",
    ]),
  })).min(1).max(24),
  counts: z.strictObject({
    selected: count,
    baselineComparable: count,
    currentComparable: count,
    comparable: count,
    incomplete: count,
    baselineMatched: count,
    baselineMismatched: count,
    currentMatched: count,
    currentMismatched: count,
    sustainedMatch: count,
    newMatch: count,
    newMismatch: count,
    persistentMismatch: count,
  }),
  baselineMismatchSharePercent: percentage,
  currentMismatchSharePercent: percentage,
});
type Findings = z.infer<typeof EnvPresenceTransitionFindings>;
type Row = Findings["rows"][number];

function checkPresence(
  expected: Row["expected"], observed: Row["baseline"],
): Row["baselineCheck"] {
  if (expected === "unknown" || observed === "unknown") return "unknown";
  const matched = expected === "present" ? observed === "present" : observed === "confirmed_absent";
  return matched ? "matched" : "mismatched";
}

export function assessEnvPresenceTransition(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = EnvPresenceTransitionInput.parse(raw);
  const rows = s.rows.map<Row>(r => {
    const baselineCheck = checkPresence(r.expected, r.baseline);
    const currentCheck = checkPresence(r.expected, r.current);
    let presenceTransition: Row["presenceTransition"] = "unknown";
    if (r.baseline !== "unknown" && r.current !== "unknown") {
      presenceTransition = r.baseline === r.current
        ? r.current === "present" ? "remained_present" : "remained_absent"
        : r.current === "present" ? "became_present" : "became_absent";
    }
    let alignmentTransition: Row["alignmentTransition"] = "incomplete";
    if (baselineCheck !== "unknown" && currentCheck !== "unknown") {
      alignmentTransition = baselineCheck === "matched"
        ? currentCheck === "matched" ? "sustained_match" : "new_mismatch"
        : currentCheck === "matched" ? "new_match" : "persistent_mismatch";
    }
    return {...r, baselineCheck, currentCheck, presenceTransition, alignmentTransition};
  }).sort((a, b) => compare(a.alias, b.alias));
  const baselineMatched = rows.filter(r => r.baselineCheck === "matched").length;
  const baselineMismatched = rows.filter(r => r.baselineCheck === "mismatched").length;
  const currentMatched = rows.filter(r => r.currentCheck === "matched").length;
  const currentMismatched = rows.filter(r => r.currentCheck === "mismatched").length;
  const sustainedMatch = rows.filter(r => r.alignmentTransition === "sustained_match").length;
  const newMatch = rows.filter(r => r.alignmentTransition === "new_match").length;
  const newMismatch = rows.filter(r => r.alignmentTransition === "new_mismatch").length;
  const persistentMismatch = rows.filter(r => r.alignmentTransition === "persistent_mismatch").length;
  const comparable = sustainedMatch + newMatch + newMismatch + persistentMismatch;
  const counts = {
    selected: rows.length,
    baselineComparable: baselineMatched + baselineMismatched,
    currentComparable: currentMatched + currentMismatched,
    comparable,
    incomplete: rows.length - comparable,
    baselineMatched, baselineMismatched, currentMatched, currentMismatched,
    sustainedMatch, newMatch, newMismatch, persistentMismatch,
  };
  const findings = EnvPresenceTransitionFindings.parse({
    scopeAlias: s.scopeAlias, target: s.target, baselineAt: s.baselineAt, currentAt: s.currentAt,
    selectionState: s.selectionState, basis: s.basis, rows, counts,
    baselineMismatchSharePercent: comparable ? pct(newMatch + persistentMismatch, comparable) : null,
    currentMismatchSharePercent: comparable ? pct(newMismatch + persistentMismatch, comparable) : null,
  });
  if (findings.currentMismatchSharePercent === null) {
    return {kind: "not_scored", reason: "insufficient_evidence", findings};
  }
  const coverage = comparable / counts.selected;
  const partial = s.selectionState === "partial" || counts.incomplete > 0;
  return snapshotReport({
    tool: TOOL,
    scope: {
      scope: s.scopeAlias, target: s.target, baseline_at: s.baselineAt, current_at: s.currentAt,
      source: "supplied anonymous same-scope target environment presence observations",
    },
    decision: {
      verdict: partial ? "partial_env_presence_transitions" : "observed_env_presence_transitions",
      headline: (newMismatch + persistentMismatch) + " / " + comparable + " comparable supplied environment presence rows mismatch at the current observation.",
      score: findings.currentMismatchSharePercent,
      score_semantics: "Current presence mismatches / selected rows with known expectation, baseline and current presence (%); a fixed-cohort mismatch share, not recovery success, value correctness or runtime readiness.",
      confidence: coverage,
      counts,
      rationale: ["Baseline and current mismatch shares use the same fully comparable rows. Independent checks retain known one-sided evidence. Confirmed absence is affirmative observation, never unknown."],
    },
    sources: [{source: "supplied_env_presence_observations", status: partial ? "degraded" : "ok", records: rows.length}],
    degraded: partial ? [{
      source: "supplied_env_presence_observations", code: "partial_data",
      reason: "Incomplete selection, expectation or presence observations.",
      impact: "Incomplete triples are excluded from both cohort shares; independent known checks and presence transitions remain evidence without fleet inference.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: rows.filter(r => r.currentCheck === "mismatched").map(r => r.alias),
    impact: "Supplied target-scoped presence only; affected aliases have current presence mismatches. Values, secret resolution, deployment application, causal diagnosis, recovery success and runtime readiness are not assessed.",
    skillPath: "packages/vercel/src/tools/tl_broken_env_recovery_check/MIGRATION.md",
    rules: [
      "Supply anonymous variable aliases with one unchanged expectation, project scope and deployment target across the two ordered observations.",
      "Confirmed absence requires affirmative evidence; incomplete or missing retrieval is unknown. Presence changes remain observable even when the expectation is unknown.",
      "No actual variable names, values, secret references, project or deployment identifiers, provider access, redeployment or configuration changes.",
    ],
    findings,
  }, now);
}
