import { describe, it, expect } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, AuthorizationCohortInput, AuthorizationCohortFindings, assessAuthorizationCohort } from "./snapshot.js";

type Input = z.infer<typeof AuthorizationCohortInput>;
type Row = Input["authorizations"][number];
const now = () => new Date("2026-01-01T00:00:00Z");
const context = (): Omit<Input, "authorizations"> => ({
  scopeAlias: "sample", capturedAt: 250, basis: "supplied_authorization_cohort",
  window: { startAt: 100, endAt: 200 }, authorizationsState: "complete",
});
const row = (patch: Partial<Row> = {}): Row => ({
  alias: "a", createdAt: 100, approved: true, currency: "usd", merchantCategoryAlias: "food", amountMinorUnits: 100, ...patch,
});
const single = (): Input => ({ ...context(), authorizations: [row()] });
const mixed = (): Input => ({ ...context(), authorizations: [
  row({ alias: "f", createdAt: null, approved: false, currency: "brl", merchantCategoryAlias: null, amountMinorUnits: -200 }),
  row({ alias: "e", createdAt: 201, currency: "jpy", merchantCategoryAlias: "travel", amountMinorUnits: null }),
  row({ alias: "d", createdAt: 99, approved: false, amountMinorUnits: 500 }),
  row({ alias: "c", createdAt: 200, approved: null, amountMinorUnits: -150 }),
  row({ alias: "b", createdAt: 150, approved: false, currency: "eur", amountMinorUnits: 0 }),
  row(),
] });
// Hand-calculated oracle: no analyzer output is used to build expected findings.
const expectedMixed = () => ({ ...context(), authorizations: [
  { ...row(), windowPosition: "in_window", approvalClass: "approved", comparison: "approved", comparisonReason: "known_in_window_approval", groupIndex: 1 },
  { ...row({ alias: "b", createdAt: 150, approved: false, currency: "eur", amountMinorUnits: 0 }), windowPosition: "in_window", approvalClass: "declined", comparison: "declined", comparisonReason: "known_in_window_approval", groupIndex: 0 },
  { ...row({ alias: "c", createdAt: 200, approved: null, amountMinorUnits: -150 }), windowPosition: "in_window", approvalClass: "unknown", comparison: "unknown", comparisonReason: "unknown_approval", groupIndex: 1 },
  { ...row({ alias: "d", createdAt: 99, approved: false, amountMinorUnits: 500 }), windowPosition: "before_window", approvalClass: "declined", comparison: "not_applicable", comparisonReason: "outside_window", groupIndex: null },
  { ...row({ alias: "e", createdAt: 201, currency: "jpy", merchantCategoryAlias: "travel", amountMinorUnits: null }), windowPosition: "after_window", approvalClass: "approved", comparison: "not_applicable", comparisonReason: "outside_window", groupIndex: null },
  { ...row({ alias: "f", createdAt: null, approved: false, currency: "brl", merchantCategoryAlias: null, amountMinorUnits: -200 }), windowPosition: "unknown", approvalClass: "declined", comparison: "unknown", comparisonReason: "unknown_created_at", groupIndex: null },
], groups: [
  { currency: "eur", merchantCategoryAlias: "food", authorizationIndexes: [1], total: 1, approved: 0, declined: 1, unknownApproval: 0, knownAmountCount: 1, unknownAmountCount: 0, amountMinorUnitsSum: 0 },
  { currency: "usd", merchantCategoryAlias: "food", authorizationIndexes: [0, 2], total: 2, approved: 1, declined: 0, unknownApproval: 1, knownAmountCount: 2, unknownAmountCount: 0, amountMinorUnitsSum: -50 },
], ungroupedAuthorizationIndexes: [3, 4, 5], summary: {
  totalRows: 6, inWindowRows: 3, outsideWindowRows: 2, unknownWindowRows: 1, eligibleRows: 4,
  comparableRows: 2, approvedRows: 1, declinedRows: 1, unknownApprovalRows: 1,
  groupedRows: 3, ungroupedRows: 3, groupCount: 2, declinedSharePct: 50, comparisonCoverage: 0.5,
}, dataQuality: "partial" });
const unscoredInput = (): Input => ({ ...context(), authorizationsState: "partial", authorizations: [
  row({ approved: null, amountMinorUnits: 0 }),
  row({ alias: "b", createdAt: 150, approved: null, amountMinorUnits: null }),
  row({ alias: "c", createdAt: null, currency: "eur", merchantCategoryAlias: null, amountMinorUnits: -100 }),
  row({ alias: "d", createdAt: 99, approved: false, currency: "jpy", merchantCategoryAlias: "travel", amountMinorUnits: 10 }),
  row({ alias: "e", createdAt: 201, amountMinorUnits: 5 }),
] });
const expectedUnscored = () => ({ ...context(), authorizationsState: "partial", authorizations: [
  { ...row({ approved: null, amountMinorUnits: 0 }), windowPosition: "in_window", approvalClass: "unknown", comparison: "unknown", comparisonReason: "unknown_approval", groupIndex: 0 },
  { ...row({ alias: "b", createdAt: 150, approved: null, amountMinorUnits: null }), windowPosition: "in_window", approvalClass: "unknown", comparison: "unknown", comparisonReason: "unknown_approval", groupIndex: 0 },
  { ...row({ alias: "c", createdAt: null, currency: "eur", merchantCategoryAlias: null, amountMinorUnits: -100 }), windowPosition: "unknown", approvalClass: "approved", comparison: "unknown", comparisonReason: "unknown_created_at", groupIndex: null },
  { ...row({ alias: "d", createdAt: 99, approved: false, currency: "jpy", merchantCategoryAlias: "travel", amountMinorUnits: 10 }), windowPosition: "before_window", approvalClass: "declined", comparison: "not_applicable", comparisonReason: "outside_window", groupIndex: null },
  { ...row({ alias: "e", createdAt: 201, amountMinorUnits: 5 }), windowPosition: "after_window", approvalClass: "approved", comparison: "not_applicable", comparisonReason: "outside_window", groupIndex: null },
], groups: [
  { currency: "usd", merchantCategoryAlias: "food", authorizationIndexes: [0, 1], total: 2, approved: 0, declined: 0, unknownApproval: 2, knownAmountCount: 1, unknownAmountCount: 1, amountMinorUnitsSum: 0 },
], ungroupedAuthorizationIndexes: [2, 3, 4], summary: {
  totalRows: 5, inWindowRows: 2, outsideWindowRows: 2, unknownWindowRows: 1, eligibleRows: 3,
  comparableRows: 0, approvedRows: 0, declinedRows: 0, unknownApprovalRows: 2,
  groupedRows: 2, ungroupedRows: 3, groupCount: 1, declinedSharePct: null, comparisonCoverage: 0,
}, dataQuality: "partial" });

function scored(raw: unknown = single()) {
  const result = assessAuthorizationCohort(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected comparable supplied authorizations");
  const prepared = prepareQualifiedEnvelope(TOOL, result.envelope, AuthorizationCohortFindings);
  if (!prepared.ok) throw Error(prepared.reason);
  expect(prepared.envelope).toEqual(result.envelope);
  return result.envelope;
}
function findings(raw: unknown) {
  const result = assessAuthorizationCohort(raw, now);
  return result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
}

describe(TOOL, () => {
  it("matches complete hand-calculated mixed findings with separate currencies and independent approval evidence", () => {
    const e = scored(mixed());
    expect(e.findings).toEqual(expectedMixed());
    expect(e.decision).toMatchObject({ score: 50, confidence: 0.5, verdict: "partial_authorization_cohorts" });
    expect(e.join.sources).toEqual([{ source: "supplied_authorization_selection", status: "degraded", records: 6 }]);
    expect(e.next_actions).toEqual([]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.estimated_cost_usd).toBe(null);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it("retains complete independent amount/group/outside evidence when no approval comparison is scored", () => {
    const r = assessAuthorizationCohort(unscoredInput(), now);
    expect(r).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: expectedUnscored() });
    expect(AuthorizationCohortFindings.safeParse(expectedUnscored()).success).toBe(true);
  });

  it("separates exact currency/category pairs without a cross-currency total or amount ranking", () => {
    const input = { ...context(), authorizations: [
      row({ alias: "d", currency: "usd", merchantCategoryAlias: "z", amountMinorUnits: 1 }),
      row({ alias: "c", currency: "eur", merchantCategoryAlias: "z", amountMinorUnits: 500 }),
      row({ alias: "b", currency: "usd", merchantCategoryAlias: "a", amountMinorUnits: 1000 }),
      row({ alias: "a", currency: "eur", merchantCategoryAlias: "a", amountMinorUnits: 0 }),
    ] };
    const f = scored(input).findings;
    expect(f.groups.map(g => [g.currency, g.merchantCategoryAlias, g.authorizationIndexes, g.amountMinorUnitsSum])).toEqual([
      ["eur", "a", [0], 0], ["eur", "z", [2], 500], ["usd", "a", [1], 1000], ["usd", "z", [3], 1],
    ]);
    expect(f.authorizations.map(r => r.groupIndex)).toEqual([0, 2, 1, 3]);
    expect(f.summary).not.toHaveProperty("amountMinorUnitsSum");
  });

  it("retains unknown keys individually instead of merging them into an invented cohort", () => {
    const e = scored({ ...context(), authorizations: [row({ currency: null }), row({ alias: "b", currency: null }),
      row({ alias: "c", merchantCategoryAlias: null }), row({ alias: "d", currency: null, merchantCategoryAlias: null })] });
    expect(e.findings.groups).toEqual([]);
    expect(e.findings.ungroupedAuthorizationIndexes).toEqual([0, 1, 2, 3]);
    expect(e.findings.authorizations.every(r => r.groupIndex === null)).toBe(true);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_authorization_cohorts" });
  });

  it("distinguishes a null amount sum from a known zero, including signed cancellation", () => {
    const e = scored({ ...context(), authorizations: [
      row({ amountMinorUnits: null }), row({ alias: "b", amountMinorUnits: null }),
      row({ alias: "c", currency: "eur", amountMinorUnits: 0 }),
      row({ alias: "d", currency: "jpy", amountMinorUnits: -500 }),
      row({ alias: "e", currency: "jpy", approved: false, amountMinorUnits: 500 }),
    ] });
    expect(e.findings.groups).toEqual([
      { currency: "eur", merchantCategoryAlias: "food", authorizationIndexes: [2], total: 1, approved: 1, declined: 0, unknownApproval: 0, knownAmountCount: 1, unknownAmountCount: 0, amountMinorUnitsSum: 0 },
      { currency: "jpy", merchantCategoryAlias: "food", authorizationIndexes: [3, 4], total: 2, approved: 1, declined: 1, unknownApproval: 0, knownAmountCount: 2, unknownAmountCount: 0, amountMinorUnitsSum: 0 },
      { currency: "usd", merchantCategoryAlias: "food", authorizationIndexes: [0, 1], total: 2, approved: 2, declined: 0, unknownApproval: 0, knownAmountCount: 0, unknownAmountCount: 2, amountMinorUnitsSum: null },
    ]);
    expect(e.decision).toMatchObject({ score: 20, confidence: 1 });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("does not filter known negative or zero amounts by approval", () => {
    const f = findings({ ...context(), authorizations: [row({ approved: false, amountMinorUnits: -100 }),
      row({ alias: "b", approved: null, amountMinorUnits: 0 })] });
    expect(f.groups[0]).toMatchObject({ approved: 0, declined: 1, unknownApproval: 1, knownAmountCount: 2, amountMinorUnitsSum: -100 });
    expect(f.summary).toMatchObject({ comparableRows: 1, declinedSharePct: 100, comparisonCoverage: 0.5 });
  });

  it("includes both inclusive boundaries and supports a zero-width window", () => {
    const f = scored({ ...context(), window: { startAt: 100, endAt: 100 }, authorizations: [
      row({ alias: "a", createdAt: 99 }), row({ alias: "b", createdAt: 100, approved: false }), row({ alias: "c", createdAt: 101 }),
    ] }).findings;
    expect(f.authorizations.map(r => [r.windowPosition, r.comparison])).toEqual([
      ["before_window", "not_applicable"], ["in_window", "declined"], ["after_window", "not_applicable"],
    ]);
    expect(f.summary).toMatchObject({ inWindowRows: 1, outsideWindowRows: 2, eligibleRows: 1, comparableRows: 1, declinedSharePct: 100, comparisonCoverage: 1 });
  });

  it("keeps known approval and amount with unknown time but excludes it from both score and groups", () => {
    const r = assessAuthorizationCohort({ ...single(), authorizations: [row({ createdAt: null, approved: false, amountMinorUnits: -1 })] }, now);
    expect(r).toMatchObject({ kind: "not_scored", findings: {
      authorizations: [{ approved: false, amountMinorUnits: -1, approvalClass: "declined", windowPosition: "unknown", comparison: "unknown", comparisonReason: "unknown_created_at", groupIndex: null }],
      groups: [], ungroupedAuthorizationIndexes: [0], summary: { totalRows: 1, unknownWindowRows: 1, eligibleRows: 1, comparableRows: 0, declinedRows: 0, declinedSharePct: null, comparisonCoverage: 0 },
    } });
  });

  it("excludes known outside rows from coverage while retaining their independent unknown metadata", () => {
    const e = scored({ ...context(), authorizations: [row(), row({ alias: "b", createdAt: 99, approved: null }),
      row({ alias: "c", createdAt: 201, currency: null, merchantCategoryAlias: null, amountMinorUnits: null })] });
    expect(e.findings.authorizations[1]).toMatchObject({ approvalClass: "unknown", comparison: "not_applicable", comparisonReason: "outside_window" });
    expect(e.findings.summary).toMatchObject({ totalRows: 3, inWindowRows: 1, outsideWindowRows: 2, eligibleRows: 1, comparableRows: 1, unknownApprovalRows: 0, comparisonCoverage: 1 });
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("uses a null coverage denominator when every row is known outside, without inventing a score", () => {
    const r = assessAuthorizationCohort({ ...context(), authorizations: [row({ createdAt: 99 }), row({ alias: "b", createdAt: 201, approved: false })] }, now);
    expect(r).toMatchObject({ kind: "not_scored", findings: { summary: { eligibleRows: 0, comparableRows: 0, comparisonCoverage: null, declinedSharePct: null }, dataQuality: "complete", groups: [], ungroupedAuthorizationIndexes: [0, 1] } });
  });

  it("does not let partial selection erase known approvals or claim a complete population", () => {
    const e = scored({ ...single(), authorizationsState: "partial", authorizations: [row({ approved: false })] });
    expect(e.findings).toMatchObject({ authorizationsState: "partial", dataQuality: "partial", summary: { declinedSharePct: 100, comparisonCoverage: 1 } });
    expect(e.decision.verdict).toBe("partial_authorization_cohorts");
  });

  it.each(["complete", "partial", "unavailable"] as const)("retains %s empty as distinct valid unscored evidence", state => {
    const r = assessAuthorizationCohort({ ...context(), authorizationsState: state, authorizations: [] }, now);
    expect(r).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      ...context(), authorizationsState: state, authorizations: [], groups: [], ungroupedAuthorizationIndexes: [],
      summary: { totalRows: 0, inWindowRows: 0, outsideWindowRows: 0, unknownWindowRows: 0, eligibleRows: 0,
        comparableRows: 0, approvedRows: 0, declinedRows: 0, unknownApprovalRows: 0, groupedRows: 0,
        ungroupedRows: 0, groupCount: 0, declinedSharePct: null, comparisonCoverage: null }, dataQuality: state,
    } });
  });

  it("reports rounded percentage separately from exact comparison coverage", () => {
    const e = scored({ ...context(), authorizations: [row({ approved: false }), row({ alias: "b" }),
      row({ alias: "c" }), row({ alias: "d", createdAt: null }), row({ alias: "e", approved: null })] });
    expect(e.decision).toMatchObject({ score: 33.33, confidence: 3 / 5 });
    expect(e.findings.summary).toMatchObject({ declinedSharePct: 33.33, comparisonCoverage: 3 / 5 });
  });

  it("preserves extreme signed integers without conversion or coupling capture time to the window", () => {
    const e = scored({ ...context(), capturedAt: 1, window: { startAt: 1, endAt: 4_102_444_800 },
      authorizations: [row({ createdAt: 1, amountMinorUnits: -1_000_000_000_000 }),
        row({ alias: "b", createdAt: 4_102_444_800, amountMinorUnits: 1_000_000_000_000 })] });
    expect(e.findings.authorizations.map(r => r.amountMinorUnits)).toEqual([-1_000_000_000_000, 1_000_000_000_000]);
    expect(e.findings.groups[0]?.amountMinorUnitsSum).toBe(0);
    expect(e.findings.dataQuality).toBe("complete");
  });

  it("rejects unavailable rows, duplicates, invalid windows and excess cardinality", () => {
    const invalid = [
      { ...single(), authorizationsState: "unavailable" },
      { ...context(), authorizations: [row(), row()] },
      { ...single(), window: { startAt: 201, endAt: 200 } },
      { ...context(), authorizations: Array.from({ length: 13 }, (_, i) => row({ alias: "row_" + i })) },
    ];
    for (const input of invalid) expect(AuthorizationCohortInput.safeParse(input).success).toBe(false);
  });

  it("requires every context, window and row field instead of defaulting unknowns", () => {
    for (const field of Object.keys(single())) {
      const input = { ...single() } as Record<string, unknown>; delete input[field];
      expect(AuthorizationCohortInput.safeParse(input).success).toBe(false);
    }
    for (const field of Object.keys(row())) {
      const r = { ...row() } as Record<string, unknown>; delete r[field];
      expect(AuthorizationCohortInput.safeParse({ ...context(), authorizations: [r] }).success).toBe(false);
    }
    for (const missing of [{ startAt: 100 }, { endAt: 200 }]) {
      expect(AuthorizationCohortInput.safeParse({ ...single(), window: missing }).success).toBe(false);
    }
  });

  it("rejects unsupported properties at every accepted object layer", () => {
    for (const field of ["request_history", "card_id", "cardholder", "merchant", "payload", "url", "api_key", "mode", "spend", "extra"]) {
      expect(AuthorizationCohortInput.safeParse({ ...single(), [field]: "unsupported" }).success).toBe(false);
      expect(AuthorizationCohortInput.safeParse({ ...single(), window: { ...context().window, [field]: "unsupported" } }).success).toBe(false);
      expect(AuthorizationCohortInput.safeParse({ ...context(), authorizations: [{ ...row(), [field]: "unsupported" }] }).success).toBe(false);
    }
  });

  it("rejects invalid aliases and currency labels without coercion", () => {
    for (const alias of ["", "x".repeat(49), "a.b", "a b", "a/b", "é", undefined]) {
      expect(AuthorizationCohortInput.safeParse({ ...single(), scopeAlias: alias }).success).toBe(false);
      expect(AuthorizationCohortInput.safeParse({ ...context(), authorizations: [{ ...row(), alias }] }).success).toBe(false);
      expect(AuthorizationCohortInput.safeParse({ ...context(), authorizations: [{ ...row(), merchantCategoryAlias: alias }] }).success).toBe(false);
    }
    for (const code of ["", "us", "usdd", "USD", "u$d", "éur", 123, undefined]) {
      expect(AuthorizationCohortInput.safeParse({ ...context(), authorizations: [{ ...row(), currency: code }] }).success).toBe(false);
    }
    expect(scored({ ...single(), authorizations: [row({ currency: "zzz" })] }).findings.groups[0]?.currency).toBe("zzz");
  });

  it("rejects invalid timestamps, amount values, approval flags and state/basis labels", () => {
    for (const timestamp of [0, -1, 1.5, 4_102_444_801, "1000", Infinity, Number.NaN]) {
      expect(AuthorizationCohortInput.safeParse({ ...single(), capturedAt: timestamp }).success).toBe(false);
      expect(AuthorizationCohortInput.safeParse({ ...single(), window: { startAt: timestamp, endAt: 200 } }).success).toBe(false);
      expect(AuthorizationCohortInput.safeParse({ ...single(), window: { startAt: 100, endAt: timestamp } }).success).toBe(false);
      expect(AuthorizationCohortInput.safeParse({ ...context(), authorizations: [{ ...row(), createdAt: timestamp }] }).success).toBe(false);
    }
    for (const value of [-1_000_000_000_001, 1_000_000_000_001, 0.1, "0", Infinity, Number.NaN]) {
      expect(AuthorizationCohortInput.safeParse({ ...context(), authorizations: [{ ...row(), amountMinorUnits: value }] }).success).toBe(false);
    }
    for (const approved of [0, 1, "false", "true", undefined]) {
      expect(AuthorizationCohortInput.safeParse({ ...context(), authorizations: [{ ...row(), approved }] }).success).toBe(false);
    }
    expect(AuthorizationCohortInput.safeParse({ ...single(), authorizationsState: "missing" }).success).toBe(false);
    expect(AuthorizationCohortInput.safeParse({ ...single(), basis: "live_authorizations" }).success).toBe(false);
  });

  it("rejects fabricated row classifications, reverse indexes, monetary totals, counts and coverage", () => {
    const f = expectedMixed();
    for (const key of Object.keys(f.summary) as (keyof typeof f.summary)[]) {
      expect(AuthorizationCohortFindings.safeParse({ ...f, summary: { ...f.summary, [key]: f.summary[key] + 1 } }).success).toBe(false);
    }
    const invalid = [
      { ...f, authorizations: [...f.authorizations].reverse() },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 5 ? { ...r, comparison: "declined" } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 3 ? { ...r, windowPosition: "in_window" } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 0 ? { ...r, approvalClass: "declined" } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 0 ? { ...r, comparisonReason: "unknown_approval" } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 0 ? { ...r, groupIndex: 0 } : r) },
      { ...f, groups: [...f.groups].reverse() },
      { ...f, groups: f.groups.map((g, i) => i === 1 ? { ...g, amountMinorUnitsSum: 100 } : g) },
      { ...f, groups: f.groups.map((g, i) => i === 0 ? { ...g, amountMinorUnitsSum: null } : g) },
      { ...f, groups: f.groups.map((g, i) => i === 1 ? { ...g, authorizationIndexes: [2, 0] } : g) },
      { ...f, groups: f.groups.map((g, i) => i === 1 ? { ...g, authorizationIndexes: [0, 0] } : g) },
      { ...f, groups: f.groups.map((g, i) => i === 1 ? { ...g, approved: 2, unknownApproval: 0 } : g) },
      { ...f, groups: f.groups.map((g, i) => i === 1 ? { ...g, knownAmountCount: 1, unknownAmountCount: 1 } : g) },
      { ...f, ungroupedAuthorizationIndexes: [3, 4] },
      { ...f, dataQuality: "complete" }, { ...f, authorizationsState: "unavailable" },
      { ...f, extra: true }, { ...f, summary: { ...f.summary, extra: 0 } },
      { ...f, groups: f.groups.map(g => ({ ...g, extra: true })) },
      { ...f, authorizations: f.authorizations.map(r => ({ ...r, extra: true })) },
    ];
    for (const forged of invalid) expect(AuthorizationCohortFindings.safeParse(forged).success).toBe(false);
  });

  it("canonicalizes input order without mutation and keeps report generation time independent", () => {
    const input = mixed(), before = JSON.stringify(input), e = scored(input);
    expect(scored({ ...input, authorizations: [...input.authorizations].reverse() })).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessAuthorizationCohort(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored observations");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains twelve maximum-width rows and all cohorts in wide/dense/mixed and full unscored records", () => {
    const alias = (prefix: string, i = 0) => (prefix + String(i).padStart(2, "0")).padEnd(48, "x");
    const wideInput: Input = { ...context(), scopeAlias: alias("scope"), capturedAt: 1,
      window: { startAt: 1, endAt: 4_102_444_800 }, authorizations: Array.from({ length: 12 }, (_, i) => row({
        alias: alias("auth", i), createdAt: 4_102_444_800, approved: false, merchantCategoryAlias: alias("category", i),
        amountMinorUnits: -1_000_000_000_000,
      })),
    };
    const wide = scored(wideInput);
    const dense = scored({ ...wideInput, authorizations: wideInput.authorizations.map(r => ({ ...r, merchantCategoryAlias: alias("same") })) });
    const mixedResult = scored({ ...wideInput, authorizationsState: "partial", authorizations: wideInput.authorizations.map((r, i) => ({
      ...r, createdAt: i % 4 === 3 ? null : r.createdAt, approved: i % 4 === 0 ? true : i % 4 === 2 ? null : false,
      currency: i % 4 === 3 ? null : i % 4 === 1 ? "eur" : "usd",
      merchantCategoryAlias: alias(i % 4 === 1 ? "group_b" : "group_a"), amountMinorUnits: i % 4 === 2 ? null : r.amountMinorUnits,
    })) });
    const unscored = assessAuthorizationCohort({ ...wideInput, authorizations: wideInput.authorizations.map(r => ({ ...r, approved: null })) }, now);
    if (unscored.kind !== "not_scored") throw Error("Expected complete unscored evidence");
    const outer = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings };
    const inputBytes = Buffer.byteLength(JSON.stringify(wideInput));
    const wideBytes = Buffer.byteLength(JSON.stringify(wide));
    const denseBytes = Buffer.byteLength(JSON.stringify(dense));
    const mixedBytes = Buffer.byteLength(JSON.stringify(mixedResult));
    const unscoredBytes = Buffer.byteLength(JSON.stringify(outer));
    process.stdout.write("HUGR_AUTHORIZATION_COHORT_BOUND " + JSON.stringify({ tool: TOOL, rows: 12, aliasLength: 48,
      inputBytes, wideBytes, denseBytes, mixedBytes, unscoredBytes, providerCallBasis: "source_review_only" }) + "\n");
    for (const bytes of [wideBytes, denseBytes, mixedBytes, unscoredBytes]) expect(bytes).toBeLessThanOrEqual(20_000);
    for (const f of [wide.findings, dense.findings, mixedResult.findings, unscored.findings]) {
      expect(f.authorizations).toHaveLength(12);
      expect(f.authorizations.every(r => r.alias.length === 48)).toBe(true);
      expect(AuthorizationCohortFindings.safeParse(f).success).toBe(true);
    }
    expect(wide.findings.groups).toHaveLength(12);
    expect(wide.findings.groups.every(g => g.authorizationIndexes.length === 1)).toBe(true);
    expect(dense.findings.groups).toHaveLength(1);
    expect(dense.findings.groups[0]).toMatchObject({ total: 12, declined: 12, knownAmountCount: 12, amountMinorUnitsSum: -12_000_000_000_000 });
    expect(dense.findings.groups[0]?.authorizationIndexes).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(mixedResult.decision).toMatchObject({ score: 50, confidence: 0.5 });
    expect(mixedResult.findings.summary).toMatchObject({ inWindowRows: 9, unknownWindowRows: 3, eligibleRows: 12, comparableRows: 6, groupCount: 2 });
    expect(unscored.findings.groups).toHaveLength(12);
    expect(unscored.findings.summary).toMatchObject({ comparisonCoverage: 0, declinedSharePct: null, groupedRows: 12 });
  });
});
