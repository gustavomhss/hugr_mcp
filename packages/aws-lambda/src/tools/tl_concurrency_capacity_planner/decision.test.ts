import { describe, expect, it } from "vitest";
import { analyze, input, source } from "./decision";

const query = { functionAlias: "orders", proposed: 70, floor: 100 };
const target = { id: "orders", reserved: 40 };
const other = { id: "other", reserved: 340 };
const data = source.parse({
  scopeAlias: "west", capturedAt: 100, coverage: "complete", quota: 500,
  unreserved: 120, functions: [other, target],
});
describe("replacement of a reconciled reservation", () => {
  it("charges only the delta and distinguishes the exact floor from exceeding quota", () => {
    expect(analyze(query, data)).toMatchObject({ decision: "below_floor", change: 30, projectedUnreserved: 90, margin: -10 });
    expect(analyze({ ...query, proposed: 60 }, data)).toMatchObject({ decision: "within_floor", margin: 0 });
    expect(analyze({ ...query, proposed: 161 }, data).decision).toBe("exceeds_quota");
  });
  it("distinguishes no reservation, zero and unknown", () => {
    for (const reserved of ["unconfigured", 0] as const) {
      expect(analyze(query, { ...data, unreserved: 160, functions: [other, { ...target, reserved }] }))
        .toMatchObject({ current: reserved, projectedUnreserved: 90 });
    }
    expect(analyze(query, { ...data, functions: [target, { ...other, reserved: null }] }).reason).toBe("allocation_unknown");
    expect(analyze(query, { ...data, functions: [] }).reason).toBe("function_missing");
  });
  it("reconciles repeats, rejects contradictory balances and incomplete inventories", () => {
    expect(analyze(query, { ...data, functions: [target, other, target] })).toEqual(analyze(query, data));
    expect(analyze(query, { ...data, functions: [target, { ...target, reserved: 0 }] }).reason).toBe("conflict");
    expect(analyze(query, { ...data, coverage: "partial" }).projectedUnreserved).toBeNull();
    expect(analyze(query, { ...data, unreserved: 130 })).toMatchObject({ reason: "balance_mismatch", margin: null });
    expect(input.safeParse({ ...query, proposed: -1 }).success).toBe(false);
    expect(source.safeParse({ ...data, quota: 0.5 }).success).toBe(false);
  });
});

describe("independent capacity scenarios", () => {
  it("finds the smallest peer count, coalesces repeated IDs and distinguishes impossible floors", () => {
    const peer = { id: "third", reserved: 190 };
    const d = { ...data, functions: [target, { ...other, reserved: 150 }, peer, peer] };
    expect(analyze({ ...query, proposed: 251 }, d).alternatives).toEqual({
      maxReplacement: 60, gapAtZero: 0, quotaIncreaseForProposal: 191, minimumPeersToCover: 2,
    });
    expect(analyze({ ...query, floor: 160, proposed: 0 }, d).alternatives).toEqual({
      maxReplacement: 0, gapAtZero: 0, quotaIncreaseForProposal: 0, minimumPeersToCover: 0,
    });
    expect(analyze({ ...query, floor: 431 }, d).alternatives).toEqual({
      maxReplacement: null, gapAtZero: 271, quotaIncreaseForProposal: 341, minimumPeersToCover: null,
    });
    expect(analyze(query, { ...d, unreserved: 121 }).alternatives).toBeUndefined();
    expect(analyze(query, { ...d, coverage: "partial" }).alternatives).toBeUndefined();
  });
});
