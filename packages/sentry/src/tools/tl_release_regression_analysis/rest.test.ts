import { expect, it, vi } from "vitest";
import { releaseReader, reviewHealth } from "./rest.js";

const start = "2026-01-01T00:00:00Z", middle = "2026-01-01T01:00:00Z", end = "2026-01-01T02:00:00Z";
const policy = { organization: "demo", project: "api", projectId: 17, environment: "prod", start, end };
const args = { baseline: "app@1", version: "app@2+123" };
const project = { id: 17, slug: "api", newGroups: 1 };
const release = { version: args.version, projects: [project], newGroups: 999, authors: ["private"] };
const row = { id: "1", project: { id: "17", slug: "api" }, title: "private" };
const group = (release: string, sessions: number, rate: number | null) => ({
  by: { project: 17, release, environment: "prod" },
  totals: { "sum(session)": sessions, "crash_rate(session)": rate },
  series: { "sum(session)": [sessions, 0] },
});
const base = group(args.baseline, 100, 0.02), current = group(args.version, 1000, 0.01);
const data = { start, end, intervals: [start, middle], query: 'release:["app@1","app@2+123"]', groups: [current, base] };
const signal = new AbortController().signal;

function script(...values: unknown[]) {
  const get = vi.fn(async () => {
    const next = values.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  return { get, read: releaseReader({ get }, policy) };
}
async function evaluate(sessions: unknown, links: unknown = [row]) {
  const { read, get } = script(release, links, sessions);
  const raw = await read(args, signal);
  expect(get).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(raw)).not.toContain("private");
  return reviewHealth(policy, args, raw);
}

it("binds project, version and period, strips extra fields and compares by identity", async () => {
  const { read } = script(release, [row], data);
  const raw = await read(args, signal);
  expect(reviewHealth(policy, args, raw)).toEqual({
    answer: "lower_crash_rate", changePercentagePoints: -1,
    rates: { baseline: { sessions: 100, crashRate: 0.02 }, candidate: { sessions: 1000, crashRate: 0.01 } },
    issues: { newGroups: 1, resolutionLinks: { state: "observed", count: 1 } },
  });
  expect(reviewHealth({ ...policy, environment: "dev" }, args, raw)).toBeNull();
  expect(reviewHealth(policy, { ...args, baseline: "app@3" }, raw)).toBeNull();
  expect(reviewHealth(policy, args, { ...raw, unexpected: true })).toBeNull();
});

it.each([
  { version: "other" }, { projects: [project, project] }, { projects: [] },
  { projects: [{ ...project, id: 18 }] }, { projects: [{ ...project, slug: "other" }] },
])("stops on a mismatched release %j", async change => {
  const { read, get } = script({ ...release, ...change });
  expect(reviewHealth(policy, args, await read(args, signal))?.answer).toBe("release_scope_mismatch");
  expect(get).toHaveBeenCalledTimes(1);
});

it.each([
  [{ start: middle }, "window_mismatch"], [{ end: middle }, "window_mismatch"],
  [{ intervals: [start] }, "window_mismatch"], [{ intervals: [middle, start] }, "window_mismatch"],
  [{ intervals: [start, start] }, "window_mismatch"], [{ query: "" }, "scope_mismatch"],
  [{ groups: [base] }, "incomplete"], [{ groups: [] }, "incomplete"],
  [{ groups: [base, base] }, "duplicate"], [{ groups: [base, current, current] }, "malformed"],
  [{ groups: [base, { ...current, by: { ...current.by, environment: "dev" } }] }, "scope_mismatch"],
  [{ groups: [base, { ...current, by: { ...current.by, project: 20 } }] }, "scope_mismatch"],
  [{ groups: [base, group("other", 100, 0.1)] }, "scope_mismatch"],
  [{ groups: [base, { ...current, series: { "sum(session)": [500, 100] } }] }, "incomplete"],
  [{ groups: [base, { ...current, series: { "sum(session)": [1000] } }] }, "incomplete"],
  [{ groups: [base, group(args.version, -1, 0.1)] }, "malformed"],
  [{ groups: [base, group(args.version, 100, 1.01)] }, "malformed"],
  [{ groups: [base, group(args.version, 100, -0.1)] }, "malformed"],
] as const)("refuses a rate comparison when coverage is invalid (%#)", async (change, reason) => {
  expect(await evaluate({ ...data, ...change })).toMatchObject({
    answer: "sessions_" + reason, rates: null, issues: { newGroups: 1 },
  });
});

it.each([[0, 0], [10, null]] as const)("keeps missing denominators or rates distinct (%#)", async (n, rate) => {
  expect(await evaluate({ ...data, groups: [base, group(args.version, n, rate)] }))
    .toMatchObject({ answer: "rate_unavailable", rates: { candidate: { sessions: n, crashRate: rate } } });
});

it.each([
  [[row, row], "duplicate"], [[{ ...row, project: { id: 18, slug: "api" } }], "scope_mismatch"],
  [{ issues: [row], next: "private" }, "malformed"], [Array(10_001).fill(row), "malformed"],
  [Object.assign(new Error("private"), { reason: "rate_limited" }), "rate_limited"],
] as const)("never treats an uncertain association count as zero (%#)", async (links, state) => {
  expect(await evaluate(data, links)).toMatchObject({
    answer: "lower_crash_rate", issues: { newGroups: 1, resolutionLinks: { state } },
  });
});

it("does not substitute the organization total for absent project counts", async () => {
  const { read } = script({ ...release, projects: [{ ...project, newGroups: null }] }, [], data);
  expect(reviewHealth(policy, args, await read(args, signal))?.issues)
    .toEqual({ newGroups: null, resolutionLinks: { state: "observed", count: 0 } });
});

it("rejects invalid scopes, identical versions and query fragments before reading", async () => {
  const { read, get } = script();
  for (const extra of [{ projectId: -1 }, { end: start }, { end: "2026-02-01T00:00:00Z" },
    { start: "2026-01-01T00:30:00Z" }]) expect(() => releaseReader({ get }, { ...policy, ...extra })).toThrow();
  for (const version of [args.baseline, "..", "bad,version", "other OR release:x"]) {
    await expect(read({ ...args, version }, signal)).rejects.toThrow();
  }
  expect(get).not.toHaveBeenCalled();
});

it("stops on cancellation before reading release health", async () => {
  const controller = new AbortController();
  const get = vi.fn().mockResolvedValueOnce(release).mockImplementationOnce(async () => {
    controller.abort();
    return [];
  });
  await expect(releaseReader({ get }, policy)(args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(2);
});

it("retains a lone candidate without inventing the baseline", async () => {
  expect(await evaluate({ ...data, groups: [current] })).toMatchObject({
    answer: "sessions_incomplete", rates: null, available: { candidate: { sessions: 1000, crashRate: 0.01 } },
  });
});
