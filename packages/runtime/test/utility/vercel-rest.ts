// Simulate the same three GETs for each arm. The host supplies the scope in advance.
import { restDeploymentPilot } from "./delivery.js";
import { callPilot } from "./operator.js";
import { operatorView } from "./operator-view.js";
import { ReadFailure, type Read, replay } from "./replay.js";

const teamId = "team_shop", projectId = "prj_shop", alias = "shop.invalid", deploymentId = "dpl_release";
export const policy = { teamId, projectId, alias, branch: "main", requiredCheckIds: ["chk_tests"] };
export const args = { deploymentId };
const deployment = { id: deploymentId, ownerId: teamId, projectId, target: "production",
  readyState: "READY", meta: { githubCommitRef: "main", other: "private" } };
const run = { id: "run_a", checkId: "chk_tests", name: "tests", ownerId: teamId, deploymentId, projectId,
  blocks: "deployment-promotion", status: "completed", conclusion: "succeeded", output: { log: "private" },
  createdAt: 1000, updatedAt: 3000, timeout: 300, source: { kind: "webhook" } };
const link = { alias, deploymentId, projectId, created: "2026-01-01T00:00:00Z", uid: "private" };

function script(checks: unknown, route: unknown = link, value: unknown = deployment): Read[] {
  return [
    { path: "/v13/deployments/dpl_release", query: { teamId }, result: value },
    { path: "/v2/deployments/dpl_release/check-runs", query: { teamId }, result: checks },
    { path: "/v4/aliases/shop.invalid", query: { teamId, projectId }, result: route },
  ];
}
const success = { runs: [run] };
const failed = { runs: [{ ...run, conclusion: "failed" }] };
export const cases = {
  assigned: script(success),
  staged: script(success, { ...link, deploymentId: "dpl_previous" }, { ...deployment, readySubstate: "STAGED" }),
  sameName: script({ runs: [{ ...run, checkId: "chk_unrelated" }] }),
  retry: script({ runs: [run, { ...run, id: "run_b", conclusion: "failed" }] }),
  extraBlocker: script({ runs: [run, { ...run, id: "run_c", checkId: "chk_lint", conclusion: "failed" }] }),
  split: script(success, link, { ...deployment, readySubstate: "ROLLING" }),
  redirect: script(success, { ...link, redirect: "private.invalid" }),
  aliasTimeout: script(failed, new ReadFailure("timeout")),
  checksTimeout: script(new ReadFailure("timeout")),
  wrongProject: script(success, link, { ...deployment, projectId: "other" }).slice(0, 1),
};

export async function replayRuns(reads: Read[], mode: "composite" | "batch") {
  const source = replay(reads);
  const tool = restDeploymentPilot(source, policy, mode);
  const name = mode === "composite" ? "inspect_deployment_runs" : "read_deployment_runs";
  const view = operatorView({ name, policy, args });
  const result = await callPilot(tool, args);
  view.capture(result, tool.descriptor.name, args);
  return { result, display: view.current(), reads: source.verify(), bytes: Buffer.byteLength(JSON.stringify(result.content)) };
}
