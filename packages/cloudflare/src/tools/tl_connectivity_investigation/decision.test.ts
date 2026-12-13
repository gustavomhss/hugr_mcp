import { expect, it } from "vitest";
import { analyze, answer, source } from "./decision.js";

const query = { fleet: "f", start: 1, end: 2 };
const ids = Array.from({ length: 100 }, (_, i) => "d" + i);
function fixture() {
  return source.parse({ fleet: "f", sites: ["B", "A"], samples: ["B", "A"].flatMap(site => [
    { site, coverage: "complete", at: 2, connected: ids.slice(0, 80), disconnected: site === "A" ? ids.slice(80) : [] },
    { site, coverage: "complete", at: 1, connected: ids, disconnected: [] },
  ]), events: { coverage: "complete", rows: [{ site: "A", at: 2, id: "e" }] } });
}
it("separates twenty lost observations from twenty actual transitions", () => {
  expect(answer.parse(analyze(query, fixture()))).toMatchObject({ decision: "one_site_observed", sites: [
    { site: "A", disconnected: 20, leftSample: 0, eventIds: ["e"] },
    { site: "B", disconnected: 0, leftSample: 20, eventIds: [] },
  ] });
});
it("deduplicates censuses, isolates conflicting events and preserves partial evidence", () => {
  const d = fixture();
  d.samples.push(d.samples[0]!);
  d.samples[1]!.coverage = "partial";
  d.events.rows.push({ site: "B", at: 1, id: "e" });
  expect(analyze(query, d)).toMatchObject({ decision: "inconclusive", conflictingEvents: ["e"] });
  d.samples[2]!.disconnected.push("d2");
  expect(analyze(query, d).sites[0]).toMatchObject({ last: "conflict", disconnected: null });
});
it("rejects unknown sites and reversed windows", () => {
  expect(() => analyze({ ...query, end: 0 }, fixture())).toThrow();
  expect(() => analyze(query, { ...fixture(), sites: ["B"] })).toThrow();
});
