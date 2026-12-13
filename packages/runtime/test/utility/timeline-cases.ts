import { type Read, ReadFailure, replay } from "./replay.js";
import { timelinePilot, reviewTimeline } from "./timeline.js";
import { callPilot } from "./operator.js";

const start = "2026-11-01T00:00:00Z", end = "2026-11-01T04:00:00Z";
const intervals = [start, "2026-11-01T01:00:00Z", "2026-11-01T02:00:00Z", "2026-11-01T03:00:00Z"];
export const mapping = { serviceId: "PSHOP", threshold: 0.02, clockSkewSeconds: 60,
  sessions: { organization: "shop", projectId: 17, environment: "prod", start, end } };
export const incidentArgs = { incidentId: "PINC1" };
const service = { id: mapping.serviceId };
const lookup = { path: "/incidents/PINC1",
  result: { incident: { id: "PINC1", service, created_at: "2026-11-01T03:15:00Z", title: "private" } } };
const change = { id: "CA", timestamp: "2026-11-01T01:30:00Z", services: [service], summary: "private" };
const lower = 0.01, higher = 0.03;
const normal = [lower, lower, lower, higher];
function series(rates = normal, volumes = [100, 100, 1000, 1000]): Read {
  return { path: "/api/0/organizations/shop/sessions/", query: {
    project: "17", environment: "prod", start, end, interval: "1h", per_page: "2", includeTotals: "0",
    includeSeries: "1", field: ["sum(session)", "crash_rate(session)"], groupBy: ["project", "environment"],
  }, result: { start, end, query: "", intervals, groups: [{ by: { project: 17, environment: "prod" },
    series: { "sum(session)": volumes, "crash_rate(session)": rates } }] } };
}
function script(events = [change], stats = series()) {
  return { pd: [lookup, { path: "/services/PSHOP/change_events",
    query: { since: start, until: end, limit: "25", offset: "0" },
    result: { change_events: events, more: false, offset: 0, limit: 25 } }], sentry: [stats] };
}
export const timelineCases = {
  later: script(),
  earlier: script([change], series([higher, lower, lower, lower])),
  sameHour: script([change], series([lower, higher, higher, lower])),
  skew: script([{ ...change, timestamp: "2026-11-01T02:59:30Z" }]),
  concurrent: script([change, { ...change, id: "CB" }]),
  trafficOnly: script([change], series([lower, lower, lower, lower])),
  noTraffic: script([change], series(normal, [100, 0, 1000, 1000])),
  noChange: script([]),
  sessionsTimeout: script([change], { ...series(), result: new ReadFailure("timeout") }),
  changesTimeout: { pd: [lookup, { ...script().pd[1]!, result: new ReadFailure("timeout") }], sentry: [series()] },
};

export async function runTimeline(script: { pd: Read[]; sentry: Read[] }, mode: "composite" | "batch") {
  const pd = replay(script.pd), sentry = replay(script.sentry);
  const tool = timelinePilot(pd, sentry, mapping, mode);
  const result = await callPilot(tool, incidentArgs);
  const display = reviewTimeline(mapping, incidentArgs, result.structuredContent?.evidence);
  if (!display || result.isError || result.structuredContent?.answer !== (mode === "composite" ? display.answer : null)) {
    throw Error("Inconsistent incident evidence");
  }
  return { result, display, reads: pd.verify() + sentry.verify(), bytes: Buffer.byteLength(JSON.stringify(result.content)) };
}
