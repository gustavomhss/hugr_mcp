// Bounded arithmetic over supplied function statistics and independent context.
// No live provider, credential loading, incident inference or remediation.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "supabase_function_error_evidence_snapshot";

const count = z.number().int().min(0).max(1_000_000_000);
const durationMs = z.number().min(0).max(1_000_000_000);
const apiObservation = z.strictObject({
  state: sourceState,
  totalRequests: count.nullable(),
  success2xx: count.nullable(),
  client4xx: count.nullable(),
  server5xx: count.nullable(),
});
const statisticObservation = z.strictObject({
  alias: observationId,
  executions: count.nullable(),
  errors: count.nullable(),
  avgDurationMs: durationMs.nullable(),
  p99DurationMs: durationMs.nullable(),
});
const inventoryObservation = z.strictObject({
  alias: observationId,
  reportedStatus: z.enum(["active", "throttled", "inactive", "other", "unknown"]),
  version: count.nullable(),
  verifyJwt: z.boolean().nullable(),
});
const inputShape = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_nonoverlapping_function_error_observations"),
  window: z.strictObject({ startAt: epochSeconds, endAt: epochSeconds }),
  api: apiObservation,
  statistics: z.strictObject({ state: sourceState, records: z.array(statisticObservation).max(8) }),
  inventory: z.strictObject({ state: sourceState, records: z.array(inventoryObservation).max(8) }),
};

export const FunctionErrorEvidenceInput = z.strictObject(inputShape).superRefine((s, ctx) => {
  if (s.window.startAt > s.window.endAt) {
    ctx.addIssue({ code: "custom", path: ["window"], message: "Window endpoints must be ordered" });
  }
  const apiCounts = [s.api.totalRequests, s.api.success2xx, s.api.client4xx, s.api.server5xx];
  if (s.api.state === "unavailable" && apiCounts.some(n => n !== null)) {
    ctx.addIssue({ code: "custom", path: ["api"], message: "Unavailable API observations must retain unknown counts" });
  }
  const knownClasses = [s.api.success2xx, s.api.client4xx, s.api.server5xx].reduce<number>((sum, n) => sum + (n ?? 0), 0);
  if (s.api.totalRequests !== null && knownClasses > s.api.totalRequests) {
    ctx.addIssue({ code: "custom", path: ["api"], message: "Known disjoint status counts cannot exceed the supplied API total" });
  }
  for (const family of ["statistics", "inventory"] as const) {
    const source = s[family];
    if (source.state === "unavailable" && source.records.length !== 0) {
      ctx.addIssue({ code: "custom", path: [family, "records"], message: "Unavailable source cannot carry observations" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [family, "records"], message: "Duplicate function alias in source" });
    }
  }
  s.statistics.records.forEach((r, i) => {
    if (r.executions !== null && r.errors !== null && r.errors > r.executions) {
      ctx.addIssue({ code: "custom", path: ["statistics", "records", i], message: "Known function errors cannot exceed known executions" });
    }
  });
});
type Input = z.infer<typeof FunctionErrorEvidenceInput>;

const index = z.number().int().min(0).max(7);
const percent = z.number().min(0).max(100).nullable();
const statisticResult = statisticObservation.extend({
  countState: z.enum(["comparable", "zero_executions", "unknown"]),
  errorSharePercent: percent,
  inventoryIndex: index.nullable(),
  inventoryResolution: z.enum(["matched", "not_supplied", "source_unavailable"]),
});
const inventoryResult = inventoryObservation.extend({ statisticsIndex: index.nullable() });
const rowCount = z.number().int().min(0).max(8);
const totalCount = z.number().int().min(0).max(8_000_000_000);
const findingsShape = z.strictObject({
  ...inputShape,
  api: apiObservation.extend({
    errorCount: z.number().int().min(0).max(2_000_000_000).nullable(),
    errorSharePercent: percent,
    otherCount: count.nullable(),
  }),
  statistics: z.strictObject({ state: sourceState, records: z.array(statisticResult).max(8) }),
  inventory: z.strictObject({ state: sourceState, records: z.array(inventoryResult).max(8) }),
  summary: z.strictObject({
    statistics: rowCount,
    knownCountPairs: rowCount,
    unknownCountPairs: rowCount,
    rateComparableFunctions: rowCount,
    zeroExecutionFunctions: rowCount,
    knownExecutions: totalCount,
    knownErrors: totalCount,
    matchedFunctions: rowCount,
    unmatchedFunctions: rowCount,
    inventoryRows: rowCount,
    unusedInventoryRows: rowCount,
  }),
  functionErrorSharePercent: percent,
  countCoverage: z.number().min(0).max(1).nullable(),
  dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;

function derive(s: Input): Findings {
  const selectedStatistics = [...s.statistics.records].sort((a, b) => compare(a.alias, b.alias));
  const selectedInventory = [...s.inventory.records].sort((a, b) => compare(a.alias, b.alias));
  const statistics: z.infer<typeof statisticResult>[] = selectedStatistics.map(r => {
    const knownCounts = r.executions !== null && r.errors !== null;
    const countState = !knownCounts ? "unknown" : r.executions === 0 ? "zero_executions" : "comparable";
    const inventoryIndex = selectedInventory.findIndex(item => item.alias === r.alias);
    return {
      ...r,
      countState,
      errorSharePercent: countState === "comparable" ? pct(r.errors!, r.executions!) : null,
      inventoryIndex: inventoryIndex < 0 ? null : inventoryIndex,
      inventoryResolution: inventoryIndex >= 0 ? "matched"
        : s.inventory.state === "unavailable" ? "source_unavailable" : "not_supplied",
    };
  });
  const inventory = selectedInventory.map(r => {
    const statisticsIndex = selectedStatistics.findIndex(item => item.alias === r.alias);
    return { ...r, statisticsIndex: statisticsIndex < 0 ? null : statisticsIndex };
  });
  const known = statistics.filter(r => r.countState !== "unknown");
  const knownExecutions = known.reduce((sum, r) => sum + r.executions!, 0);
  const knownErrors = known.reduce((sum, r) => sum + r.errors!, 0);
  const matchedFunctions = statistics.filter(r => r.inventoryResolution === "matched").length;
  const summary = {
    statistics: statistics.length,
    knownCountPairs: known.length,
    unknownCountPairs: statistics.length - known.length,
    rateComparableFunctions: statistics.filter(r => r.countState === "comparable").length,
    zeroExecutionFunctions: statistics.filter(r => r.countState === "zero_executions").length,
    knownExecutions, knownErrors,
    matchedFunctions,
    unmatchedFunctions: statistics.length - matchedFunctions,
    inventoryRows: inventory.length,
    unusedInventoryRows: inventory.filter(r => r.statisticsIndex === null).length,
  };
  const errorCount = s.api.client4xx !== null && s.api.server5xx !== null ? s.api.client4xx + s.api.server5xx : null;
  const allApiCountsKnown = s.api.totalRequests !== null && s.api.success2xx !== null && s.api.client4xx !== null && s.api.server5xx !== null;
  const api = {
    ...s.api,
    errorCount,
    errorSharePercent: s.api.totalRequests !== null && s.api.totalRequests > 0 && errorCount !== null
      ? pct(errorCount, s.api.totalRequests) : null,
    otherCount: allApiCountsKnown ? s.api.totalRequests! - s.api.success2xx! - s.api.client4xx! - s.api.server5xx! : null,
  };
  const complete = s.api.state === "complete" && allApiCountsKnown
    && s.statistics.state === "complete" && known.length === statistics.length
    && statistics.every(r => r.avgDurationMs !== null && r.p99DurationMs !== null && r.inventoryResolution === "matched")
    && s.inventory.state === "complete" && inventory.every(r => r.reportedStatus !== "unknown" && r.version !== null && r.verifyJwt !== null);
  const unavailable = s.api.state === "unavailable" && s.statistics.state === "unavailable" && s.inventory.state === "unavailable";
  return {
    ...s, api,
    statistics: { state: s.statistics.state, records: statistics },
    inventory: { state: s.inventory.state, records: inventory },
    summary,
    functionErrorSharePercent: knownExecutions > 0 ? pct(knownErrors, knownExecutions) : null,
    countCoverage: statistics.length === 0 ? null : known.length / statistics.length,
    dataQuality: unavailable ? "unavailable" : complete ? "complete" : "partial",
  };
}

export const FunctionErrorEvidenceFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = FunctionErrorEvidenceInput.safeParse({
    scopeAlias: f.scopeAlias, capturedAt: f.capturedAt, basis: f.basis, window: f.window,
    api: { state: f.api.state, totalRequests: f.api.totalRequests, success2xx: f.api.success2xx, client4xx: f.api.client4xx, server5xx: f.api.server5xx },
    statistics: {
      state: f.statistics.state,
      records: f.statistics.records.map(({ alias, executions, errors, avgDurationMs, p99DurationMs }) => ({ alias, executions, errors, avgDurationMs, p99DurationMs })),
    },
    inventory: {
      state: f.inventory.state,
      records: f.inventory.records.map(({ alias, reportedStatus, version, verifyJwt }) => ({ alias, reportedStatus, version, verifyJwt })),
    },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations, exact count arithmetic and both directions of the supplied alias join" });
  }
});

export function assessFunctionErrorEvidence(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = FunctionErrorEvidenceInput.parse(raw);
  const findings = FunctionErrorEvidenceFindings.parse(derive(s));
  if (findings.functionErrorSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.countCoverage!;
  const partial = findings.dataQuality !== "complete";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied nonoverlapping function counts with independent API and inventory observations" },
    decision: {
      verdict: partial ? "partial_function_error_observations" : "observed_function_error_share",
      headline: findings.summary.knownErrors + " errors / " + findings.summary.knownExecutions + " executions in supplied functions with known count pairs.",
      score: findings.functionErrorSharePercent,
      score_semantics: "Known errors / known executions in supplied function rows with both counts known (%). A weighted observed-subset proportion, not service health, incident probability or API error rate.",
      confidence: coverage,
      counts: findings.summary,
      rationale: [
        "Only rows with both execution and error counts known enter the aggregate. Known 0/0 rows count toward observation coverage but do not create a rate denominator.",
        "Statistics and inventory join only by exact supplied function alias. Missing inventory remains not supplied or source unavailable, never confirmed absence.",
        "API status counts, durations, reported status, version and JWT configuration remain independent context. Confidence is known count pairs / supplied statistic rows, not traffic coverage or correctness.",
      ],
    },
    sources: [
      { source: "supplied_api_counts", status: s.api.state === "complete" && findings.api.otherCount !== null ? "ok" : "degraded", records: s.api.state === "unavailable" ? 0 : 1 },
      { source: "supplied_function_statistics", status: s.statistics.state === "complete" && findings.summary.unknownCountPairs === 0 && s.statistics.records.every(r => r.avgDurationMs !== null && r.p99DurationMs !== null) ? "ok" : "degraded", records: s.statistics.records.length },
      { source: "supplied_function_inventory", status: s.inventory.state === "complete" && findings.summary.unmatchedFunctions === 0 && s.inventory.records.every(r => r.reportedStatus !== "unknown" && r.version !== null && r.verifyJwt !== null) ? "ok" : "degraded", records: s.inventory.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_function_error_observations", code: "partial_data",
      reason: "Incomplete sources, unknown counts or metadata, or unmatched supplied inventory remain explicit.",
      impact: "The observed function error share covers only the known count pairs. API and inventory context never supplies a missing function count.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Supplied count arithmetic and exact-alias association only. No incident onset, root cause, actual function health, security effectiveness, impact cost or remediation eligibility is established.",
    skillPath: "packages/supabase/src/tools/tl_incident_triage/MIGRATION.md",
    rules: [
      "Supply at most 8 nonoverlapping aggregate function rows and 8 inventory observations for one declared scope and window. Each function alias occurs at most once in each source.",
      "The caller defines the window, scope, normalized counts and source completeness. This analyzer does not verify collection provenance, sampling or omitted functions.",
      "API request counts and function execution counts have separate denominators; they are never added, reconciled or substituted for one another.",
      "All accepted observations and forward/reverse join witnesses survive scored and complete unscored findings. Unknown is not zero; a complete missing inventory row is not proof of absence.",
      "No raw logs, resource identifiers, credentials, cross-system collection, file access, persistence, live requests or operational changes are performed.",
    ],
    findings,
  }, now);
}
