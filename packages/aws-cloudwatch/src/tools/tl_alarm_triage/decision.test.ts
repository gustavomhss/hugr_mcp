import { describe, expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision";

const query = input.parse({ alarmAlias: "latency", transitionAt: 605 });
const event = { at: 605, from: "OK", to: "ALARM", evaluationEnd: 600 } as const;
const series = { seriesAlias: "p95", unit: "ms", periodSeconds: 60 };
const rule = {
  ...series, revision: "v1", effectiveFrom: 300, effectiveUntil: 606,
  periods: 3, required: 2, comparison: "gt", threshold: 100, missingPolicy: null,
} as const;
const high = { ...series, end: 480, value: 120 };
const low = { ...series, end: 540, value: 90 };
const data = source.parse({
  scopeAlias: "west", alarmAlias: "latency",
  historyCoverage: "complete", configurationCoverage: "complete", pointCoverage: "complete",
  history: [event], configurations: [rule], points: [high, low],
});
function review(change: Partial<typeof data> = {}) {
  return answer.parse(analyze(query, source.parse({ ...data, ...change })));
}

describe("reconstruction of a local M-of-N decision", () => {
  it("leaves two of three unresolved with one above, one below and one absent", () => {
    expect(review()).toEqual({
      revision: "v1", reportedState: "ALARM", condition: "unknown", agreement: "unknown",
      reason: "missing_policy_unknown", observedBreaches: 1, observedWithin: 1,
      missing: 1, unresolved: 0, conflicts: 0,
      sensitivity: {
        required: 2, comparison: "gt", threshold: 100, unit: "ms", missingPolicy: null,
        missingAsWithin: { condition: "not_met", pivot: 90, pivotEnds: [540], fixedByMissing: false },
        missingAsBreach: { condition: "met", pivot: 120, pivotEnds: [480], fixedByMissing: false },
      },
      slots: [{ end: 480, status: "breach" }, { end: 540, status: "within" }, { end: 600, status: "missing" }],
    });
  });

  it("separates explicit imputation from observed breaches", () => {
    expect(review({ configurations: [{ ...rule, missingPolicy: "breach" }] })).toMatchObject({
      condition: "met", agreement: "consistent", reason: "missing_policy_decisive", observedBreaches: 1,
    });
    expect(review({ configurations: [{ ...rule, missingPolicy: "within" }] })).toMatchObject({
      condition: "not_met", agreement: "inconsistent", reason: "missing_policy_decisive",
    });
    expect(review({ points: [high, { ...high, end: 600 }] })).toMatchObject({
      condition: "met", reason: "observations_decisive", missing: 1,
    });
    expect(review({ points: [low, { ...low, end: 600 }] }).condition).toBe("not_met");
  });

  it("matches the exact transition revision, evaluation period end and series regardless of order", () => {
    const result = review({
      configurations: [
        { ...rule, revision: "v2", effectiveFrom: 605, effectiveUntil: null, comparison: "gte" },
        { ...rule, effectiveUntil: 605 },
      ],
      history: [{ ...event, at: 610, from: "ALARM", to: "OK" }, event],
      points: [
        { ...high, end: 600, value: 100 }, { ...low, end: 600, unit: "s" },
        { ...low, end: 600, periodSeconds: 30 }, { ...low, end: 600, seriesAlias: "p99" },
        { ...low, end: 605 }, low, high, high,
      ],
    });
    expect(result).toMatchObject({ revision: "v2", observedBreaches: 2, condition: "met", agreement: "consistent" });
  });

  it("does not infer a state for an insufficient-data transition", () => {
    expect(review({
      history: [{ ...event, to: "INSUFFICIENT_DATA" }],
      points: [high, low, { ...high, end: 600, value: 100 }],
    })).toMatchObject({ condition: "not_met", agreement: "unknown" });
  });

  it("does not impute omitted observations under partial coverage", () => {
    expect(review({ pointCoverage: "partial", configurations: [{ ...rule, missingPolicy: "breach" }] }))
      .toMatchObject({ reason: "points_partial", missing: 0, unresolved: 1, condition: "unknown" });
    expect(review({ historyCoverage: "partial" }).reason).toBe("history_partial");
    expect(review({ configurationCoverage: "partial" }).reason).toBe("configuration_partial");
  });

  it("rejects ambiguous evidence at each join", () => {
    expect(review({ points: [high, { ...high, value: 99 }, low] }))
      .toMatchObject({ reason: "point_conflict", conflicts: 1, agreement: "unknown" });
    expect(review({ history: [event, { ...event, to: "INSUFFICIENT_DATA" }] }).reason).toBe("history_conflict");
    expect(review({ configurations: [rule, { ...rule, revision: "v2" }] }).reason).toBe("configuration_conflict");
  });

  it("requires the selected alarm, event, evaluation clock and version", () => {
    expect(review({ alarmAlias: "other" }).reason).toBe("alarm_mismatch");
    expect(review({ history: [] }).reason).toBe("transition_missing");
    expect(review({ history: [{ ...event, evaluationEnd: null }] }).reason).toBe("evaluation_end_unknown");
    expect(review({ history: [{ ...event, evaluationEnd: 100 }] }).reason).toBe("window_invalid");
    expect(review({ configurations: [{ ...rule, effectiveUntil: 605 }] }).reason).toBe("configuration_missing");
  });

  it("bounds and validates source and operator fields", () => {
    expect(input.safeParse({ ...query, alarmAlias: "../name" }).success).toBe(false);
    expect(input.safeParse({ ...query, points: [] }).success).toBe(false);
    expect(source.safeParse({ ...data, points: Array(37).fill(high) }).success).toBe(false);
    expect(source.safeParse({ ...data, history: [{ ...event, evaluationEnd: 606 }] }).success).toBe(false);
    expect(source.safeParse({ ...data, configurations: [{ ...rule, required: 4 }] }).success).toBe(false);
    expect(source.safeParse({ ...data, configurations: [{ ...rule, periods: 13 }] }).success).toBe(false);
  });
});

describe("M-of-N threshold sensitivity", () => {
  it("keeps tied periods, ignores duplicates and preserves strictness in either direction", () => {
    const points = [high, low, low, { ...low, end: 600 }];
    for (const comparison of ["gt", "gte", "lt", "lte"] as const) {
      const sensitivity = review({ points, configurations: [{ ...rule, threshold: 90, comparison }] }).sensitivity!;
      const expected = { condition: comparison.endsWith("e") ? "met" : "not_met",
        pivot: 90, pivotEnds: [540, 600], fixedByMissing: false };
      expect(sensitivity.missingAsBreach).toEqual(expected);
      expect(sensitivity.missingAsWithin).toEqual(expected);
    }
  });
  it("explains when no numeric threshold can change the outcome and withholds unreliable pivots", () => {
    const sensitivity = review({ points: [low] }).sensitivity!;
    expect(sensitivity.missingAsWithin).toEqual({ condition: "not_met", pivot: null, pivotEnds: [], fixedByMissing: true });
    expect(sensitivity.missingAsBreach).toEqual({ condition: "met", pivot: null, pivotEnds: [], fixedByMissing: true });
    expect(review({ pointCoverage: "partial" }).sensitivity).toBeUndefined();
    expect(review({ points: [high, { ...high, value: 80 }] }).sensitivity).toBeUndefined();
  });
});
