// Same synthetic observations for the server and client calculation paths.
import { releaseHealthPilot } from "./delivery.js";
import { callPilot } from "./operator.js";
import { operatorView } from "./operator-view.js";
import { ReadFailure, type Read, replay } from "./replay.js";

const start = "2026-11-01T00:00:00Z", end = "2026-11-01T02:00:00Z";
export const policy = { organization: "shop", project: "checkout", projectId: 42, environment: "prod", start, end };
export const args = { baseline: "app@1", version: "app@2+abc" };
const project = { id: 42, slug: "checkout" };
const query = 'release:["app@1","app@2+abc"]';
function cohort(release: string, n: number, rate: number | null) {
  return { by: { project: 42, environment: "prod", release },
    totals: { "sum(session)": n, "crash_rate(session)": rate },
    series: { "sum(session)": [n / 2, n / 2], "crash_rate(session)": [rate, rate] } };
}
const baseline = cohort(args.baseline, 100, 0.01);
function sessions(n: number, rate: number | null) {
  return { start, end, query, intervals: [start, "2026-11-01T01:00:00Z"],
    groups: [baseline, cohort(args.version, n, rate)] };
}
function script(health: unknown, links: number | Error = 1, newGroups = 1): Read[] {
  return [
    { path: "/api/0/organizations/shop/releases/app%402%2Babc/", query: { project: "42" },
      result: { version: args.version, projects: [{ ...project, newGroups }], authors: ["private"] } },
    { path: "/api/0/projects/shop/42/releases/app%402%2Babc/resolved/",
      result: typeof links === "number" ? Array.from({ length: links }, (_, i) =>
        ({ id: String(i + 1), project, title: "private" })) : links },
    { path: "/api/0/organizations/shop/sessions/", query: { project: "42", environment: "prod",
      start, end, interval: "1h", per_page: "3", query, field: ["sum(session)", "crash_rate(session)"],
      groupBy: ["project", "environment", "release"] }, result: health },
  ];
}
const first = script(null)[0]!;
export const cases = {
  traffic: script(sessions(1000, 0.01)),
  highActivity: script(sessions(1000, 0.01), 10_000, 10_000),
  higher: script(sessions(100, 0.03), 0, 0),
  lower: script(sessions(2000, 0.005), 0, 200),
  missingVersion: script({ ...sessions(100, 0.03), groups: [baseline] }),
  gap: script({ ...sessions(100, 0.03), intervals: [start] }),
  noTraffic: script(sessions(0, null)),
  linksTimeout: script(sessions(100, 0.03), new ReadFailure("timeout")),
  statsTimeout: script(new ReadFailure("timeout")),
  absent: [{ ...first, result: new ReadFailure("not_found") }],
  unavailable: [{ ...first, result: new ReadFailure("timeout") }],
};

export async function replayHealth(reads: Read[], mode: "composite" | "batch") {
  const source = replay(reads);
  const tool = releaseHealthPilot(source, policy, mode);
  const name = mode === "composite" ? "compare_release_health" : "read_release_health";
  const view = operatorView({ name, policy, args });
  const result = await callPilot(tool, args);
  view.capture(result, tool.descriptor.name, args);
  return { result, display: view.current(), reads: source.verify(), bytes: Buffer.byteLength(JSON.stringify(result.content)) };
}
