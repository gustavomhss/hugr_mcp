// Bounded supplied authorization observations, partitioned without currency conversion.
// No provider collection, spend/anomaly conclusion or historical request inference.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "stripe_authorization_cohort_snapshot";
const currency = z.string().regex(/^[a-z]{3}$/);
const amount = z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000);
const window = z.strictObject({ startAt: epochSeconds, endAt: epochSeconds });
const authorization = z.strictObject({
  alias: observationId,
  createdAt: epochSeconds.nullable(),
  approved: z.boolean().nullable(),
  currency: currency.nullable(),
  merchantCategoryAlias: observationId.nullable(),
  amountMinorUnits: amount.nullable(),
});
const context = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_authorization_cohort"),
  window,
  authorizationsState: sourceState,
};

export const AuthorizationCohortInput = z.strictObject({
  ...context,
  authorizations: z.array(authorization).max(12),
}).superRefine((s, ctx) => {
  if (s.window.startAt > s.window.endAt) {
    ctx.addIssue({ code: "custom", path: ["window"], message: "The inclusive window must start no later than it ends" });
  }
  if (s.authorizationsState === "unavailable" && s.authorizations.length > 0) {
    ctx.addIssue({ code: "custom", path: ["authorizations"], message: "An unavailable authorization selection must be empty" });
  }
  if (new Set(s.authorizations.map(r => r.alias)).size !== s.authorizations.length) {
    ctx.addIssue({ code: "custom", path: ["authorizations"], message: "Authorization aliases must be unique within the supplied selection" });
  }
});
type Input = z.infer<typeof AuthorizationCohortInput>;
type Authorization = z.infer<typeof authorization>;
const count = z.number().int().min(0).max(12);
const index = z.number().int().min(0).max(11);
const indexes = z.array(index).max(12);
const windowPosition = z.enum(["in_window", "before_window", "after_window", "unknown"]);
const approvalClass = z.enum(["approved", "declined", "unknown"]);
const comparison = z.enum(["approved", "declined", "unknown", "not_applicable"]);
const comparisonReason = z.enum(["known_in_window_approval", "unknown_created_at", "outside_window", "unknown_approval"]);
const dataQuality = z.enum(["complete", "partial", "unavailable"]);
const group = z.strictObject({
  currency,
  merchantCategoryAlias: observationId,
  authorizationIndexes: indexes,
  total: count,
  approved: count,
  declined: count,
  unknownApproval: count,
  knownAmountCount: count,
  unknownAmountCount: count,
  amountMinorUnitsSum: z.number().int().min(-12_000_000_000_000).max(12_000_000_000_000).nullable(),
});
type Group = z.infer<typeof group>;
type RowEvidence = {
  windowPosition: z.infer<typeof windowPosition>;
  approvalClass: z.infer<typeof approvalClass>;
  comparison: z.infer<typeof comparison>;
  comparisonReason: z.infer<typeof comparisonReason>;
};

function classify(row: Authorization, selectedWindow: Input["window"]): RowEvidence {
  const position: RowEvidence["windowPosition"] = row.createdAt === null ? "unknown"
    : row.createdAt < selectedWindow.startAt ? "before_window"
    : row.createdAt > selectedWindow.endAt ? "after_window" : "in_window";
  const approval: RowEvidence["approvalClass"] = row.approved === null ? "unknown" : row.approved ? "approved" : "declined";
  const compared: RowEvidence["comparison"] = position === "unknown" ? "unknown"
    : position !== "in_window" ? "not_applicable" : approval;
  const reason: RowEvidence["comparisonReason"] = position === "unknown" ? "unknown_created_at"
    : position !== "in_window" ? "outside_window"
    : approval === "unknown" ? "unknown_approval" : "known_in_window_approval";
  return { windowPosition: position, approvalClass: approval, comparison: compared, comparisonReason: reason };
}

const unknownMetadata = (r: Authorization) => r.createdAt === null || r.approved === null
  || r.currency === null || r.merchantCategoryAlias === null || r.amountMinorUnits === null;
const cohortKey = (currencyCode: string, category: string) => JSON.stringify([currencyCode, category]);

function derive(s: Input) {
  const authorizations = s.authorizations.map(r => ({ ...r, ...classify(r, s.window), groupIndex: null as number | null }))
    .sort((a, b) => compare(a.alias, b.alias));
  const byKey = new Map<string, Group>();
  authorizations.forEach((r, i) => {
    // Known categories or currencies never substitute for a missing time/key.
    if (r.windowPosition !== "in_window" || r.currency === null || r.merchantCategoryAlias === null) return;
    const key = cohortKey(r.currency, r.merchantCategoryAlias);
    const g = byKey.get(key) ?? {
      currency: r.currency, merchantCategoryAlias: r.merchantCategoryAlias,
      authorizationIndexes: [], total: 0, approved: 0, declined: 0, unknownApproval: 0,
      knownAmountCount: 0, unknownAmountCount: 0, amountMinorUnitsSum: null,
    };
    g.authorizationIndexes.push(i);
    g.total += 1;
    if (r.approved === null) g.unknownApproval += 1;
    else if (r.approved) g.approved += 1;
    else g.declined += 1;
    if (r.amountMinorUnits === null) g.unknownAmountCount += 1;
    else {
      g.knownAmountCount += 1;
      g.amountMinorUnitsSum = (g.amountMinorUnitsSum ?? 0) + r.amountMinorUnits;
    }
    byKey.set(key, g);
  });
  const groups = [...byKey.values()].sort((a, b) => compare(a.currency, b.currency)
    || compare(a.merchantCategoryAlias, b.merchantCategoryAlias));
  groups.forEach((g, groupIndex) => {
    g.authorizationIndexes.forEach(i => { authorizations[i]!.groupIndex = groupIndex; });
  });
  const ungroupedAuthorizationIndexes = authorizations.flatMap((r, i) => r.groupIndex === null ? [i] : []);
  const inWindowRows = authorizations.filter(r => r.windowPosition === "in_window").length;
  const outsideWindowRows = authorizations.filter(r => r.comparison === "not_applicable").length;
  const unknownWindowRows = authorizations.filter(r => r.windowPosition === "unknown").length;
  const approvedRows = authorizations.filter(r => r.comparison === "approved").length;
  const declinedRows = authorizations.filter(r => r.comparison === "declined").length;
  const comparableRows = approvedRows + declinedRows;
  const eligibleRows = authorizations.length - outsideWindowRows;
  const quality: z.infer<typeof dataQuality> = s.authorizationsState === "unavailable" ? "unavailable"
    : s.authorizationsState === "partial" || s.authorizations.some(unknownMetadata) ? "partial" : "complete";
  return {
    ...s, authorizations, groups, ungroupedAuthorizationIndexes,
    summary: {
      totalRows: authorizations.length, inWindowRows, outsideWindowRows, unknownWindowRows,
      eligibleRows, comparableRows, approvedRows, declinedRows,
      unknownApprovalRows: authorizations.filter(r => r.windowPosition === "in_window" && r.approved === null).length,
      groupedRows: authorizations.length - ungroupedAuthorizationIndexes.length,
      ungroupedRows: ungroupedAuthorizationIndexes.length, groupCount: groups.length,
      declinedSharePct: comparableRows > 0 ? pct(declinedRows, comparableRows) : null,
      comparisonCoverage: eligibleRows > 0 ? comparableRows / eligibleRows : null,
    },
    dataQuality: quality,
  };
}

export const AuthorizationCohortFindings = z.strictObject({
  ...context,
  authorizations: z.array(authorization.extend({
    windowPosition, approvalClass, comparison, comparisonReason, groupIndex: index.nullable(),
  })).max(12),
  groups: z.array(group).max(12),
  ungroupedAuthorizationIndexes: indexes,
  summary: z.strictObject({
    totalRows: count, inWindowRows: count, outsideWindowRows: count, unknownWindowRows: count,
    eligibleRows: count, comparableRows: count, approvedRows: count, declinedRows: count,
    unknownApprovalRows: count, groupedRows: count, ungroupedRows: count, groupCount: count,
    declinedSharePct: z.number().min(0).max(100).nullable(),
    comparisonCoverage: z.number().min(0).max(1).nullable(),
  }),
  dataQuality,
}).superRefine((f, ctx) => {
  const { authorizations, groups: _groups, ungroupedAuthorizationIndexes: _ungrouped,
    summary: _summary, dataQuality: _quality, ...base } = f;
  const parsed = AuthorizationCohortInput.safeParse({
    ...base,
    authorizations: authorizations.map(({ windowPosition: _position, approvalClass: _approval,
      comparison: _comparison, comparisonReason: _reason, groupIndex: _group, ...r }) => r),
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent supplied observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const key of ["authorizations", "groups", "ungroupedAuthorizationIndexes", "summary", "dataQuality"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) {
      ctx.addIssue({ code: "custom", path: [key], message: "Derived evidence must match retained observations" });
    }
  }
});
type Findings = z.infer<typeof AuthorizationCohortFindings>;

export function assessAuthorizationCohort(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = AuthorizationCohortInput.parse(raw);
  const findings = AuthorizationCohortFindings.parse(derive(s));
  if (findings.summary.declinedSharePct === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const { declinedSharePct, comparisonCoverage, ...counts } = findings.summary;
  const confidence = comparisonCoverage!;
  const partial = findings.dataQuality !== "complete";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, window_start: s.window.startAt,
      window_end: s.window.endAt, source: "supplied authorization cohort observations" },
    decision: {
      verdict: partial ? "partial_authorization_cohorts" : "observed_authorization_cohorts",
      headline: counts.declinedRows + " / " + counts.comparableRows
        + " comparable supplied authorizations in the inclusive window record approved=false.",
      score: declinedSharePct,
      score_semantics: "Declared approved=false / known true-or-false approval among supplied in-window authorization observations (%). Not fraud, financial loss, spend, settlement, a historical attempt result or population decline probability.",
      confidence, counts,
      rationale: [
        "Confidence is comparable in-window approvals / (all supplied rows minus known outside-window rows). Unknown timestamps remain eligible but unresolved; independently known approval metadata is retained.",
        "Groups require known in-window timestamps, exact currency labels and exact category aliases. Unknown keys remain individually visible without becoming a shared synthetic cohort.",
        "Each group sums only known signed amount observations within that exact currency/category pair, independent of approval. Null means no known amount; zero remains a known sum. No cross-currency total or currency conversion is produced.",
      ],
    },
    sources: [{ source: "supplied_authorization_selection", status: partial ? "degraded" : "ok", records: s.authorizations.length }],
    degraded: partial ? [{
      source: s.basis, code: "partial_data",
      reason: "The declared source is partial or at least one supplied timestamp, approval, currency, category or amount is unknown, including on excluded rows.",
      impact: "The score describes known approvals among supplied in-window rows only. Incomplete metadata and selection do not establish an account-wide rate or financial outcome.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Descriptive authorization observations only; no spend spike, fraud, cause, authorization attempt finality, card ranking, financial exposure, realized spending, settlement or loss is established.",
    skillPath: "packages/stripe/src/tools/tl_authorization_pattern_analysis/MIGRATION.md",
    rules: [
      "Supply at most 12 distinct authorization aliases and an explicit inclusive time window. Complete, partial and unavailable describe only this caller-selected observation set, not verified provider paging, provenance or account history.",
      "Aliases and lowercase three-letter currency labels are normalized observations. Alias syntax does not prove redaction, and label syntax does not certify a current currency code, exponent or provider enum.",
      "A row's declared current approval is independent of createdAt, merchant category, amount and source completeness. False is a known observation; null is unknown. No request-history or final-decline reason is inferred.",
      "Retain all rows, signed integers, unknown fields, source states, groups and reverse indexes, including full unscored findings. No top-k trimming or global amount aggregation is permitted.",
      "Amount values are supplied minor-unit integers, not necessarily captured or spent amounts. No division by 100, USD assumption, exchange rate, economic interpretation, threshold or remediation recommendation is applied.",
      "No provider request, credential lookup, file read, account discovery, persistence, payment, retry, card action or remediation is performed.",
    ], findings,
  }, now);
}
