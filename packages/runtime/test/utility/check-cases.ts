import type { Read } from "./replay.js";

export const target = { projectId: "p1", deploymentId: "d1", branch: "main", required: ["tests"], alias: "shop.invalid" };

export function checkReads(conclusion: string): Read[] {
  const deployment = { path: "/v13/deployments/" + target.deploymentId };
  const checks = { path: "/v1/deployments/" + target.deploymentId + "/checks" };
  const alias = { path: "/v4/aliases/" + target.alias };
  return [
    { ...deployment, result: { id: "d1", projectId: "p1", state: "READY", target: "production", meta: { githubCommitRef: "main" } } },
    { ...checks, result: { complete: true, checks: conclusion === "missing" ? [] : [
      { id: "c1", name: "tests", status: "completed", blocking: true, conclusion },
    ] } },
    { ...alias, result: { alias: "shop.invalid", deploymentId: "d0", projectId: "p1" } },
  ];
}
