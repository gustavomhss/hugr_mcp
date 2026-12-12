import { expect, it, vi } from "vitest";
import { restDeploymentReader, reviewRuns } from "./rest.js";

const teamId = "team_1", projectId = "prj_1", deploymentId = "dpl_1", alias = "shop.invalid";
const policy = { teamId, projectId, branch: "main", alias, requiredCheckIds: ["test_id"] };
const input = { deploymentId };
const deployment = { id: deploymentId, projectId, ownerId: teamId, readyState: "READY", target: "production",
  meta: { githubCommitRef: "main", hidden: "private" } };
const run = { id: "run1", name: "tests", checkId: "test_id", deploymentId, ownerId: teamId, projectId,
  status: "completed", conclusion: "succeeded", blocks: "deployment-promotion", output: { text: "private" } };
const route = { deploymentId, projectId, alias, protectionBypass: "private" };
const signal = new AbortController().signal;

function script(...records: unknown[]) {
  const get = vi.fn(async () => {
    const r = records.shift();
    if (r instanceof Error) throw r;
    return r;
  });
  return { get, read: restDeploymentReader({ get }, policy) };
}

async function evaluate(checks: unknown, a: unknown = route, d: unknown = deployment) {
  const { get, read } = script(d, checks, a);
  const evidence = await read(input, signal);
  expect(JSON.stringify(evidence)).not.toContain("private");
  expect(get).toHaveBeenCalledTimes(3);
  return reviewRuns(policy, input, evidence);
}

it("binds the operator policy, includes team scope on every read and never lists deployments", async () => {
  const get = vi.fn().mockResolvedValueOnce(deployment).mockResolvedValueOnce({ runs: [run] }).mockResolvedValueOnce(route);
  const copy = structuredClone(policy);
  const read = restDeploymentReader({ get }, copy);
  copy.alias = "elsewhere.invalid";
  await expect(read({ ...input, alias: copy.alias }, signal)).rejects.toThrow();
  await expect(read({ deploymentId: "../another" }, signal)).rejects.toThrow();
  const evidence = await read(input, signal);
  expect(get.mock.calls).toEqual([
    ["/v13/deployments/dpl_1", { teamId }, signal],
    ["/v2/deployments/dpl_1/check-runs", { teamId }, signal],
    ["/v4/aliases/shop.invalid", { teamId, projectId }, signal],
  ]);
  expect(reviewRuns(policy, input, evidence)?.answer).toBe("PASS/selected");
  expect(reviewRuns(copy, input, evidence)).toBeNull();
  expect(reviewRuns(policy, { deploymentId: "dpl_2" }, evidence)).toBeNull();
  expect(reviewRuns({ ...policy, requiredCheckIds: ["other"] }, input, evidence)?.answer).toBe("UNKNOWN/selected");
});

it.each([
  { id: "elsewhere" }, { projectId: "other" }, { ownerId: "other" }, { target: "staging" },
  { meta: { githubCommitRef: "dev" } }, { gitSource: { ref: "dev" } }, { project: { id: "other" } },
  { team: { id: "other" } }, { readyState: undefined, state: "READY" },
])("stops at an invalid deployment %j", async change => {
  const { read, get } = script({ ...deployment, ...change });
  const data = await read(input, signal);
  expect(reviewRuns(policy, input, data)).toMatchObject({ answer: "UNKNOWN/unavailable",
    stages: { checks: "skipped", alias: "skipped" } });
  expect(get).toHaveBeenCalledTimes(1);
});

it.each([
  [{ runs: [] }, "UNKNOWN"],
  [{ checks: [run], complete: true }, "UNKNOWN"],
  [{ runs: [run], pagination: { next: "page" } }, "UNKNOWN"],
  [{ runs: Array.from({ length: 101 }, (_, id) => ({ ...run, id: "run" + id })) }, "UNKNOWN"],
  [{ runs: [run, run] }, "UNKNOWN"],
  [{ runs: [{ ...run, checkId: "not_required" }] }, "UNKNOWN"],
  [{ runs: [run, { ...run, id: "retry" }] }, "UNKNOWN"],
  [{ runs: [run, { ...run, id: "unbound", checkId: undefined }] }, "UNKNOWN"],
  [{ runs: [run, { ...run, id: "extra", checkId: "extra", blocks: undefined }] }, "UNKNOWN"],
  [{ runs: [run, { ...run, id: "extra", checkId: "extra", conclusion: "failed" }] }, "BLOCK"],
  [{ runs: [run, { ...run, id: "extra", checkId: "extra", blocks: "none", conclusion: "failed" }] }, "PASS"],
  [{ runs: [{ ...run, projectId: "elsewhere" }] }, "UNKNOWN"],
  [{ runs: [{ ...run, ownerId: "elsewhere" }] }, "UNKNOWN"],
  [{ runs: [{ ...run, deploymentId: "elsewhere" }] }, "UNKNOWN"],
  [{ runs: [{ ...run, taskSummary: { succeeded: 1, failed: 1, pending: 0, total: 2 } }] }, "BLOCK"],
  [{ runs: [{ ...run, status: "queued", conclusion: undefined }] }, "BLOCK"],
  [{ runs: [{ ...run, status: "running" }] }, "BLOCK"],
  [{ runs: [{ ...run, conclusion: "neutral" }] }, "BLOCK"],
  [{ runs: [{ ...run, conclusion: "skipped" }] }, "BLOCK"],
  [{ runs: [{ ...run, conclusion: "timeout" }] }, "BLOCK"],
  [{ runs: [{ ...run, conclusion: "failed" }] }, "BLOCK"],
  [{ runs: [{ ...run, conclusion: "canceled" }] }, "BLOCK"],
  [{ runs: [{ ...run, projectId: undefined, blocks: undefined }] }, "PASS"],
] as const)("uses stable IDs, bounds and current conclusions (%#)", async (checks, verdict) => {
  expect((await evaluate(checks))?.answer).toBe(verdict + "/selected");
});

it.each([
  { alias: "other.invalid" }, { projectId: "elsewhere" }, { deploymentId: null }, { deletedAt: 1 },
  { redirect: "other.invalid" }, { microfrontends: {} }, { deployment: { id: "old" } },
])("keeps non-direct or inconsistent routing unresolved %j", async change => {
  expect((await evaluate({ runs: [run] }, { ...route, ...change }))?.answer).toBe("UNKNOWN/unavailable");
});

it.each([
  [{ readySubstate: "STAGED" }, "UNKNOWN/unavailable"],
  [{ readySubstate: "ROLLING" }, "UNKNOWN/unavailable"],
  [{ checksState: "running" }, "UNKNOWN/selected"],
  [{ checksState: "completed", checksConclusion: "failed" }, "UNKNOWN/selected"],
  [{ readyState: "ERROR" }, "BLOCK/unavailable"],
] as const)("rejects conflicting deployment summaries %j", async (extra, expected) => {
  expect((await evaluate({ runs: [run] }, route, { ...deployment, ...extra }))?.answer).toBe(expected);
});

it("preserves a known blocker during an alias failure and a known route during a checks failure", async () => {
  const failure = Object.assign(new Error("private"), { reason: "rate_limited" });
  expect(await evaluate({ runs: [{ ...run, conclusion: "failed" }] }, failure))
    .toMatchObject({ answer: "BLOCK/unavailable", stages: { alias: "rate_limited" } });
  expect(await evaluate(failure)).toMatchObject({ answer: "UNKNOWN/selected", stages: { checks: "rate_limited" } });
});

it("cancels before the alias lookup", async () => {
  const c = new AbortController();
  const get = vi.fn().mockResolvedValueOnce(deployment).mockImplementationOnce(async () => {
    c.abort();
    return { runs: [run] };
  });
  await expect(restDeploymentReader({ get }, policy)(input, c.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(2);
});
