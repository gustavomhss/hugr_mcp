// Pure inspection of supplied command creation ages and sandbox identity context.
// Creation age is not execution duration, a hang diagnosis or an instruction to stop a command.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_sandbox_command_age_snapshot";
const reference = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const sandbox = z.strictObject({
  requestedAlias: observationId,
  outcome: z.enum(["found", "confirmed_absent", "unknown"]),
  returnedAlias: observationId.nullable(),
  status: z.enum(["running", "suspended", "stopped", "other", "unknown"]),
  createdAt: epochSeconds.nullable(),
});
const command = z.strictObject({
  alias: observationId,
  sandboxRef: reference,
  status: z.enum(["pending", "running", "completed", "failed", "canceled", "other", "unknown"]),
  createdAt: epochSeconds.nullable(),
  exitCode: z.number().int().min(-2_147_483_648).max(2_147_483_647).nullable(),
});
const context = {
  scopeAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_sandbox_command_age"),
  ageThresholdSeconds: z.number().int().min(1).max(86_400),
};

export const SandboxCommandAgeInput = z.strictObject({
  ...context,
  sandboxes: z.strictObject({ state: sourceState, records: z.array(sandbox).max(6) }),
  commands: z.strictObject({ state: sourceState, records: z.array(command).max(12) }),
}).superRefine((s, ctx) => {
  for (const [name, state, keys] of [
    ["sandboxes", s.sandboxes.state, s.sandboxes.records.map(r => r.requestedAlias)],
    ["commands", s.commands.state, s.commands.records.map(r => r.alias)],
  ] as const) {
    if (state === "unavailable" && keys.length) {
      ctx.addIssue({ code: "custom", path: [name], message: "Unavailable collection cannot contain observations" });
    }
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({ code: "custom", path: [name], message: "Duplicate identity in source namespace" });
    }
  }
  s.sandboxes.records.forEach((row, i) => {
    if (row.outcome === "found" ? row.returnedAlias === null
      : row.returnedAlias !== null || row.status !== "unknown" || row.createdAt !== null) {
      ctx.addIssue({ code: "custom", path: ["sandboxes", "records", i], message: "Lookup outcome and returned metadata disagree" });
    }
  });
});
type Input = z.infer<typeof SandboxCommandAgeInput>;

const sandboxIndex = z.number().int().min(0).max(5);
const commandIndex = z.number().int().min(0).max(11);
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const resolutionFields = {
  sandboxIndex: sandboxIndex.nullable(),
  sandboxResolution: z.enum([
    "identity_matched", "identity_mismatch", "confirmed_absent", "reference_absent", "reference_unknown",
    "lookup_unknown", "lookup_not_supplied", "source_unavailable",
  ]),
};
const resolution = z.strictObject(resolutionFields);
type Resolution = z.infer<typeof resolution>;
const ageFields = {
  createdOffsetSeconds: offset,
  ageSeconds: z.number().int().min(0).max(4_102_444_799).nullable(),
  ageState: z.enum(["observed", "missing", "future"]),
  ageComparison: z.enum(["above_threshold", "within_threshold", "unknown"]),
  statusClass: z.enum(["running", "not_running", "unknown"]),
  predicate: z.enum(["exceeds", "does_not_exceed", "unknown"]),
  predicateReason: z.enum([
    "status_not_running", "age_within_threshold", "running_above_threshold",
    "status_and_age_unknown", "status_unknown", "age_unknown",
  ]),
};
const ageEvidence = z.strictObject(ageFields);
type AgeEvidence = z.infer<typeof ageEvidence>;
const commandCount = z.number().int().min(0).max(12);
const sandboxCount = z.number().int().min(0).max(6);
const findingsShape = z.strictObject({
  ...context,
  sandboxes: z.strictObject({ state: sourceState, records: z.array(sandbox.extend({
    createdOffsetSeconds: offset, commandIndexes: z.array(commandIndex).max(12),
  })).max(6) }),
  commands: z.strictObject({ state: sourceState, records: z.array(command.extend({ ...resolutionFields, ...ageFields })).max(12) }),
  counts: z.strictObject({
    commands: commandCount, exceeds: commandCount, doesNotExceed: commandCount, unknown: commandCount, determinate: commandCount,
    sandboxes: sandboxCount, usedSandboxes: sandboxCount, unusedSandboxes: sandboxCount,
    identityMatchedCommands: commandCount, contextUnresolvedCommands: commandCount,
  }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), predicateFraction: z.number().min(0).max(1).nullable() }),
  runningAboveThresholdSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof findingsShape>;

function quality(f: Findings) {
  return {
    commands: f.commands.state === "complete" && f.commands.records.every(r =>
      r.statusClass !== "unknown" && r.ageState === "observed" && r.exitCode !== null
      && (r.sandboxResolution === "identity_matched" || r.sandboxResolution === "reference_absent")),
    sandboxes: f.sandboxes.state === "complete" && f.sandboxes.records.every(r =>
      r.outcome !== "unknown" && (r.outcome !== "found"
        || (r.returnedAlias === r.requestedAlias && r.status !== "unknown" && r.createdAt !== null && r.createdAt <= f.capturedAt))),
  };
}

function age(row: Input["commands"]["records"][number], s: Input): AgeEvidence {
  const createdOffsetSeconds = row.createdAt === null ? null : row.createdAt - s.capturedAt;
  const ageState = createdOffsetSeconds === null ? "missing" : createdOffsetSeconds > 0 ? "future" : "observed";
  const ageSeconds = createdOffsetSeconds === null || createdOffsetSeconds > 0 ? null : Math.abs(createdOffsetSeconds);
  const ageComparison = ageSeconds === null ? "unknown" : ageSeconds > s.ageThresholdSeconds ? "above_threshold" : "within_threshold";
  const statusClass = row.status === "running" ? "running"
    : row.status === "other" || row.status === "unknown" ? "unknown" : "not_running";
  let predicate: AgeEvidence["predicate"], predicateReason: AgeEvidence["predicateReason"];
  if (statusClass === "not_running") {
    predicate = "does_not_exceed"; predicateReason = "status_not_running";
  } else if (ageComparison === "within_threshold") {
    predicate = "does_not_exceed"; predicateReason = "age_within_threshold";
  } else if (statusClass === "running" && ageComparison === "above_threshold") {
    predicate = "exceeds"; predicateReason = "running_above_threshold";
  } else {
    predicate = "unknown";
    predicateReason = statusClass === "unknown"
      ? ageComparison === "unknown" ? "status_and_age_unknown" : "status_unknown"
      : "age_unknown";
  }
  return { createdOffsetSeconds, ageSeconds, ageState, ageComparison, statusClass, predicate, predicateReason };
}

function derive(s: Input): Findings {
  const sandboxes = [...s.sandboxes.records].sort((a, b) => compare(a.requestedAlias, b.requestedAlias));
  const sandboxIndexes = new Map(sandboxes.map((row, i) => [row.requestedAlias, i]));
  const resolve = (ref: z.infer<typeof reference>): Resolution => {
    if (ref.state === "none") return { sandboxIndex: null, sandboxResolution: "reference_absent" };
    if (ref.state === "unknown") return { sandboxIndex: null, sandboxResolution: "reference_unknown" };
    const sandboxIndex = sandboxIndexes.get(ref.alias) ?? null;
    if (sandboxIndex === null) return { sandboxIndex, sandboxResolution: s.sandboxes.state === "unavailable" ? "source_unavailable" : "lookup_not_supplied" };
    const lookup = sandboxes[sandboxIndex]!;
    return { sandboxIndex, sandboxResolution: lookup.outcome === "unknown" ? "lookup_unknown"
      : lookup.outcome === "confirmed_absent" ? "confirmed_absent"
        : lookup.returnedAlias === ref.alias ? "identity_matched" : "identity_mismatch" };
  };
  const commands = [...s.commands.records].sort((a, b) => compare(a.alias, b.alias))
    .map(row => ({ ...row, ...resolve(row.sandboxRef), ...age(row, s) }));
  const sandboxRows = sandboxes.map((row, i) => ({
    ...row, createdOffsetSeconds: row.createdAt === null ? null : row.createdAt - s.capturedAt,
    commandIndexes: commands.flatMap((c, j) => c.sandboxIndex === i ? [j] : []),
  }));
  const exceeds = commands.filter(r => r.predicate === "exceeds").length;
  const doesNotExceed = commands.filter(r => r.predicate === "does_not_exceed").length;
  const determinate = exceeds + doesNotExceed;
  const usedSandboxes = sandboxRows.filter(r => r.commandIndexes.length > 0).length;
  const f: Findings = {
    scopeAlias: s.scopeAlias, capturedAt: s.capturedAt, basis: s.basis, ageThresholdSeconds: s.ageThresholdSeconds,
    sandboxes: { state: s.sandboxes.state, records: sandboxRows },
    commands: { state: s.commands.state, records: commands },
    counts: {
      commands: commands.length, exceeds, doesNotExceed, unknown: commands.length - determinate, determinate,
      sandboxes: sandboxes.length, usedSandboxes, unusedSandboxes: sandboxes.length - usedSandboxes,
      identityMatchedCommands: commands.filter(r => r.sandboxResolution === "identity_matched").length,
      contextUnresolvedCommands: commands.filter(r => r.sandboxResolution !== "identity_matched" && r.sandboxResolution !== "reference_absent").length,
    },
    coverage: { state: "complete", predicateFraction: commands.length ? determinate / commands.length : null },
    runningAboveThresholdSharePercent: determinate ? pct(exceeds, determinate) : null,
  };
  f.coverage.state = Object.values(quality(f)).every(Boolean) ? "complete" : "partial";
  return f;
}

export const SandboxCommandAgeFindings = findingsShape.superRefine((f, ctx) => {
  const { sandboxes, commands, counts: _counts, coverage: _coverage, runningAboveThresholdSharePercent: _share, ...base } = f;
  const input = SandboxCommandAgeInput.safeParse({
    ...base,
    sandboxes: { state: sandboxes.state, records: sandboxes.records.map(({ createdOffsetSeconds: _offset, commandIndexes: _indexes, ...r }) => r) },
    commands: { state: commands.state, records: commands.records.map(({ sandboxIndex: _index, sandboxResolution: _resolution,
      createdOffsetSeconds: _offset, ageSeconds: _age, ageState: _ageState, ageComparison: _comparison,
      statusClass: _status, predicate: _predicate, predicateReason: _reason, ...r }) => r) },
  });
  if (!input.success || JSON.stringify(f) !== JSON.stringify(derive(input.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must preserve sorted observations and exact identity context, creation-age arithmetic, predicates, witnesses, counts and coverage" });
  }
});

export function assessSandboxCommandAge(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const input = SandboxCommandAgeInput.parse(raw);
  const findings = SandboxCommandAgeFindings.parse(derive(input));
  if (findings.runningAboveThresholdSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.coverage.predicateFraction!;
  const partial = findings.coverage.state === "partial";
  const complete = quality(findings);
  return snapshotReport({
    tool: TOOL,
    scope: { scope: input.scopeAlias, captured_at: input.capturedAt, source: "supplied normalized sandbox and command observations" },
    decision: {
      verdict: partial ? "partial_sandbox_command_age_evidence" : findings.counts.exceeds ? "observed_running_creation_age_exceedances" : "no_observed_running_creation_age_exceedances",
      headline: findings.counts.exceeds + " / " + findings.counts.determinate + " determinate supplied command observations report running with creation age above " + input.ageThresholdSeconds + " seconds.",
      score: findings.runningAboveThresholdSharePercent,
      score_semantics: "Observed running AND creation age above the supplied threshold / determinate predicates across all supplied command rows (%). Sandbox reference resolution does not gate this denominator. This is not execution duration, a verified-fleet rate, hang probability or quota usage.",
      confidence, counts: findings.counts,
      rationale: [
        "Confidence is determinate predicates / all supplied commands. A known non-running status or known creation age within the threshold makes the AND false; other and unknown statuses cannot establish running or non-running.",
        "Creation age uses supplied capturedAt minus createdAt. Exact threshold equality is within threshold. Future timestamps retain their positive offset and unknown age; no negative duration is manufactured.",
        "Sandbox context joins by requested identity and separately checks returned identity. Missing or unavailable lookups never become confirmed absence. Exit codes and sandbox lifecycle labels are independent supplied metadata.",
      ],
    },
    sources: [
      { source: "supplied_command_observations", status: complete.commands ? "ok" : "degraded", records: input.commands.records.length },
      { source: "supplied_sandbox_lookups", status: complete.sandboxes ? "ok" : "degraded", records: input.sandboxes.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_sandbox_command_age", code: "partial_data",
      reason: "Incomplete sources, unresolved context, unknown independent metadata or future creation observations remain visible, including unused sandbox lookups.",
      impact: "Only determinate command predicates enter the share. Metadata or identity-context degradation may coexist with complete predicate coverage.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Descriptive supplied observations only. No command hang, execution duration, orphaned sandbox, resource usage, quota exhaustion, security incident, operational impact or cleanup eligibility is established.",
    skillPath: "packages/vercel/src/tools/tl_sandbox_incident_inspector/MIGRATION.md",
    rules: [
      "Supply at most 6 sandbox lookups and 12 command observations. Complete refers to the supplied selection, not a fleet inventory. Unavailable sources must be empty; partial rows remain usable as individual observations.",
      "All commands contribute independently of their sandbox-reference result. Explicit none, unknown, missing lookup, confirmed absence and identity mismatch remain distinct, with forward and reverse witnesses and unused lookups retained.",
      "Use the explicit 1..86400-second creation-age threshold. A creation timestamp is not a command start timestamp. Non-running plus missing/future time is a false AND; unknown status plus known age within threshold is also false.",
      "Exit codes, sandbox status and sandbox creation times are independent observations. No exit code supplies a missing lifecycle status. Unknown metadata degrades quality even on unused records, without changing predicate arithmetic.",
      "Use non-sensitive aliases and normalized authorized observations. Do not supply raw identifiers, command text, arguments, stdout, stderr, URLs, credentials or personal data. Alias syntax cannot verify anonymization or provenance.",
      "No provider calls, sandbox execution, command generation, network probing, file access, persistence, termination, deletion or remediation is performed. Capture and creation timestamps do not certify freshness or causality.",
    ], findings,
  }, now);
}
