import { inspectRelease } from "./collect.js";
import { expect, it } from "vitest";
import { ReadFailure, record, replay } from "../../../../runtime/test/utility/replay.js";
import { releaseRegressionAnalysisHandler } from "./handler.js";

const cases = [
  ["timeout", "no_data", "timeout"],
  ["not_found", "no_data", "no_data"],
  ["unavailable", "no_data", "unavailable"],
] as const;

it.each(cases)("legacy release / %s", async (reason, legacy, required) => {
  const source = replay([{
    path: "/organizations/demo/releases/1.0/", result: new ReadFailure(reason),
  }]);
  const ctx = { provider: source } as unknown as Parameters<typeof releaseRegressionAnalysisHandler>[1];
  const result = await releaseRegressionAnalysisHandler(
    { organization_slug: "demo", version: "1.0" }, ctx,
  ).then(() => "unexpected_success", (err: unknown) =>
    err instanceof Error && "code" in err ? String(err.code) : "unexpected_error");
  record("release/" + reason, result, legacy, required, source.verify());
});

it.each(cases)("candidate release / %s", async (reason, _legacy, required) => {
  const source = replay([{
    path: "/organizations/demo/releases/1.0/", result: new ReadFailure(reason),
  }]);
  const result = await inspectRelease(source, {
    organization: "demo", version: "1.0", project: "api",
  }, new AbortController().signal);
  expect(result).toEqual({ state: required, source: "release" });
  expect(source.verify()).toBe(1);
});

const scope = { organization: "demo", version: "1.0", project: "api" };
const release = { path: "/organizations/demo/releases/1.0/", result: { version: "1.0", projects: [{ slug: "api" }] } };
const sample = { ...scope, complete: true, distinctIssues: 0 };

it.each([
  [{ ...sample, distinctIssues: 1 }, sample, 1],
  [{ ...sample, distinctIssues: 10000 }, sample, 10000],
  [sample, { ...sample, distinctIssues: 12 }, -12],
  [sample, { ...sample, complete: false }, null],
  [sample, { ...sample, project: "other" }, null],
  [sample, new ReadFailure("timeout"), null],
  [new Error("private detail"), sample, null],
  [{ ...sample, distinctIssues: -1 }, sample, null],
] as const)("compares matching complete release aggregates %j / %j", async (a, b, delta) => {
  const source = replay([
    release,
    { path: "/organizations/demo/issues/", query: { project: "api", query: "firstRelease:1.0" }, result: a },
    { path: release.path + "resolved/", query: { project: "api" }, result: b },
  ]);
  const result = await inspectRelease(source, scope, new AbortController().signal);
  expect(result).toMatchObject({ state: delta === null ? "incomplete" : "compared", delta });
  expect(JSON.stringify(result)).not.toContain("private detail");
  expect(source.verify()).toBe(3);
});

const issue = { id: "one", project: "api" };
const terminal = { ...scope, issues: [issue], complete: true, next: null };
const initial = { path: "/organizations/demo/issues/", query: { project: "api", query: "firstRelease:1.0" },
  result: { ...terminal, complete: false, next: "p2" } };
const resolved = { path: release.path + "resolved/", query: { project: "api" }, result: terminal };
it.each([
  [{ ...terminal, issues: [issue, { ...issue, id: "two" }] }, "complete", 2, 1],
  [{ ...terminal, issues: [{ ...issue, project: "other" }] }, "scope_mismatch", null, null],
  [{ ...terminal, organization: "other" }, "scope_mismatch", null, null],
  [{ ...terminal, complete: false }, "partial", 1, null],
  [initial.result, "partial", 1, null],
  [new ReadFailure("timeout"), "partial", 1, null],
  [sample, "partial", 1, null],
] as const)("deduplicates within a source and withholds ambiguous deltas %j", async (result, state, count, delta) => {
  const source = replay([release, initial, resolved, {
    path: initial.path, query: { ...initial.query, cursor: "p2" }, result,
  }]);
  expect(await inspectRelease(source, scope, new AbortController().signal)).toMatchObject({
    created: { state, count }, resolved: { state: "complete", count: 1 }, delta,
  });
  expect(source.verify()).toBe(4);
});

it("never follows a fifth page or publishes a delta from the bounded subset", async () => {
  const source = replay([release, initial, resolved, ...[2, 3, 4].map(i => ({
    path: initial.path, query: { ...initial.query, cursor: "p" + i },
    result: { ...initial.result, issues: [{ ...issue, id: "issue" + i }], next: "p" + (i + 1) },
  }))]);
  expect(await inspectRelease(source, scope, new AbortController().signal)).toMatchObject({
    created: { state: "partial", count: 4, reason: "page_limit" }, delta: null,
  });
  expect(source.verify()).toBe(6);
});
