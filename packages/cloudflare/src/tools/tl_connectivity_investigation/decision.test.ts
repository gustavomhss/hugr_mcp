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
it("distinguishes an empty endpoint from a partial census with zero connected devices", () => {
  const q = { fleet: "f", start: 0, end: 120 };
  const d = source.parse({ fleet: "f", sites: ["A"], events: { rows: [], coverage: "complete" },
    samples: [0, 60, 120].map(at => ({ at, site: "A", coverage: at === 120 ? "partial" : "complete",
      connected: at === 120 ? [] : ["d"], disconnected: [] })) });
  expect(analyze(q, d).sites[0]).toMatchObject({ last: "missing", connectedAfter: null, connectedChange: null,
    disconnected: null, minutes: { missingMinutes: 1, partialMinutes: 0 } });
  d.samples[2]!.disconnected.push("d");
  expect(analyze(q, d).sites[0]).toMatchObject({ last: "partial", connectedAfter: 0, connectedChange: { observed: -1 },
    disconnected: 1, minutes: { missingMinutes: 0, partialMinutes: 1 } });
});
it("rejects unknown sites and reversed windows", () => {
  expect(() => analyze({ ...query, end: 0 }, fixture())).toThrow();
  expect(() => analyze(query, { ...fixture(), sites: ["B"] })).toThrow();
});
it("finds coincident drops separately from endpoint turnover and rejects a gap as a witness", () => {
  const q = { fleet: "f", start: 0, end: 120 };
  const d = source.parse({ fleet: "f", sites: ["B", "A"], events: { rows: [], coverage: "partial" },
    samples: ["B", "A"].flatMap(site => [
      { site, at: 120, connected: ["new"], disconnected: ["d"], coverage: "complete" },
      { site, at: 60, connected: [], disconnected: ["d"], coverage: "partial" },
      { site, at: 0, connected: ["d"], disconnected: ["old"], coverage: "complete" },
    ]) });
  const result = answer.parse(analyze(q, d));
  expect(result.dropOverlap).toEqual({ multiSiteMinutes: 1, peak: { at: 60, sites: ["A", "B"], drops: 2 } });
  expect(result.sites[0]?.connectedChange).toEqual({ observed: 0, matched: -1, enteredConnected: 1, leftConnected: 0 });
  d.samples.splice(1, 1);
  expect(analyze(q, d).dropOverlap).toEqual({ multiSiteMinutes: 0, peak: { at: 60, sites: ["A"], drops: 1 } });
  d.samples.push({ ...d.samples.at(-2)!, connected: ["d"] });
  expect(analyze(q, d).dropOverlap).toEqual({ multiSiteMinutes: 0, peak: null });
});
