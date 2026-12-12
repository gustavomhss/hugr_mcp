import { describe, expect, it } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, FunctionErrorEvidenceInput, FunctionErrorEvidenceFindings, assessFunctionErrorEvidence,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_nonoverlapping_function_error_observations",
  window: { startAt: 100, endAt: 900 },
  api: { state: "complete", totalRequests: 1000, success2xx: 900, client4xx: 50, server5xx: 20 },
  statistics: { state: "complete", records: [
    { alias: "c", executions: 0, errors: 0, avgDurationMs: 0, p99DurationMs: 0 },
    { alias: "b", executions: 60, errors: 12, avgDurationMs: 1500, p99DurationMs: 5000 },
    { alias: "a", executions: 40, errors: 0, avgDurationMs: 100, p99DurationMs: 200 },
    { alias: "d", executions: null, errors: 3, avgDurationMs: null, p99DurationMs: 500 },
  ] },
  inventory: { state: "complete", records: [
    { alias: "z", reportedStatus: "unknown", version: null, verifyJwt: null },
    { alias: "b", reportedStatus: "throttled", version: 2, verifyJwt: false },
    { alias: "a", reportedStatus: "active", version: 1, verifyJwt: true },
  ] },
});
const expected = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_nonoverlapping_function_error_observations",
  window: { startAt: 100, endAt: 900 },
  api: { state: "complete", totalRequests: 1000, success2xx: 900, client4xx: 50, server5xx: 20, errorCount: 70, errorSharePercent: 7, otherCount: 30 },
  statistics: { state: "complete", records: [
    { alias: "a", executions: 40, errors: 0, avgDurationMs: 100, p99DurationMs: 200, countState: "comparable", errorSharePercent: 0, inventoryIndex: 0, inventoryResolution: "matched" },
    { alias: "b", executions: 60, errors: 12, avgDurationMs: 1500, p99DurationMs: 5000, countState: "comparable", errorSharePercent: 20, inventoryIndex: 1, inventoryResolution: "matched" },
    { alias: "c", executions: 0, errors: 0, avgDurationMs: 0, p99DurationMs: 0, countState: "zero_executions", errorSharePercent: null, inventoryIndex: null, inventoryResolution: "not_supplied" },
    { alias: "d", executions: null, errors: 3, avgDurationMs: null, p99DurationMs: 500, countState: "unknown", errorSharePercent: null, inventoryIndex: null, inventoryResolution: "not_supplied" },
  ] },
  inventory: { state: "complete", records: [
    { alias: "a", reportedStatus: "active", version: 1, verifyJwt: true, statisticsIndex: 0 },
    { alias: "b", reportedStatus: "throttled", version: 2, verifyJwt: false, statisticsIndex: 1 },
    { alias: "z", reportedStatus: "unknown", version: null, verifyJwt: null, statisticsIndex: null },
  ] },
  summary: { statistics: 4, knownCountPairs: 3, unknownCountPairs: 1, rateComparableFunctions: 2, zeroExecutionFunctions: 1, knownExecutions: 100, knownErrors: 12, matchedFunctions: 2, unmatchedFunctions: 2, inventoryRows: 3, unusedInventoryRows: 1 },
  functionErrorSharePercent: 12, countCoverage: 0.75, dataQuality: "partial",
});
function scored(raw: unknown = base()) {
  const report = assessFunctionErrorEvidence(raw, now);
  if (report.kind !== "validated_candidate") throw Error("Expected scored function observations");
  const result = prepareQualifiedEnvelope(TOOL, report.envelope, FunctionErrorEvidenceFindings);
  if (!result.ok) throw Error(result.reason);
  return report.envelope;
}
function findings(raw: unknown) {
  const report = assessFunctionErrorEvidence(raw, now);
  return report.kind === "not_scored" ? report.findings : report.envelope.findings;
}
function complete() {
  const s = base();
  return {
    ...s,
    statistics: { state: "complete", records: s.statistics.records.filter(r => r.alias === "a" || r.alias === "b") },
    inventory: { state: "complete", records: s.inventory.records.filter(r => r.alias !== "z") },
  };
}

describe("offline function error evidence", () => {
  it("retains complete hand-computed count evidence, independent API context and both join directions", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision.score).toBe(12);
    expect(e.decision.confidence).toBe(0.75);
    expect(e.decision.verdict).toBe("partial_function_error_observations");
    expect(e.next_actions).toEqual([]);
    expect(e.impact.affected_resources).toEqual([]);
  });

  it("uses execution-weighted arithmetic rather than the mean of per-function percentages", () => {
    const e = scored(complete());
    expect(e.findings.statistics.records.map(r => r.errorSharePercent)).toEqual([0, 20]);
    expect(e.decision.score).toBe(12);
    expect(e.decision.confidence).toBe(1);
    expect(e.findings.dataQuality).toBe("complete");
    expect(e.decision.verdict).toBe("observed_function_error_share");
  });

  it("retains known zero pairs in coverage without creating a rate denominator", () => {
    const s = complete();
    s.statistics.records.push({ alias: "zero", executions: 0, errors: 0, avgDurationMs: 0, p99DurationMs: 0 });
    const e = scored(s);
    expect(e.decision.score).toBe(12);
    expect(e.decision.confidence).toBe(1);
    expect(e.findings.summary).toMatchObject({ knownCountPairs: 3, zeroExecutionFunctions: 1, rateComparableFunctions: 2, knownExecutions: 100 });
    expect(e.findings.statistics.records[2]).toMatchObject({ countState: "zero_executions", errorSharePercent: null });
  });

  it("does not treat a known execution count with an unknown error count as zero errors", () => {
    const s = complete();
    s.statistics.records = [{ alias: "a", executions: 40, errors: null, avgDurationMs: 100, p99DurationMs: 200 }];
    const f = findings(s);
    expect(f.statistics.records[0]).toMatchObject({ executions: 40, errors: null, countState: "unknown", errorSharePercent: null });
    expect(f.summary).toMatchObject({ knownCountPairs: 0, unknownCountPairs: 1, knownExecutions: 0, knownErrors: 0 });
    expect(f.functionErrorSharePercent).toBeNull();
    expect(f.countCoverage).toBe(0);
  });

  it("does not combine one row's known error count with another row's known executions", () => {
    const s = complete();
    s.statistics.records = [
      { alias: "a", executions: 40, errors: null, avgDurationMs: 100, p99DurationMs: 200 },
      { alias: "b", executions: null, errors: 12, avgDurationMs: 1500, p99DurationMs: 5000 },
    ];
    const r = assessFunctionErrorEvidence(s, now);
    expect(r.kind).toBe("not_scored");
    const f = findings(s);
    expect(f.summary).toMatchObject({ knownCountPairs: 0, unknownCountPairs: 2, knownExecutions: 0, knownErrors: 0 });
    expect(f.api.errorCount).toBe(70);
    expect(f.api.errorSharePercent).toBe(7);
  });

  it("preserves complete unscored findings when only zero pairs are known", () => {
    const s = base();
    s.statistics.records = s.statistics.records.map(r => r.alias === "a" ? { ...r, executions: null } : r.alias === "b" ? { ...r, errors: null } : r);
    const r = assessFunctionErrorEvidence(s, now);
    if (r.kind !== "not_scored") throw Error("Expected unscored findings");
    expect(r.reason).toBe("insufficient_evidence");
    expect(r.findings.statistics.records).toHaveLength(4);
    expect(r.findings.inventory).toEqual(expected().inventory);
    expect(r.findings.api).toEqual(expected().api);
    expect(r.findings.statistics.records[3]).toMatchObject({ executions: null, errors: 3, p99DurationMs: 500 });
    expect(r.findings.summary).toMatchObject({ knownCountPairs: 1, unknownCountPairs: 3, zeroExecutionFunctions: 1, rateComparableFunctions: 0, knownExecutions: 0, knownErrors: 0 });
    expect(r.findings.countCoverage).toBe(0.25);
    expect(r.findings.functionErrorSharePercent).toBeNull();
  });

  it("retains a descriptive known-subset ratio under partial statistic selection", () => {
    const s = complete(); s.statistics.state = "partial";
    const e = scored(s);
    expect(e.decision.score).toBe(12);
    expect(e.decision.confidence).toBe(1);
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("keeps API observations independent from function scoring", () => {
    const s = complete();
    const e = scored({ ...s, api: { state: "partial", totalRequests: 10, success2xx: 0, client4xx: 2, server5xx: 8 } });
    expect(e.findings.api).toMatchObject({ errorCount: 10, errorSharePercent: 100, otherCount: 0 });
    expect(e.decision.score).toBe(12);
    expect(e.decision.confidence).toBe(1);
  });

  it("derives known API errors without inventing missing success or total counts", () => {
    const s = complete();
    const f = findings({ ...s, api: { state: "partial", totalRequests: null, success2xx: null, client4xx: 2, server5xx: 8 } });
    expect(f.api).toEqual({ state: "partial", totalRequests: null, success2xx: null, client4xx: 2, server5xx: 8, errorCount: 10, errorSharePercent: null, otherCount: null });
    expect(f.functionErrorSharePercent).toBe(12);
  });

  it("does not fill a missing API error class from the supplied total", () => {
    const s = complete();
    const f = findings({ ...s, api: { state: "complete", totalRequests: 100, success2xx: 80, client4xx: null, server5xx: 5 } });
    expect(f.api.errorCount).toBeNull();
    expect(f.api.errorSharePercent).toBeNull();
    expect(f.api.otherCount).toBeNull();
    expect(f.dataQuality).toBe("partial");
  });

  it("preserves known zero API counts without assigning a rate to zero requests", () => {
    const f = findings({ ...complete(), api: { state: "complete", totalRequests: 0, success2xx: 0, client4xx: 0, server5xx: 0 } });
    expect(f.api).toMatchObject({ errorCount: 0, errorSharePercent: null, otherCount: 0 });
    expect(f.dataQuality).toBe("complete");
    expect(f.functionErrorSharePercent).toBe(12);
  });

  it("keeps unavailable API context explicit without changing known function arithmetic", () => {
    const s = complete();
    const e = scored({ ...s, api: { state: "unavailable", totalRequests: null, success2xx: null, client4xx: null, server5xx: null } });
    expect(e.findings.api).toMatchObject({ errorCount: null, errorSharePercent: null, otherCount: null });
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.decision.score).toBe(12);
  });

  it("uses exact case-sensitive aliases and never a prefix or metadata match", () => {
    const s = complete();
    s.inventory.records[1]!.alias = "A";
    const f = findings(s);
    expect(f.inventory.records.map(r => [r.alias, r.statisticsIndex])).toEqual([["A", null], ["b", 1]]);
    expect(f.statistics.records[0]).toMatchObject({ alias: "a", inventoryIndex: null, inventoryResolution: "not_supplied" });
    expect(f.statistics.records[1]).toMatchObject({ alias: "b", inventoryIndex: 1, inventoryResolution: "matched" });
  });

  it("does not turn a missing row in complete inventory into confirmed absence", () => {
    const s = complete(); s.inventory.records = [];
    const e = scored(s);
    expect(e.findings.statistics.records.map(r => r.inventoryResolution)).toEqual(["not_supplied", "not_supplied"]);
    expect(e.findings.summary).toMatchObject({ matchedFunctions: 0, unmatchedFunctions: 2, inventoryRows: 0 });
    expect(e.decision.score).toBe(12);
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("distinguishes unavailable inventory from partial-empty inventory", () => {
    const s = complete();
    const unavailable = findings({ ...s, inventory: { state: "unavailable", records: [] } });
    const partial = findings({ ...s, inventory: { state: "partial", records: [] } });
    expect(unavailable.statistics.records.map(r => r.inventoryResolution)).toEqual(["source_unavailable", "source_unavailable"]);
    expect(partial.statistics.records.map(r => r.inventoryResolution)).toEqual(["not_supplied", "not_supplied"]);
  });

  it("preserves unused inventory and lets its unknown metadata degrade context only", () => {
    const s = complete(); s.inventory.records.push({ alias: "unused", reportedStatus: "unknown", version: null, verifyJwt: null });
    const e = scored(s);
    expect(e.findings.inventory.records[2]).toEqual({ alias: "unused", reportedStatus: "unknown", version: null, verifyJwt: null, statisticsIndex: null });
    expect(e.findings.summary.unusedInventoryRows).toBe(1);
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.decision.score).toBe(12);
    expect(e.decision.confidence).toBe(1);
  });

  it("retains durations and configuration as context without thresholds or security conclusions", () => {
    const s = complete();
    s.statistics.records[0]!.avgDurationMs = 1_000_000_000;
    s.statistics.records[0]!.p99DurationMs = 1;
    s.inventory.records[0]!.reportedStatus = "inactive";
    const e = scored(s);
    expect(e.decision.score).toBe(12);
    expect(e.findings.dataQuality).toBe("complete");
    expect(e.findings.statistics.records[1]).toMatchObject({ avgDurationMs: 1_000_000_000, p99DurationMs: 1 });
    expect(e.findings.inventory.records[1]).toMatchObject({ reportedStatus: "inactive", verifyJwt: false });
  });

  it("degrades unknown durations without reducing known-count coverage", () => {
    const s = complete(); s.statistics.records[0]!.p99DurationMs = null;
    const e = scored(s);
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.decision.confidence).toBe(1);
    expect(e.decision.score).toBe(12);
  });

  it("retains an empty complete selection as unscored with null coverage", () => {
    const s = { ...complete(), statistics: { state: "complete", records: [] }, inventory: { state: "complete", records: [] } };
    const r = assessFunctionErrorEvidence(s, now);
    if (r.kind !== "not_scored") throw Error("Expected empty unscored findings");
    expect(r.findings.countCoverage).toBeNull();
    expect(r.findings.functionErrorSharePercent).toBeNull();
    expect(r.findings.dataQuality).toBe("complete");
    expect(r.findings.api.errorCount).toBe(70);
  });

  it("labels quality unavailable only when every source is unavailable", () => {
    const s = {
      ...complete(), api: { state: "unavailable", totalRequests: null, success2xx: null, client4xx: null, server5xx: null },
      statistics: { state: "unavailable", records: [] }, inventory: { state: "unavailable", records: [] },
    };
    expect(findings(s).dataQuality).toBe("unavailable");
    expect(findings({ ...s, inventory: { state: "complete", records: [] } }).dataQuality).toBe("partial");
  });

  it("rounds shares to two decimals and preserves exact row coverage", () => {
    const s = complete();
    s.statistics.records = [
      { alias: "a", executions: 3, errors: 1, avgDurationMs: 0.25, p99DurationMs: 0.5 },
      { alias: "b", executions: 0, errors: 0, avgDurationMs: 0, p99DurationMs: 0 },
      { alias: "c", executions: null, errors: 0, avgDurationMs: null, p99DurationMs: null },
    ];
    const e = scored(s);
    expect(e.decision.score).toBe(33.33);
    expect(e.decision.confidence).toBe(2 / 3);
    expect(e.findings.statistics.records[0]?.errorSharePercent).toBe(33.33);
  });

  it("rejects unavailable sources carrying observations or known counts", () => {
    for (const family of ["api", "statistics", "inventory"] as const) {
      const s = base(); s[family].state = "unavailable";
      expect(FunctionErrorEvidenceInput.safeParse(s).success).toBe(false);
    }
  });

  it("rejects contradictory known counts, including known subtotals when other fields are null", () => {
    const inputs = [
      { ...base(), api: { state: "partial", totalRequests: 10, success2xx: null, client4xx: 8, server5xx: 3 } },
      { ...base(), api: { state: "partial", totalRequests: 0, success2xx: 1, client4xx: null, server5xx: null } },
    ];
    for (const executions of [0, 10]) {
      const s = base(); s.statistics.records[0] = { alias: "x", executions, errors: executions + 1, avgDurationMs: 1, p99DurationMs: 1 };
      inputs.push(s);
    }
    for (const input of inputs) expect(FunctionErrorEvidenceInput.safeParse(input).success).toBe(false);
  });

  it("rejects duplicate aliases and counts exceeding the explicit selection bounds", () => {
    for (const family of ["statistics", "inventory"] as const) {
      const duplicated = base(); duplicated[family].records.push(duplicated[family].records[0]! as never);
      expect(FunctionErrorEvidenceInput.safeParse(duplicated).success).toBe(false);
      const tooMany = base();
      tooMany[family].records = Array.from({ length: 9 }, (_, i) => ({ ...tooMany[family].records[0]!, alias: "row" + i })) as never;
      expect(FunctionErrorEvidenceInput.safeParse(tooMany).success).toBe(false);
    }
  });

  it("rejects extra fields, missing fields, invalid aliases and unsupported basis", () => {
    const missing = base() as Record<string, unknown>; delete missing.window;
    const bad = [
      { ...base(), rawLogs: "not accepted" }, missing,
      { ...base(), scopeAlias: "not/an/alias" }, { ...base(), scopeAlias: "x".repeat(49) },
      { ...base(), basis: "live_project_health" },
      { ...base(), api: { ...base().api, path: "/rest/v1/private" } },
      { ...base(), statistics: { state: "complete", records: [{ ...base().statistics.records[0], rawPayload: "private" }] } },
      { ...base(), inventory: { state: "complete", records: [{ ...base().inventory.records[0], apiToken: "private" }] } },
    ];
    for (const input of bad) expect(FunctionErrorEvidenceInput.safeParse(input).success).toBe(false);
  });

  it("rejects invalid numeric domains and inverted windows without restricting capture-relative ordering", () => {
    const bad = [
      { ...base(), capturedAt: 0 }, { ...base(), capturedAt: 4_102_444_801 },
      { ...base(), window: { startAt: 900, endAt: 100 } },
      { ...base(), api: { ...base().api, client4xx: 1.1 } },
      { ...base(), api: { ...base().api, totalRequests: -1 } },
      { ...base(), statistics: { state: "complete", records: [{ ...base().statistics.records[0], executions: 1_000_000_001 }] } },
      { ...base(), statistics: { state: "complete", records: [{ ...base().statistics.records[0], avgDurationMs: Infinity }] } },
      { ...base(), inventory: { state: "complete", records: [{ ...base().inventory.records[0], version: 1.1 }] } },
    ];
    for (const input of bad) expect(FunctionErrorEvidenceInput.safeParse(input).success).toBe(false);
    const future = { ...complete(), capturedAt: 1, window: { startAt: 4_102_444_800, endAt: 4_102_444_800 } };
    expect(findings(future).window).toEqual(future.window);
  });

  it("rejects tampered findings, dropped observations, fabricated joins and reordering", () => {
    const f = expected();
    expect(FunctionErrorEvidenceFindings.safeParse(f).success).toBe(true);
    const edits: unknown[] = [
      { ...f, functionErrorSharePercent: 10 }, { ...f, countCoverage: 1 }, { ...f, dataQuality: "complete" },
      { ...f, summary: { ...f.summary, knownErrors: 15 } },
      { ...f, api: { ...f.api, errorCount: 71 } }, { ...f, api: { ...f.api, otherCount: 31 } },
      { ...f, statistics: { ...f.statistics, records: [...f.statistics.records].reverse() } },
      { ...f, inventory: { ...f.inventory, records: f.inventory.records.slice(0, 2) } },
    ];
    for (const [key, value] of Object.entries({ countState: "unknown", errorSharePercent: 1, inventoryIndex: 1, inventoryResolution: "not_supplied" })) {
      const copy = structuredClone(f); Object.assign(copy.statistics.records[0]!, { [key]: value }); edits.push(copy);
    }
    const reverse = structuredClone(f); reverse.inventory.records[0]!.statisticsIndex = 1; edits.push(reverse);
    const changedCount = structuredClone(f); changedCount.statistics.records[0]!.errors = 1; edits.push(changedCount);
    for (const value of edits) expect(FunctionErrorEvidenceFindings.safeParse(value).success).toBe(false);
  });

  it("is deterministic under permutation, leaves input intact and separates reporting time", () => {
    const s = base(), before = JSON.stringify(s), first = scored(s);
    const reversed = { ...s, statistics: { ...s.statistics, records: [...s.statistics.records].reverse() }, inventory: { ...s.inventory, records: [...s.inventory.records].reverse() } };
    expect(scored(reversed)).toEqual(first);
    expect(JSON.stringify(s)).toBe(before);
    const later = assessFunctionErrorEvidence(s, () => new Date("2030-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored result");
    expect(later.envelope.findings).toEqual(first.findings);
    expect(later.envelope.decision).toEqual(first.decision);
    expect(later.envelope.generated_at).not.toBe(first.generated_at);
  });

  it("retains every maximum-cardinality observation and exact totals under the canonical byte cap", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const dense = {
      ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, window: { startAt: 1, endAt: 4_102_444_800 },
      api: { state: "complete", totalRequests: 1_000_000_000, success2xx: 0, client4xx: 500_000_000, server5xx: 500_000_000 },
      statistics: { state: "complete", records: Array.from({ length: 8 }, (_, i) => ({ alias: alias("a", i), executions: 1_000_000_000, errors: 1_000_000_000, avgDurationMs: 999_999_999.9999999, p99DurationMs: 999_999_999.9999999 })) },
      inventory: { state: "complete", records: Array.from({ length: 8 }, (_, i) => ({ alias: alias("a", i), reportedStatus: "throttled", version: 1_000_000_000, verifyJwt: false })) },
    };
    const sparse = { ...dense, inventory: { state: "partial", records: dense.inventory.records.map((r, i) => ({ ...r, alias: alias("z", i) })) } };
    const mixed = {
      ...sparse,
      api: { state: "partial", totalRequests: null, success2xx: 1_000_000_000, client4xx: 1_000_000_000, server5xx: 1_000_000_000 },
      statistics: { state: "partial", records: dense.statistics.records.map((r, i) => ({ ...r, executions: i < 3 ? r.executions : i < 6 ? 0 : null, errors: i < 3 ? 333_333_333 : i < 6 ? 0 : 1_000_000_000, avgDurationMs: i % 2 ? null : r.avgDurationMs })) },
    };
    const envelopes = [dense, sparse, mixed].map(s => scored(s));
    for (const e of envelopes) {
      expect(e.findings.statistics.records).toHaveLength(8);
      expect(e.findings.inventory.records).toHaveLength(8);
    }
    expect(envelopes[0]!.findings.summary).toMatchObject({ knownExecutions: 8_000_000_000, knownErrors: 8_000_000_000, matchedFunctions: 8, unusedInventoryRows: 0 });
    expect(envelopes[1]!.findings.summary).toMatchObject({ unmatchedFunctions: 8, unusedInventoryRows: 8 });
    expect(envelopes[2]!.findings.summary).toMatchObject({ knownCountPairs: 6, unknownCountPairs: 2, rateComparableFunctions: 3, zeroExecutionFunctions: 3, knownExecutions: 3_000_000_000, knownErrors: 999_999_999 });
    expect(envelopes[2]!.findings.api.errorCount).toBe(2_000_000_000);
    const unknown = { ...mixed, statistics: { state: "partial", records: mixed.statistics.records.map(r => ({ ...r, executions: null })) } };
    const r = assessFunctionErrorEvidence(unknown, now);
    if (r.kind !== "not_scored") throw Error("Expected unscored maximum findings");
    expect(r.findings.statistics.records).toHaveLength(8);
    expect(r.findings.inventory.records).toHaveLength(8);
    expect(r.findings.summary.unknownCountPairs).toBe(8);
    const sizes = envelopes.map(e => Buffer.byteLength(JSON.stringify(e), "utf8"));
    const unscoredBytes = Buffer.byteLength(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: r.findings }), "utf8");
    for (const bytes of [...sizes, unscoredBytes]) expect(bytes).toBeLessThan(20_000);
    console.info("HUGR_FUNCTION_ERROR_EVIDENCE_BOUND " + JSON.stringify({
      tool: TOOL, statistics: 8, inventory: 8, aliasLength: 48,
      inputBytes: Buffer.byteLength(JSON.stringify(mixed), "utf8"), denseBytes: sizes[0], sparseBytes: sizes[1], mixedBytes: sizes[2], unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
