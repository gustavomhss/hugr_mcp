import { expect, it } from "vitest";
import { analyze, source } from "./decision.js";

const query = { account: "org" };
const fixture = () => source.parse({"account":"org","before":{"currency":"USD","start":0,"end":10,"coverage":"complete","rows":[{"id":"x","project":"A","category":"net","minor":80}]},"after":{"currency":"USD","start":10,"end":20,"coverage":"complete","rows":[{"id":"y","project":"A","category":"net","minor":80},{"id":"inc","category":"net","project":"A","minor":30},{"id":"inc","category":"net","project":"A","minor":30},{"id":"z","project":null,"category":"net","minor":5}]},"budgets":{"currency":"USD","start":10,"end":20,"coverage":"complete","rows":[{"project":"A","minor":100}]}});
it("deduplicates repeated lines and separates unassigned charges", () => {
  const d = fixture();
  expect(analyze(query, d)).toMatchObject({
    decision: "compared", duplicateLines: 1, unassignedAfterMinor: 5,
    projects: [{ project: "A", beforeMinor: 80, afterMinor: 110, deltaMinor: 30, overMinor: 10 }],
    categories: [{ category: "net", deltaMinor: 30 }],
  });
  d.after.coverage = "partial";
  expect(analyze(query, d)).toMatchObject({ decision: "partial", projects: [{ deltaMinor: null, overMinor: null }] });
});
it("does not pick between conflicting IDs or budgets", () => {
  const d = fixture();
  d.after.rows[1]!.minor++;
  expect(analyze(query, d).issue).toBe("line_conflict");
  d.budgets.rows.push({ project: "A", minor: 10 });
  expect(analyze(query, d).issue).toBe("budget_conflict");
});
it("checks currency, adjacent periods, and gross amounts", () => {
  const d = fixture();
  d.before.currency = "BRL";
  expect(analyze(query, d).issue).toBe("currency");
  d.before.currency = "USD";
  d.before.end--;
  expect(analyze(query, d).issue).toBe("period");
  d.before.rows[0]!.minor = -1;
  expect(source.safeParse(d).success).toBe(false);
});
it("ranks increases regardless of input order", () => {
  const d = fixture();
  d.after.rows.push({ id: "new", project: "B", category: "disk", minor: 40 });
  expect(analyze(query, d).projects.map(p => p.project)).toEqual(["B", "A"]);
  expect(analyze(query, d).categories.map(r => r.category)).toEqual(["disk", "net"]);
});

it("finds a minimum budget witness and exposes overages no increase reversal can close", () => {
  const d = fixture();
  d.after.rows.push({ id: "disk", project: "A", category: "disk", minor: 30 },
    { id: "b", project: "B", category: "io", minor: 100 });
  d.before.rows.push({ id: "old", project: "B", category: "io", minor: 90 });
  d.budgets.rows.push({ project: "B", minor: 20 });
  const result = analyze(query, d);
  expect(result.categories.map(r => r.category)).toEqual(["disk", "net", "io"]);
  expect(result.budgetScenarios).toEqual([
    { project: "A", categoryRows: [0, 1], minimumCategories: 2, residualOverMinor: 0 },
    { project: "B", categoryRows: [2], minimumCategories: null, residualOverMinor: 70 },
  ]);
  d.after.rows.reverse();
  expect(analyze(query, d)).toEqual(result);
  d.budgets.rows[0]!.minor = 110;
  expect(analyze(query, d).budgetScenarios?.[0]?.categoryRows).toEqual([0]);
  d.before.coverage = "partial";
  expect(analyze(query, d).budgetScenarios).toBeNull();
});

it("preserves unassigned growth and offsets under complete statements without budgets", () => {
  const d = fixture();
  d.budgets = { ...d.budgets, coverage: "unavailable", rows: [] };
  expect(analyze(query, d)).toMatchObject({ budgetScenarios: null, growthReview: {
    assignedIncreasesMinor: 30, assignedDecreasesMinor: 0, residualOverMinor: 5, minimumCategories: null,
  } });
  d.before.rows.push({ id: "io", category: "disk", project: "B", minor: 12 });
  expect(analyze(query, d).growthReview).toEqual({
    assignedIncreasesMinor: 30, assignedDecreasesMinor: 12,
    minimumCategories: 1, categoryRows: [0], residualOverMinor: 0,
  });
  d.before.rows[1]!.minor = 40;
  expect(analyze(query, d).growthReview).toMatchObject({ minimumCategories: 0, categoryRows: [] });
  d.before.coverage = "partial";
  expect(analyze(query, d).growthReview).toBeNull();
});
