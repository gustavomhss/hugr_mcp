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
