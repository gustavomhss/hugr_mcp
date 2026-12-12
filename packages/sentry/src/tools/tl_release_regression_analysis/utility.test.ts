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
