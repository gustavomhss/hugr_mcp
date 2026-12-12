import { expect, it, vi } from "vitest";
import { bindIncidentWindow } from "../src/candidates/incident-window.js";

const scope = { service: "checkout", project: "api", start: 1000, end: 1300 };
const policy = { ...scope, capturedAt: 1400, clockTolerance: 3, minimumPopulation: 20,
  comparisonKey: "http_requests", increaseThresholdBasisPoints: 100 };
const input = { incident: "inc1", release: "v1" };
const event = { ...scope, incident: "inc1", at: 1110 };
const deploy = { ...scope, release: "v1", at: 1100 };
const changes = { ...scope, complete: true, rows: [
  { alias: "deploy", at: 1100 }, { alias: "config", at: 1100 }, { alias: "flag", at: 1112 },
] };
const series = { ...deploy, end: 1200, complete: true, comparisonKey: policy.comparisonKey,
  baseline: { start: 1000, end: 1100, population: 100, affected: 2, firstErrorAt: 1040 },
  recent: { start: 1100, end: 1200, population: 1000, affected: 20, firstErrorAt: 1105 } };
const signal = new AbortController().signal;
function fixture() {
  const readers = {
    incident: vi.fn(async (): Promise<unknown> => event),
    release: vi.fn(async (): Promise<unknown> => deploy),
    changes: vi.fn(async (): Promise<unknown> => changes),
    traffic: vi.fn(async (): Promise<unknown> => series),
  };
  const investigate = bindIncidentWindow(readers, policy);
  return { readers, investigate };
}

it("distinguishes earlier errors from a later incident and preserves simultaneous changes", async () => {
  const { readers, investigate } = fixture();
  const result = await investigate(input, signal);
  expect(result).toMatchObject({
    incidentRelativeToRelease: "after", firstObservedErrorRelativeToRelease: "before",
    trafficStart: 1000, trafficEnd: 1200, causalAttribution: "not_established",
    rate: { baselinePercent: 2, recentPercent: 2, deltaBasisPoints: 0, check: "observed_below_increase_threshold" },
    changes: [
      { alias: "config", signedSecondsFromIncident: -10 }, { alias: "deploy", signedSecondsFromIncident: -10 },
      { alias: "flag", signedSecondsFromIncident: 2, relativeToIncident: "within_clock_tolerance" },
    ],
  });
  expect(readers.incident).toHaveBeenCalledWith({ ...scope, incident: input.incident }, signal);
  expect(readers.release).toHaveBeenCalledWith({ ...scope, release: input.release }, signal);
  expect(readers.changes).toHaveBeenCalledWith(scope, signal);
  expect(readers.traffic).toHaveBeenCalledWith({ ...deploy, end: 1200, comparisonKey: policy.comparisonKey }, signal);
  for (const fn of Object.values(readers)) expect(fn).toHaveBeenCalledTimes(1);
});

it.each([
  [1095, "before"], [1097, "within_clock_tolerance"], [1103, "within_clock_tolerance"], [1104, "after"],
] as const)("uses an inclusive clock tolerance for an incident at %i", async (at, order) => {
  const { investigate, readers } = fixture();
  readers.incident.mockResolvedValue({ ...event, at });
  expect(await investigate(input, signal)).toMatchObject({ incidentRelativeToRelease: order });
});

it.each([
  [{ ...series, complete: false }, "partial", "incomplete_observations"],
  [{ ...series, recent: { ...series.recent, affected: 0, population: 0, firstErrorAt: null } },
    "complete", "insufficient_population"],
  [{ ...series, comparisonKey: "other" }, "invalid", null],
  [{ ...series, project: "other" }, "invalid", null],
  [{ ...series, release: "other" }, "invalid", null],
  [{ ...series, recent: { ...series.recent, start: 1101 } }, "invalid", null],
  [{ ...series, baseline: { ...series.baseline, firstErrorAt: 1100 } }, "invalid", null],
] as const)("withholds comparisons across gaps in traffic %j", async (traffic, state, check) => {
  const { investigate, readers } = fixture();
  readers.traffic.mockResolvedValue(traffic);
  expect(await investigate(input, signal)).toMatchObject({ trafficSource: state, causalAttribution: "not_established",
    rate: check ? { check, deltaBasisPoints: null } : null, incidentRelativeToRelease: "after" });
});

it.each([
  [{ ...series.baseline, firstErrorAt: null }, "unknown", null],
  [{ ...series.baseline, firstErrorAt: null, affected: 0 }, "after", 1105],
] as const)("will not assign a later first error when earlier timestamps are missing %j", async (baseline, order, at) => {
  const { investigate, readers } = fixture();
  readers.traffic.mockResolvedValue({ ...series, baseline });
  expect(await investigate(input, signal)).toMatchObject({
    firstObservedErrorRelativeToRelease: order, firstObservedErrorAt: at,
  });
});

it("keeps independent evidence after a failed lookup and never fetches traffic for another release", async () => {
  const { investigate, readers } = fixture();
  readers.incident.mockRejectedValue(new Error("upstream detail"));
  readers.release.mockResolvedValue({ ...deploy, release: "other" });
  const r = await investigate(input, signal);
  expect(r).toMatchObject({ incidentSource: "unavailable", releaseSource: "invalid", trafficSource: "not_requested",
    incidentRelativeToRelease: "unknown", changesComplete: true, rate: null });
  expect(r.changes).toHaveLength(3);
  expect(r.changes[0]?.signedSecondsFromIncident).toBeNull();
  expect(JSON.stringify(r)).not.toContain("upstream detail");
  expect(readers.traffic).not.toHaveBeenCalled();
});

it("keeps a valid rate change when the change feed is missing, without inferring a cause", async () => {
  const { investigate, readers } = fixture();
  readers.changes.mockRejectedValue(new Error("unavailable"));
  readers.traffic.mockResolvedValue({ ...series, recent: { ...series.recent, affected: 70 } });
  expect(await investigate(input, signal)).toMatchObject({
    changeSource: "unavailable", changes: [], changesComplete: false, causalAttribution: "not_established",
    rate: { deltaBasisPoints: 500, check: "observed_increase_at_threshold" },
  });
});

it("rejects duplicate aliases and avoids empty traffic windows at the lower boundary", async () => {
  const { investigate, readers } = fixture();
  readers.release.mockResolvedValue({ ...deploy, at: scope.start });
  readers.changes.mockResolvedValue({ ...changes, rows: [changes.rows[0], changes.rows[0]] });
  expect(await investigate(input, signal)).toMatchObject({
    trafficSource: "no_baseline_window", changeSource: "invalid", changes: [], changesComplete: false,
  });
  expect(readers.traffic).not.toHaveBeenCalled();
});

it("rejects scope overrides and stops before the dependent read on cancellation", async () => {
  const { investigate, readers } = fixture();
  await expect(investigate({ ...input, project: "other" }, signal)).rejects.toThrow();
  await expect(investigate(input, AbortSignal.abort())).rejects.toThrow();
  for (const fn of Object.values(readers)) expect(fn).not.toHaveBeenCalled();
  const controller = new AbortController();
  readers.incident.mockImplementation(async () => { controller.abort(); return event; });
  await expect(investigate(input, controller.signal)).rejects.toThrow();
  expect(readers.traffic).not.toHaveBeenCalled();
});
