import { expect, it } from "vitest";
import { analyze, source, answer } from "./decision.js";
const incident = { incidentId: "i", serviceId: "svc", openedAt: 32400, policy: "P1", teams: ["x", "y"] };
const a = { versionId: "a", serviceId: "svc", start: 30000, end: 36000, policy: "P1", teams: ["y", "x"] };
const b = { ...a, versionId: "b", start: 36000, end: null, policy: "P2" };
function run(versions: unknown[], changes = {}) {
  return answer.parse(analyze({ incidentId: "i" }, source.parse({ account: "a", capturedAt: 40000, incident, historyComplete: true, versions, ...changes })));
}
it("compares at opening and at the exclusive version boundary", () => {
  expect(run([b, a, a])).toMatchObject({ coverage: "complete", opening: { policyVsIncident: "match", teamsVsIncident: "match" },
    subsequent: [{ at: 36000, policyVsPrevious: "different", teamsVsPrevious: "match" }] });
  expect(run([a,b], { incident: { ...incident, openedAt: 36000 } }).opening?.policyVsIncident).toBe("different");
});
it("does not choose among overlapping versions or conflicting IDs", () => {
  expect(run([a, { ...b, start: 32000 }]).opening?.state).toBe("ambiguous");
  expect(run([a, { ...a, policy: "P3" }]).opening?.state).toBe("conflict");
  expect(run([b, { ...a, serviceId: "else" }]).opening?.state).toBe("gap");
  expect(run([a, { ...b, start: 37000 }]).subsequent[1]?.policyVsPrevious).toBe("unknown");
});
it("keeps independent unknowns and rejects invalid windows", () => {
  expect(run([{ ...a, teams: null }], { historyComplete: false })).toMatchObject({ coverage: "partial", opening: { policyVsIncident: "match", teamsVsIncident: "unknown" } });
  expect(run([], { incident: { ...incident, incidentId: "other" } }).opening).toBeNull();
  expect(() => run([{ ...a, end: a.start }])).toThrow();
});
it("merges changes in mismatch reason once and tests whether a gap can join two episodes", () => {
  const versions = [
    { ...a, policy: "other", teams: null, end: 33000 },
    { ...a, versionId: "ab", policy: "other", teams: [], start: 33000, end: 34000 },
    { ...a, versionId: "t", teams: [], start: 34000, end: 35000 },
    { ...b, start: 37000, end: 39600 },
    { ...a, versionId: "restored", start: 39600, end: 40000 },
    { ...b, versionId: "capture", start: 40000 },
  ];
  expect(run(versions.reverse()).jointDrift).toEqual({
    confirmed: { seconds: 5200, longest: { start: 32400, end: 35000 } },
    includingUnknown: { seconds: 7200, longest: { start: 32400, end: 39600 } },
    atCapture: "different",
  });
  expect(run([b], { capturedAt: 36000, incident: { ...incident, openedAt: 36000 } }).jointDrift)
    .toEqual({ confirmed: { seconds: 0, longest: null }, includingUnknown: { seconds: 0, longest: null }, atCapture: "different" });
});
it("keeps all 32 disjoint versions and gaps within the observation budget", () => {
  const result = run(Array.from({ length: 32 }, (_, i) => ({
    ...a, start: 32401 + i * 4, end: 32403 + i * 4, versionId: String(i), policy: "other", teams: [],
  })));
  expect(result.subsequent).toHaveLength(64);
  expect(result.jointDrift?.confirmed.seconds).toBe(64);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(19500);
});
it("preserves long timeline entries when the added analysis would exhaust the envelope", () => {
  const teams = Array.from({ length: 8 }, (_, i) => String(i).padStart(26, "t"));
  const result = run(Array.from({ length: 32 }, (_, i) => ({
    ...a, start: 32401 + i * 4, end: 32403 + i * 4, versionId: String(i), policy: "X", teams,
  })));
  expect(result.jointDrift).toBeUndefined();
  expect(result.subsequent).toHaveLength(64);
  expect(result.subsequent[62]?.teams).toEqual(teams);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(19700);
});
