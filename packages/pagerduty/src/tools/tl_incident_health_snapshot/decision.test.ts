import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = input.parse({ incidentId: "I", minimumStableMinutes: 30 });
function row(start: number, end: number, state = "operational", serviceId = "web") {
  return { serviceId, start, end, state };
}
const base = {
  incidentId: "I", openedAt: 35400, cutoff: 38400,
  servicesComplete: true, historyComplete: true, services: [{ serviceId: "web" }],
};
const down = row(35400, 36000, "impacted");
function run(intervals: ReturnType<typeof row>[], overrides = {}) {
  return answer.parse(analyze(query, source.parse({ ...base, intervals, ...overrides })));
}

it("counts only 15 minutes after the 10:20 relapse and 10:25 recovery at 10:40", () => {
  const rows = [row(37500, 38400), down, row(36000, 37200), row(37200, 37500, "impacted")];
  const result = run(rows);
  expect(result).toEqual({ coverage: "complete", jointRecovery: {
    atCutoff: "waiting", requiredSeconds: 1800, sharedOperationalSeconds: 900,
    remainingIfUninterrupted: 900, limitingServices: ["web"], impactedAtObservation: [],
  }, services: [{
    serviceId: "web", decision: "too_short", observedOperationalSince: 37500,
    impactIntervals: [{ start: 35400, end: 36000 }, { start: 37200, end: 37500 }],
    continuousSeconds: 900, relapseTimes: [37200], uncertainIntervals: [],
  }] });
  expect(run([...rows].reverse().concat(rows))).toEqual(result);
});

it("clips intervals to the incident and combines adjacent and overlapping periods at equality", () => {
  const rows = [row(0, 36600, "impacted"), row(36600, 37000), row(37000, 38000), row(37900, 40000), row(38400, 39000, "impacted")];
  expect(run(rows).services[0]).toMatchObject({ decision: "stable", continuousSeconds: 1800 });
  expect(run(rows, { cutoff: 38399 }).services[0]?.decision).toBe("too_short");
});

it.each(["gap", "unknown", "conflict"])("does not bridge a one-second %s", reason => {
  const interruption = reason === "gap" ? [] : reason === "unknown" ? [row(37000, 37001, "unknown")]
    : [row(37000, 37001, "impacted"), row(37000, 37001)];
  expect(run([down, row(36000, 37000), ...interruption, row(37001, 38400)])).toMatchObject({
    coverage: "partial", services: [{ decision: "inconclusive", continuousSeconds: 1399,
      uncertainIntervals: [{ start: 37000, end: 37001, reason }] }],
  });
});

it("reports a past gap separately from a sufficient recent interval", () => {
  expect(run([down, row(36600, 38400)])).toMatchObject({ coverage: "partial", services: [{ decision: "stable", continuousSeconds: 1800 }] });
});

it("distinguishes incomplete history, absent prior impact and stale observations", () => {
  expect(run([down, row(36000, 38400)], { historyComplete: false }).services[0]?.decision).toBe("inconclusive");
  expect(run([row(35400, 38400)]).services[0]?.decision).toBe("inconclusive");
  expect(run([down, row(36000, 38399)]).services[0]).toMatchObject({ decision: "inconclusive", continuousSeconds: null });
  expect(run([], { services: [] })).toEqual({ coverage: "partial", services: [] });
});

it("joins by service and keeps missing histories and incomplete rosters visible", () => {
  expect(run([down, row(36000, 38400), row(35400, 38400, "impacted", "db")], {
    services: [{ serviceId: "web" }, { serviceId: "db" }, { serviceId: "jobs" }], servicesComplete: false,
  })).toMatchObject({ coverage: "partial", services: [
    { serviceId: "db", decision: "impacted" },
    { serviceId: "jobs", decision: "inconclusive", uncertainIntervals: [{ start: 35400, end: 38400, reason: "gap" }] },
    { serviceId: "web", decision: "stable" },
  ] });
  expect(run([down], { incidentId: "other" })).toEqual({ coverage: "scope_mismatch", services: [] });
});

it("rejects malformed selectors, windows, references and oversized histories", () => {
  expect(input.safeParse({ ...query, incidentId: "../foo" }).success).toBe(false);
  expect(input.safeParse({ ...query, minimumStableMinutes: 0 }).success).toBe(false);
  expect(() => run([row(1, 1)])).toThrow();
  expect(() => run([row(1, 2, "unknown", "other")])).toThrow();
  expect(() => run([down], { services: [...base.services, ...base.services] })).toThrow();
  expect(() => run([down], { cutoff: base.openedAt })).toThrow();
  expect(() => run(Array(33).fill(down))).toThrow();
});

it("uses the latest recovery across the entire roster and keeps later impacts separate", () => {
  const rows = [down, row(36000, 38400), ...["cache", "db"].flatMap(service => [
    row(35400, 36600, "impacted", service), row(36600, 38400, "operational", service),
  ])];
  const options = { services: ["web", "db", "cache"].map(serviceId => ({ serviceId })),
    current: { observedAt: 38401, rows: [{ serviceId: "web", status: "impacted" }] } };
  const joint = run(rows, options).jointRecovery;
  expect(joint).toEqual({ atCutoff: "sustained", requiredSeconds: 1800, sharedOperationalSeconds: 1800,
    remainingIfUninterrupted: 0, limitingServices: ["cache", "db"], impactedAtObservation: ["web"] });
  expect(run(rows, { ...options, cutoff: 38399 }).jointRecovery).toEqual({
    ...joint, atCutoff: "waiting", remainingIfUninterrupted: 1, sharedOperationalSeconds: 1799,
  });
  for (const override of [{ servicesComplete: false }, { historyComplete: false }]) {
    expect(run(rows, { ...options, ...override }).jointRecovery).toMatchObject({
      atCutoff: "unknown", remainingIfUninterrupted: null, sharedOperationalSeconds: null, limitingServices: [],
    });
  }
  expect(run(rows.slice(0, -1), options).jointRecovery?.atCutoff).toBe("unknown");
  expect(run([row(35400, 38400, "impacted")], { servicesComplete: false }).jointRecovery).toMatchObject({
    atCutoff: "impacted", limitingServices: ["web"], remainingIfUninterrupted: null,
  });
});
