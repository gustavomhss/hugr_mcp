import { describe, expect, it } from "vitest";
import { analyze, source } from "./decision";

const query = { roleAlias: "staff", approvedRevision: "r1" };
const a = { policy: "base", clause: "a", effect: "allow", actions: "read", scope: "docs", condition: "hours" } as const;
const b = { ...a, clause: "b", condition: null };
const empty = { coverage: "complete", rows: [] } as const;
const baseline = { id: "r1", at: 100, permissions: { coverage: "complete", rows: [a, b] }, trust: empty };
const current = { id: "r2", at: 110, permissions: { coverage: "complete", rows: [b, { ...a, condition: null }] },
  trust: { coverage: "unavailable", rows: [] } };
function review(next: unknown) {
  return analyze(query, source.parse({ roleAlias: "staff", scopeAlias: "west", currentRevision: "r2", revisions: [next, baseline] }));
}

describe("role revision review", () => {
  it("ignores reordering while isolating a lost condition and unavailable trust", () => {
    expect(review(current)).toMatchObject({
      permissions: { state: "changed", changes: [{ policy: "base", clause: "a", fields: ["condition_removed"] }] },
      trust: { state: "incomplete", changes: [] },
    });
  });
  it("checks independent axes, duplicate identity and coverage", () => {
    expect(review({ ...current, permissions: { coverage: "partial", rows: [b] } }).permissions)
      .toEqual({ state: "incomplete", changes: [] });
    const result = review({ ...current, permissions: { coverage: "complete", rows: [b, b, { ...b, scope: "other" }] },
      trust: { coverage: "complete", rows: [a, a] } });
    expect(result.permissions.state).toBe("conflict");
    expect(result.trust.changes).toEqual([{ policy: "base", clause: "a", fields: ["added"] }]);
    expect(review({ ...current, permissions: { coverage: "complete", rows: [b, a, b] } }).permissions.state).toBe("unchanged");
  });
  it("retains intermediate differences after a return to baseline and isolates missing records", () => {
    const mid = { ...current, id: "mid", at: 105, permissions: { ...current.permissions, coverage: "partial" } };
    const observed = { ...baseline, id: "r2", at: 110 };
    const check = (other: unknown) => analyze(query, source.parse({ roleAlias: "staff", scopeAlias: "west",
      currentRevision: "r2", revisions: [observed, other, mid, baseline] })).approval;
    expect(check({ ...mid, id: "future", at: 111 })).toEqual({
      current: { id: "r2", permissions: "same", trust: "same" },
      intervening: [{ id: "mid", permissions: "different", trust: "incomplete" }],
    });
    expect(check({ ...mid, at: 106 })?.intervening)
      .toEqual([{ id: "mid", permissions: "conflict", trust: "conflict" }]);
    expect(review({ ...current, id: "wrong" }).approval).toBeUndefined();
  });
  it("rejects invalid chronology, missing version and non-alias content", () => {
    expect(review({ ...current, at: 90 }).comparison).toBe("invalid_chronology");
    expect(review({ ...current, id: "r3" }).comparison).toBe("revision_missing");
    expect(() => review({ ...current, id: "raw document" })).toThrow();
  });
});
