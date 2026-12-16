import { expect, it } from "vitest";
import { analyze, answer, source } from "./decision.js";

const q = { group: "g", rule: "r", maxAgeSeconds: 86400 };
const row = (device: string, at: number, passed: boolean, version = "v") => ({ device, at, passed, version, rule: "r" });
const fixture = () => source.parse({ group: "g", through: 108000, rosterCoverage: "complete", devices: ["B", "A"],
  evaluations: { coverage: "complete", rows: [row("A", 108000, false), row("B", 0, false), row("A", 64800, true)] } });
it("regresses A and expires B", () => {
  expect(answer.parse(analyze(q, fixture()))).toMatchObject({ decision: "regressions_observed",
    devices: [{ device: "A", status: "regression" }, { device: "B", status: "expired" }] });
});
it("uses distinct timestamps, rejects contradictions and never skips a version", () => {
  const d = fixture();
  d.evaluations.rows.push(row("A", 108000, false));
  expect(analyze(q, d)).toEqual(analyze(q, fixture()));
  d.evaluations.rows.push(row("A", 80000, true, "v2"));
  expect(analyze(q, d).devices[0]?.status).toBe("version_changed");
  d.evaluations.rows.push(row("A", 80000, false, "v2"));
  expect(analyze(q, d).devices[0]?.conflictTimes).toEqual([80000]);
});
it("includes the age boundary and withholds judgments for incomplete histories", () => {
  const d = fixture();
  d.evaluations.rows[2] = row("A", 21600, false);
  expect(analyze(q, d).devices[0]?.status).toBe("persistent_failure");
  d.evaluations.coverage = "partial";
  expect(analyze(q, d).decision).toBe("inconclusive");
  expect(() => analyze({ ...q, maxAgeSeconds: 0 }, d)).toThrow();
  expect(() => analyze(q, { ...d, through: 1 })).toThrow();
});
it("separates replacement failures from net growth and excludes unmatched versions", () => {
  const d = fixture();
  d.devices.push("C", "D", "E");
  d.evaluations.rows.push(row("B", 50000, false), row("B", 108000, true),
    row("C", 50000, false, "v2"), row("C", 108000, false, "v2"),
    row("D", 50000, true), row("D", 108000, false, "v2"),
    row("E", 50000, true, "v2"), row("E", 108000, false, "v2"));
  d.rosterCoverage = "partial";
  const result = answer.parse(analyze(q, d));
  expect(result.pairedChange).toEqual({ unpaired: 1, versions: [
    { version: "v", paired: 2, regressions: 1, recoveries: 1, failuresBefore: 1, failuresAfter: 1, change: 0 },
    { version: "v2", paired: 2, regressions: 1, recoveries: 0, failuresBefore: 1, failuresAfter: 2, change: 1 },
  ] });
  d.evaluations.coverage = "partial";
  expect(analyze(q, d).pairedChange).toEqual({ unpaired: 5, versions: [] });
});
