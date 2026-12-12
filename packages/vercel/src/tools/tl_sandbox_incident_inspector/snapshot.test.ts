import { describe, it, expect } from "vitest";
import { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, SandboxCommandAgeInput, SandboxCommandAgeFindings, assessSandboxCommandAge } from "./snapshot.js";

type Input = z.infer<typeof SandboxCommandAgeInput>;
type Findings = z.infer<typeof SandboxCommandAgeFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const base = (): Input => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_sandbox_command_age", ageThresholdSeconds: 300,
  sandboxes: { state: "complete", records: [
    { requestedAlias: "s_z", outcome: "found", returnedAlias: "s_z", status: "stopped", createdAt: 1100 },
    { requestedAlias: "s_d", outcome: "unknown", returnedAlias: null, status: "unknown", createdAt: null },
    { requestedAlias: "s_c", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", createdAt: null },
    { requestedAlias: "s_b", outcome: "found", returnedAlias: "s_wrong", status: "stopped", createdAt: 500 },
    { requestedAlias: "s_a", outcome: "found", returnedAlias: "s_a", status: "running", createdAt: 200 },
  ] },
  commands: { state: "complete", records: [
    { alias: "h", sandboxRef: { state: "known", alias: "s_a" }, status: "running", createdAt: 999, exitCode: null },
    { alias: "g", sandboxRef: { state: "unknown" }, status: "unknown", createdAt: null, exitCode: null },
    { alias: "f", sandboxRef: { state: "known", alias: "s_d" }, status: "running", createdAt: null, exitCode: null },
    { alias: "e", sandboxRef: { state: "known", alias: "s_c" }, status: "other", createdAt: 500, exitCode: null },
    { alias: "d", sandboxRef: { state: "none" }, status: "completed", createdAt: 1100, exitCode: 0 },
    { alias: "c", sandboxRef: { state: "known", alias: "s_missing" }, status: "unknown", createdAt: 900, exitCode: 0 },
    { alias: "b", sandboxRef: { state: "known", alias: "s_b" }, status: "running", createdAt: 700, exitCode: 5 },
    { alias: "a", sandboxRef: { state: "known", alias: "s_a" }, status: "running", createdAt: 600, exitCode: null },
  ] },
});
const expectedCounts = {
  commands: 8, exceeds: 1, doesNotExceed: 4, unknown: 3, determinate: 5,
  sandboxes: 5, usedSandboxes: 4, unusedSandboxes: 1, identityMatchedCommands: 2, contextUnresolvedCommands: 5,
};
const expected = (): Findings => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_sandbox_command_age", ageThresholdSeconds: 300,
  sandboxes: { state: "complete", records: [
    { requestedAlias: "s_a", outcome: "found", returnedAlias: "s_a", status: "running", createdAt: 200, createdOffsetSeconds: -800, commandIndexes: [0, 7] },
    { requestedAlias: "s_b", outcome: "found", returnedAlias: "s_wrong", status: "stopped", createdAt: 500, createdOffsetSeconds: -500, commandIndexes: [1] },
    { requestedAlias: "s_c", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", createdAt: null, createdOffsetSeconds: null, commandIndexes: [4] },
    { requestedAlias: "s_d", outcome: "unknown", returnedAlias: null, status: "unknown", createdAt: null, createdOffsetSeconds: null, commandIndexes: [5] },
    { requestedAlias: "s_z", outcome: "found", returnedAlias: "s_z", status: "stopped", createdAt: 1100, createdOffsetSeconds: 100, commandIndexes: [] },
  ] },
  commands: { state: "complete", records: [
    { alias: "a", sandboxRef: { state: "known", alias: "s_a" }, status: "running", createdAt: 600, exitCode: null, sandboxIndex: 0, sandboxResolution: "identity_matched", createdOffsetSeconds: -400, ageSeconds: 400, ageState: "observed", ageComparison: "above_threshold", statusClass: "running", predicate: "exceeds", predicateReason: "running_above_threshold" },
    { alias: "b", sandboxRef: { state: "known", alias: "s_b" }, status: "running", createdAt: 700, exitCode: 5, sandboxIndex: 1, sandboxResolution: "identity_mismatch", createdOffsetSeconds: -300, ageSeconds: 300, ageState: "observed", ageComparison: "within_threshold", statusClass: "running", predicate: "does_not_exceed", predicateReason: "age_within_threshold" },
    { alias: "c", sandboxRef: { state: "known", alias: "s_missing" }, status: "unknown", createdAt: 900, exitCode: 0, sandboxIndex: null, sandboxResolution: "lookup_not_supplied", createdOffsetSeconds: -100, ageSeconds: 100, ageState: "observed", ageComparison: "within_threshold", statusClass: "unknown", predicate: "does_not_exceed", predicateReason: "age_within_threshold" },
    { alias: "d", sandboxRef: { state: "none" }, status: "completed", createdAt: 1100, exitCode: 0, sandboxIndex: null, sandboxResolution: "reference_absent", createdOffsetSeconds: 100, ageSeconds: null, ageState: "future", ageComparison: "unknown", statusClass: "not_running", predicate: "does_not_exceed", predicateReason: "status_not_running" },
    { alias: "e", sandboxRef: { state: "known", alias: "s_c" }, status: "other", createdAt: 500, exitCode: null, sandboxIndex: 2, sandboxResolution: "confirmed_absent", createdOffsetSeconds: -500, ageSeconds: 500, ageState: "observed", ageComparison: "above_threshold", statusClass: "unknown", predicate: "unknown", predicateReason: "status_unknown" },
    { alias: "f", sandboxRef: { state: "known", alias: "s_d" }, status: "running", createdAt: null, exitCode: null, sandboxIndex: 3, sandboxResolution: "lookup_unknown", createdOffsetSeconds: null, ageSeconds: null, ageState: "missing", ageComparison: "unknown", statusClass: "running", predicate: "unknown", predicateReason: "age_unknown" },
    { alias: "g", sandboxRef: { state: "unknown" }, status: "unknown", createdAt: null, exitCode: null, sandboxIndex: null, sandboxResolution: "reference_unknown", createdOffsetSeconds: null, ageSeconds: null, ageState: "missing", ageComparison: "unknown", statusClass: "unknown", predicate: "unknown", predicateReason: "status_and_age_unknown" },
    { alias: "h", sandboxRef: { state: "known", alias: "s_a" }, status: "running", createdAt: 999, exitCode: null, sandboxIndex: 0, sandboxResolution: "identity_matched", createdOffsetSeconds: -1, ageSeconds: 1, ageState: "observed", ageComparison: "within_threshold", statusClass: "running", predicate: "does_not_exceed", predicateReason: "age_within_threshold" },
  ] },
  counts: expectedCounts, coverage: { state: "partial", predicateFraction: 5 / 8 }, runningAboveThresholdSharePercent: 20,
});
const known = (): Input => ({
  ...base(), sandboxes: { state: "complete", records: [{ requestedAlias: "sandbox", outcome: "found", returnedAlias: "sandbox", status: "running", createdAt: 100 }] },
  commands: { state: "complete", records: [{ alias: "command", sandboxRef: { state: "known", alias: "sandbox" }, status: "running", createdAt: 600, exitCode: 0 }] },
});
function scored(raw: unknown = base()) {
  const result = assessSandboxCommandAge(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected determinate command predicate");
  const prepared = prepareQualifiedEnvelope(TOOL, result.envelope, SandboxCommandAgeFindings);
  if (!prepared.ok) throw Error(prepared.reason);
  return result.envelope;
}
function unscored(raw: unknown) {
  const result = assessSandboxCommandAge(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected insufficient predicate evidence");
  expect(SandboxCommandAgeFindings.safeParse(result.findings).success).toBe(true);
  return result;
}

describe(TOOL, () => {
  it("retains complete handwritten age, three-valued predicate and identity-context findings", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 20, confidence: 5 / 8, verdict: "partial_sandbox_command_age_evidence", counts: expectedCounts });
    expect(e.join.sources).toEqual([
      { source: "supplied_command_observations", status: "degraded", records: 8 },
      { source: "supplied_sandbox_lookups", status: "degraded", records: 5 },
    ]);
    expect(e.next_actions).toEqual([]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius.operational_impact_known).toBe(false);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it("keeps every lookup, known age, future offset, exit code and witness in the complete unscored record", () => {
    const input = base();
    input.commands.records = input.commands.records.map(r => ({ ...r, status: "unknown", createdAt: r.alias === "a" ? 500 : r.alias === "b" ? 1100 : null }));
    const f = expected();
    f.commands.records = f.commands.records.map(r => ({ ...r, status: "unknown", createdAt: r.alias === "a" ? 500 : r.alias === "b" ? 1100 : null,
      createdOffsetSeconds: r.alias === "a" ? -500 : r.alias === "b" ? 100 : null,
      ageSeconds: r.alias === "a" ? 500 : null, ageState: r.alias === "a" ? "observed" : r.alias === "b" ? "future" : "missing",
      ageComparison: r.alias === "a" ? "above_threshold" : "unknown", statusClass: "unknown", predicate: "unknown",
      predicateReason: r.alias === "a" ? "status_unknown" : "status_and_age_unknown",
    }));
    f.counts = { ...f.counts, exceeds: 0, doesNotExceed: 0, unknown: 8, determinate: 0 };
    f.coverage = { state: "partial", predicateFraction: 0 }; f.runningAboveThresholdSharePercent = null;
    expect(unscored(input)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: f });
  });

  it.each(["pending", "completed", "failed", "canceled"] as const)("%s makes the AND false even with missing or future creation time", status => {
    for (const createdAt of [null, 1100]) {
      const input = known(); input.commands.records[0] = { ...input.commands.records[0]!, status, createdAt };
      const f = scored(input).findings;
      expect(f.commands.records[0]).toMatchObject({ statusClass: "not_running", predicate: "does_not_exceed", predicateReason: "status_not_running", ageSeconds: null,
        createdOffsetSeconds: createdAt === null ? null : 100, ageState: createdAt === null ? "missing" : "future" });
      expect(f.coverage).toEqual({ state: "partial", predicateFraction: 1 });
      expect(f.runningAboveThresholdSharePercent).toBe(0);
    }
  });

  it.each(["unknown", "other"] as const)("%s status is unresolved above threshold but false with a known within-threshold age", status => {
    const input = known(); input.commands.records[0] = { ...input.commands.records[0]!, status, createdAt: 700 };
    const f = scored(input).findings;
    expect(f.commands.records[0]).toMatchObject({ statusClass: "unknown", predicate: "does_not_exceed", predicateReason: "age_within_threshold", ageSeconds: 300 });
    expect(f.coverage).toEqual({ state: "partial", predicateFraction: 1 });
    input.commands.records[0]!.createdAt = 699;
    expect(unscored(input).findings.commands.records[0]).toMatchObject({ ageSeconds: 301, predicate: "unknown", predicateReason: "status_unknown" });
    input.commands.records[0]!.createdAt = null;
    expect(unscored(input).findings.commands.records[0]).toMatchObject({ predicateReason: "status_and_age_unknown" });
  });

  it("uses strictly greater than the supplied threshold and retains zero creation age without inferring runtime", () => {
    const input = known();
    for (const [createdAt, ageSeconds, predicate] of [[699, 301, "exceeds"], [700, 300, "does_not_exceed"], [1000, 0, "does_not_exceed"]] as const) {
      input.commands.records[0]!.createdAt = createdAt;
      expect(scored(input).findings.commands.records[0]).toMatchObject({ createdOffsetSeconds: createdAt - 1000, ageSeconds, predicate, ageState: "observed" });
    }
    input.commands.records[0]!.createdAt = 1001;
    expect(unscored(input).findings.commands.records[0]).toMatchObject({ createdOffsetSeconds: 1, ageSeconds: null, ageState: "future", predicateReason: "age_unknown" });
  });

  it("keeps all command predicates in the score independently of sandbox identity outcomes", () => {
    const input = known();
    for (const sandboxes of [
      { state: "complete" as const, records: [] }, { state: "partial" as const, records: [] }, { state: "unavailable" as const, records: [] },
      { state: "complete" as const, records: [{ ...input.sandboxes.records[0]!, returnedAlias: "different" }] },
      { state: "complete" as const, records: [{ requestedAlias: "sandbox", outcome: "confirmed_absent" as const, returnedAlias: null, status: "unknown" as const, createdAt: null }] },
    ]) {
      const e = scored({ ...input, sandboxes });
      expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      expect(e.findings.counts).toMatchObject({ commands: 1, exceeds: 1, determinate: 1, identityMatchedCommands: 0, contextUnresolvedCommands: 1 });
      expect(e.findings.coverage.state).toBe("partial");
    }
    expect(scored({ ...input, sandboxes: { state: "unavailable", records: [] } }).findings.commands.records[0]!.sandboxResolution).toBe("source_unavailable");
  });

  it("joins requested identities only and retains unused lookups and all reverse witnesses", () => {
    const input = known();
    input.sandboxes.records = [{ ...input.sandboxes.records[0]!, requestedAlias: "wrong", returnedAlias: "sandbox" }];
    const f = scored(input).findings;
    expect(f.commands.records[0]).toMatchObject({ sandboxIndex: null, sandboxResolution: "lookup_not_supplied", predicate: "exceeds" });
    expect(f.sandboxes.records[0]).toMatchObject({ requestedAlias: "wrong", returnedAlias: "sandbox", commandIndexes: [] });
    expect(f.counts).toMatchObject({ usedSandboxes: 0, unusedSandboxes: 1 });
  });

  it("distinguishes absent, unknown, missing, unavailable and explicit confirmed-absent context", () => {
    const input = known();
    input.commands.records[0]!.sandboxRef = { state: "none" };
    expect(scored(input).findings.commands.records[0]!.sandboxResolution).toBe("reference_absent");
    expect(scored(input).findings.coverage.state).toBe("complete");
    input.commands.records[0]!.sandboxRef = { state: "unknown" };
    expect(scored(input).findings.commands.records[0]!.sandboxResolution).toBe("reference_unknown");
    expect(scored(input).findings.counts.contextUnresolvedCommands).toBe(1);
    const f = scored().findings;
    expect(f.commands.records[4]!.sandboxResolution).toBe("confirmed_absent");
    expect(f.commands.records[5]!.sandboxResolution).toBe("lookup_unknown");
    expect(f.commands.records[2]!.sandboxResolution).toBe("lookup_not_supplied");
  });

  it("degrades unused identity mismatches without changing command scores or predicate coverage", () => {
    const input = known();
    input.sandboxes.records.push({ requestedAlias: "unused", outcome: "found", returnedAlias: "wrong", status: "running", createdAt: 100 });
    const e = scored(input);
    expect(e.findings.coverage).toEqual({ state: "partial", predicateFraction: 1 });
    expect(e.findings.counts).toMatchObject({ sandboxes: 2, usedSandboxes: 1, unusedSandboxes: 1, contextUnresolvedCommands: 0 });
    expect(e.findings.sandboxes.records[1]!.commandIndexes).toEqual([]);
    expect(e.join.sources[1]!.status).toBe("degraded");
    expect(e.decision.score).toBe(100);
  });

  it("keeps independent exit code and sandbox lifecycle metadata without deriving command state", () => {
    const input = known(); input.commands.records[0]!.exitCode = -9; input.sandboxes.records[0]!.status = "stopped";
    const e = scored(input);
    expect(e.findings.commands.records[0]).toMatchObject({ status: "running", exitCode: -9, predicate: "exceeds" });
    expect(e.findings.sandboxes.records[0]!.status).toBe("stopped");
    expect(e.findings.coverage.state).toBe("complete");
    input.commands.records[0]!.status = "unknown"; input.commands.records[0]!.exitCode = 0;
    expect(unscored(input).findings.commands.records[0]).toMatchObject({ exitCode: 0, statusClass: "unknown", predicate: "unknown" });
  });

  it("retains quality degradation independently of complete predicate coverage", () => {
    const input = known();
    for (const changed of [
      { ...input, commands: { ...input.commands, state: "partial" } },
      { ...input, sandboxes: { ...input.sandboxes, state: "partial" } },
      { ...input, commands: { ...input.commands, records: [{ ...input.commands.records[0], exitCode: null }] } },
      { ...input, sandboxes: { ...input.sandboxes, records: [...input.sandboxes.records, { requestedAlias: "unused", outcome: "unknown", returnedAlias: null, status: "unknown", createdAt: null }] } },
      { ...input, sandboxes: { ...input.sandboxes, records: [...input.sandboxes.records, { requestedAlias: "unused", outcome: "found", returnedAlias: "unused", status: "unknown", createdAt: 900 }] } },
      { ...input, sandboxes: { ...input.sandboxes, records: [...input.sandboxes.records, { requestedAlias: "unused", outcome: "found", returnedAlias: "unused", status: "running", createdAt: 1100 }] } },
    ]) {
      const e = scored(changed);
      expect(e.findings.coverage).toEqual({ state: "partial", predicateFraction: 1 });
      expect(e.decision.score).toBe(100); expect(e.degraded[0]!.confidence_penalty).toBe(0);
    }
    input.sandboxes.records.push({ requestedAlias: "absent", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", createdAt: null });
    expect(scored(input).findings.coverage.state).toBe("complete");
  });

  it.each(["complete", "partial", "unavailable"] as const)("preserves empty %s commands as unscored while retaining all sandbox context", state => {
    const input = base(); input.commands = { state, records: [] };
    const f = unscored(input).findings;
    expect(f.commands).toEqual({ state, records: [] });
    expect(f.sandboxes.records).toHaveLength(5);
    expect(f.sandboxes.records.every(r => r.commandIndexes.length === 0)).toBe(true);
    expect(f.counts).toEqual({ commands: 0, exceeds: 0, doesNotExceed: 0, unknown: 0, determinate: 0,
      sandboxes: 5, usedSandboxes: 0, unusedSandboxes: 5, identityMatchedCommands: 0, contextUnresolvedCommands: 0 });
    expect(f.coverage.predicateFraction).toBeNull(); expect(f.runningAboveThresholdSharePercent).toBeNull();
  });

  it("distinguishes known empty selection, all-unknown commands, and an observed scored zero", () => {
    const input = known();
    const empty = unscored({ ...input, sandboxes: { state: "complete", records: [] }, commands: { state: "complete", records: [] } }).findings;
    expect(empty.coverage).toEqual({ state: "complete", predicateFraction: null });
    input.commands.records[0]!.createdAt = null;
    expect(unscored(input).findings.coverage).toEqual({ state: "partial", predicateFraction: 0 });
    input.commands.records[0]!.createdAt = 1000;
    expect(scored(input).decision).toMatchObject({ score: 0, confidence: 1, verdict: "no_observed_running_creation_age_exceedances" });
  });

  it("rejects duplicate identities, contradictory outcomes and observations in unavailable sources", () => {
    const input = known(), lookup = input.sandboxes.records[0]!;
    for (const invalid of [
      { ...input, sandboxes: { ...input.sandboxes, state: "unavailable" } },
      { ...input, commands: { ...input.commands, state: "unavailable" } },
      { ...input, commands: { state: "complete", records: [input.commands.records[0], input.commands.records[0]] } },
      { ...input, sandboxes: { state: "complete", records: [lookup, { ...lookup, returnedAlias: "different" }] } },
      { ...input, sandboxes: { state: "complete", records: [{ ...lookup, returnedAlias: null }] } },
      { ...input, sandboxes: { state: "complete", records: [{ ...lookup, outcome: "confirmed_absent" }] } },
      { ...input, sandboxes: { state: "complete", records: [{ ...lookup, outcome: "unknown" }] } },
      { ...input, sandboxes: { state: "complete", records: [{ ...lookup, outcome: "unknown", returnedAlias: null, status: "unknown" }] } },
      { ...input, sandboxes: { state: "complete", records: [{ ...lookup, outcome: "confirmed_absent", returnedAlias: null, createdAt: null }] } },
    ]) expect(SandboxCommandAgeInput.safeParse(invalid).success).toBe(false);
  });

  it("enforces all collection, alias, threshold, epoch and exit-code bounds without coercion", () => {
    const input = known();
    expect(SandboxCommandAgeInput.safeParse({ ...input, sandboxes: { state: "complete", records: Array.from({ length: 7 }, (_, i) => ({ ...input.sandboxes.records[0], requestedAlias: "s" + i })) } }).success).toBe(false);
    expect(SandboxCommandAgeInput.safeParse({ ...input, commands: { state: "complete", records: Array.from({ length: 13 }, (_, i) => ({ ...input.commands.records[0], alias: "c" + i })) } }).success).toBe(false);
    for (const value of ["", "x".repeat(49), "a/b", "example.invalid", "a b", "é", "user@example.invalid", 1]) {
      expect(SandboxCommandAgeInput.safeParse({ ...input, scopeAlias: value }).success).toBe(false);
      expect(SandboxCommandAgeInput.safeParse({ ...input, commands: { ...input.commands, records: [{ ...input.commands.records[0], sandboxRef: { state: "known", alias: value } }] } }).success).toBe(false);
      expect(SandboxCommandAgeInput.safeParse({ ...input, sandboxes: { ...input.sandboxes, records: [{ ...input.sandboxes.records[0], returnedAlias: value }] } }).success).toBe(false);
    }
    for (const value of [0, -1, 1.5, 4_102_444_801, Infinity, NaN, "1000", undefined]) {
      expect(SandboxCommandAgeInput.safeParse({ ...input, capturedAt: value }).success).toBe(false);
      expect(SandboxCommandAgeInput.safeParse({ ...input, commands: { ...input.commands, records: [{ ...input.commands.records[0], createdAt: value }] } }).success).toBe(false);
    }
    for (const value of [0, -1, 1.5, 86_401, Infinity, NaN, "300", undefined]) {
      expect(SandboxCommandAgeInput.safeParse({ ...input, ageThresholdSeconds: value }).success).toBe(false);
    }
    for (const value of [-2_147_483_649, 2_147_483_648, 1.5, Infinity, NaN, "0", undefined]) {
      expect(SandboxCommandAgeInput.safeParse({ ...input, commands: { ...input.commands, records: [{ ...input.commands.records[0], exitCode: value }] } }).success).toBe(false);
    }
  });

  it("rejects raw command payloads, identifiers, unknown fields, reference cross-variants and omitted fields", () => {
    const input = known();
    for (const field of ["sandboxId", "cmd", "args", "command", "stdout", "stderr", "token", "url", "user", "projectId"]) {
      expect(SandboxCommandAgeInput.safeParse({ ...input, [field]: "unsupported" }).success).toBe(false);
      expect(SandboxCommandAgeInput.safeParse({ ...input, commands: { ...input.commands, records: [{ ...input.commands.records[0], [field]: "unsupported" }] } }).success).toBe(false);
      expect(SandboxCommandAgeInput.safeParse({ ...input, sandboxes: { ...input.sandboxes, records: [{ ...input.sandboxes.records[0], [field]: "unsupported" }] } }).success).toBe(false);
    }
    for (const invalid of [
      { ...input, basis: "live_execution" }, { ...input, capturedAt: undefined },
      { ...input, commands: { ...input.commands, records: [{ ...input.commands.records[0], status: undefined }] } },
      { ...input, commands: { ...input.commands, records: [{ ...input.commands.records[0], sandboxRef: { state: "none", alias: "hidden" } }] } },
      { ...input, commands: { ...input.commands, records: [{ ...input.commands.records[0], sandboxRef: { state: "unknown", alias: "hidden" } }] } },
      { ...input, commands: { ...input.commands, records: [{ ...input.commands.records[0], sandboxRef: { state: "known" } }] } },
      { ...input, sandboxes: { ...input.sandboxes, records: [{ ...input.sandboxes.records[0], createdAt: undefined }] } },
    ]) expect(SandboxCommandAgeInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects invented arithmetic, predicates, witnesses, counts, coverage and noncanonical order", () => {
    const f = expected();
    for (const key of Object.keys(f.counts) as (keyof typeof f.counts)[]) {
      expect(SandboxCommandAgeFindings.safeParse({ ...f, counts: { ...f.counts, [key]: f.counts[key] + 1 } }).success).toBe(false);
    }
    for (const patch of [{ ageSeconds: 399 }, { createdOffsetSeconds: -399 }, { ageState: "future" }, { ageComparison: "within_threshold" },
      { statusClass: "unknown" }, { predicate: "does_not_exceed" }, { predicateReason: "status_not_running" }, { sandboxIndex: 1 }, { sandboxResolution: "identity_mismatch" }]) {
      expect(SandboxCommandAgeFindings.safeParse({ ...f, commands: { ...f.commands, records: f.commands.records.map((r, i) => i === 0 ? { ...r, ...patch } : r) } }).success).toBe(false);
    }
    for (const invalid of [
      { ...f, commands: { ...f.commands, records: [...f.commands.records].reverse() } },
      { ...f, sandboxes: { ...f.sandboxes, records: [...f.sandboxes.records].reverse() } },
      { ...f, sandboxes: { ...f.sandboxes, records: f.sandboxes.records.map((r, i) => i === 0 ? { ...r, commandIndexes: [0] } : r) } },
      { ...f, sandboxes: { ...f.sandboxes, records: f.sandboxes.records.map((r, i) => i === 4 ? { ...r, commandIndexes: [4] } : r) } },
      { ...f, sandboxes: { ...f.sandboxes, records: f.sandboxes.records.map((r, i) => i === 4 ? { ...r, createdOffsetSeconds: 0 } : r) } },
      { ...f, coverage: { state: "complete", predicateFraction: 5 / 8 } },
      { ...f, coverage: { state: "partial", predicateFraction: 1 } },
      { ...f, runningAboveThresholdSharePercent: 0 }, { ...f, runningAboveThresholdSharePercent: null },
      { ...f, commands: { ...f.commands, state: "unavailable" } }, { ...f, extra: true },
    ]) expect(SandboxCommandAgeFindings.safeParse(invalid).success).toBe(false);
  });

  it("is deterministic, immutable and tied to supplied capture rather than report generation time", () => {
    const input = base(), before = JSON.stringify(input), e = scored(input);
    expect(scored({ ...input, commands: { ...input.commands, records: [...input.commands.records].reverse() }, sandboxes: { ...input.sandboxes, records: [...input.sandboxes.records].reverse() } })).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessSandboxCommandAge(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected score");
    expect(later.envelope.findings).toEqual(e.findings); expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum collections and 48-character aliases under the canonical byte boundary", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const input: Input = {
      scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, basis: "supplied_sandbox_command_age", ageThresholdSeconds: 86_400,
      sandboxes: { state: "complete", records: Array.from({ length: 6 }, (_, i) => ({ requestedAlias: alias("s", i), outcome: "found", returnedAlias: alias("s", i), status: "suspended", createdAt: 1 })) },
      commands: { state: "complete", records: Array.from({ length: 12 }, (_, i) => ({ alias: alias("c", i), sandboxRef: { state: "known", alias: alias(i === 0 ? "s" : "u", i % 6) }, status: "running", createdAt: 1, exitCode: -2_147_483_648 })) },
    };
    const sparse = scored(input);
    const denseInput: Input = { ...input, commands: { ...input.commands, records: input.commands.records.map((r, i) => ({ ...r, sandboxRef: { state: "known", alias: alias("s", i % 6) } })) },
      sandboxes: { ...input.sandboxes, records: input.sandboxes.records.map((r, i) => ({ ...r, returnedAlias: alias("r", i) })) } };
    const dense = scored(denseInput);
    const mixed = scored({ ...denseInput, commands: { ...denseInput.commands, records: denseInput.commands.records.map((r, i) => i % 3 === 1 ? { ...r, status: "unknown", createdAt: null } : i % 3 === 2 ? { ...r, status: "pending", createdAt: 4_102_444_800 } : r) } });
    const unknownStatus = unscored({ ...denseInput, commands: { ...denseInput.commands, records: denseInput.commands.records.map(r => ({ ...r, status: "other" })) } });
    const unknownBoth = unscored({ ...denseInput, commands: { ...denseInput.commands, records: denseInput.commands.records.map(r => ({ ...r, status: "unknown", createdAt: null })) } });
    const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
    const unscoredBytes = bytes({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unknownStatus.findings });
    const unknownBothBytes = bytes({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unknownBoth.findings });
    for (const f of [sparse.findings, dense.findings, mixed.findings, unknownStatus.findings, unknownBoth.findings]) {
      expect(f.commands.records).toHaveLength(12); expect(f.sandboxes.records).toHaveLength(6);
      expect(f.commands.records.every(r => r.alias.length === 48)).toBe(true);
      expect(f.sandboxes.records.every(r => r.requestedAlias.length === 48 && r.returnedAlias?.length === 48)).toBe(true);
    }
    expect(sparse.findings.counts).toMatchObject({ exceeds: 12, usedSandboxes: 1, unusedSandboxes: 5 });
    expect(dense.findings.sandboxes.records[0]!.commandIndexes).toEqual([0, 6]);
    expect(dense.findings.counts).toMatchObject({ exceeds: 12, usedSandboxes: 6, contextUnresolvedCommands: 12 });
    expect(mixed.findings.counts).toMatchObject({ exceeds: 4, doesNotExceed: 4, unknown: 4, determinate: 8 });
    expect(unknownStatus.findings.counts).toMatchObject({ determinate: 0, unknown: 12, usedSandboxes: 6 });
    const sparseBytes = bytes(sparse), denseBytes = bytes(dense), mixedBytes = bytes(mixed);
    expect(Math.max(sparseBytes, denseBytes, mixedBytes, unscoredBytes, unknownBothBytes)).toBeLessThan(20_000);
    console.info("HUGR_SANDBOX_COMMAND_AGE_BOUND " + JSON.stringify({ tool: TOOL, sandboxes: 6, commands: 12, aliasLength: 48,
      inputBytes: bytes(input), sparseBytes, denseBytes, mixedBytes, unscoredBytes, unknownBothBytes,
      providerCalls: 0, providerCallBasis: "source_review_only" }));
  });
});
