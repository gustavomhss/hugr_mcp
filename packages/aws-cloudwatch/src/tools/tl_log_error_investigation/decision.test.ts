import { describe, expect, it } from "vitest";
import { analyze, input, source } from "./decision";

const query = { service: "shop", changeAt: 100 };
const a = { id: "a", at: 100, operation: "Save", orderAlias: "one", code: "E7" };
const b = { ...a, operation: "save", id: "b", at: 110, orderAlias: "two" };
const c = { ...b, id: "c", at: 120, code: "E8" };
const data = source.parse({ scopeAlias: "west", service: "shop", start: 50, end: 150,
  coverage: "complete", gaps: [], events: [b, c, a] });
describe("operation and error code recurrence", () => {
  it("ignores order aliases but preserves codes and the change boundary", () => {
    const result = analyze(query, data);
    expect(result.groups).toEqual([
      { code: "E7", operation: "save", before: 0, after: 2, distinctAfterAliases: 2, examples: ["a", "b"], recurrence: "new",
        repeatTiming: { firstAt: 100, secondAt: 110, lastAt: 110, longestGapSeconds: 10 } },
      { code: "E8", operation: "save", before: 0, after: 1, distinctAfterAliases: 1, examples: ["c"], recurrence: "not_repeated" },
    ]);
    expect(analyze(query, { ...data, events: [a, b, c, a, { ...a, id: "d", at: 150 }] })).toEqual(result);
    expect(analyze(query, { ...data, events: [a, b, { ...a, id: "d", at: 50 }] }).groups[0]?.recurrence)
      .toBe("became_repeated");
  });
  it("distinguishes a same-second repeat from a later return without depending on ID order", () => {
    const events = [b, { ...b, at: 148, id: "aa" }, a, a, { ...a, id: "z" }];
    const result = analyze(query, { ...data, events, gaps: [{ start: 95, end: 100 }] });
    expect(result.groups[0]).toMatchObject({ recurrence: "unknown", after: 4,
      repeatTiming: { firstAt: 100, secondAt: 100, lastAt: 148, longestGapSeconds: 38 } });
    expect(analyze(query, { ...data, events, gaps: [{ start: 120, end: 125 }] })
      .groups[0]?.repeatTiming).toBeUndefined();
  });
  it("counts aliases once within a signature and withholds incomplete totals", () => {
    const repeated = { ...b, orderAlias: a.orderAlias };
    const rows = [a, repeated, { ...a, id: "old", at: 99, orderAlias: "prior" }];
    const result = analyze(query, { ...data, events: rows });
    expect(result.groups[0]).toMatchObject({ after: 2, distinctAfterAliases: 1 });
    expect(JSON.stringify(result)).not.toContain('"one"');
    expect(analyze(query, { ...data, events: [a, { ...b, orderAlias: null }] })
      .groups[0]?.distinctAfterAliases).toBeNull();
    expect(analyze(query, { ...data, gaps: [{ start: 120, end: 130 }] })
      .groups[0]?.distinctAfterAliases).toBeNull();
  });
  it("does not infer novelty through truncation or conflicts", () => {
    const partial = analyze(query, { ...data, gaps: [{ start: 60, end: 100 }] });
    expect(partial).toMatchObject({ beforeComplete: false, afterComplete: true });
    expect(partial.groups[0]?.recurrence).toBe("unknown");
    expect(analyze(query, { ...data, events: [a, b, { ...a, code: "E9" }] }))
      .toMatchObject({ conflicts: ["a"], status: "conflict", afterComplete: false });
    expect(analyze(query, { ...data, events: [{ ...a, at: null }] }).unresolved).toEqual(["a"]);
  });
  it("limits comparison to equal supported windows and enforces aliases", () => {
    expect(analyze({ ...query, changeAt: 120 }, data).secondsPerWindow).toBe(30);
    expect(analyze({ ...query, changeAt: 150 }, data).status).toBe("outside_export");
    expect(analyze({ ...query, service: "other" }, data).status).toBe("service_mismatch");
    expect(input.safeParse({ ...query, service: "/shop" }).success).toBe(false);
    expect(source.safeParse({ ...data, gaps: [{ start: 55, end: 52 }] }).success).toBe(false);
  });
});
