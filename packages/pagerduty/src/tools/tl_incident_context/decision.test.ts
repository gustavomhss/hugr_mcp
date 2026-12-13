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
