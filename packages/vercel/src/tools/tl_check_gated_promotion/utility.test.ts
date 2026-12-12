import { inspectChecks } from "./collect.js";
import { expect, it } from "vitest";
import { record, replay } from "../../../../runtime/test/utility/replay.js";
import { checkGatedPromotionHandler } from "./handler.js";

// Policy for this exercise: the named tests check is required, with no waiver.
const cases = [
  ["empty", "PASS", "UNKNOWN"],
  ["skipped", "PASS", "BLOCK"],
  ["canceled", "PASS", "BLOCK"],
  ["registered", "PASS", "BLOCK"],
  ["running", "BLOCK", "BLOCK"],
  ["succeeded", "PASS", "PASS"],
  ["failed", "BLOCK", "BLOCK"],
] as const;

function sourceFor(state: typeof cases[number][0], pilot: boolean) {
  const started = state === "registered" || state === "running";
  const deployment = {
    id: "d1", state: "READY", target: "production", projectId: "p1", url: "demo.invalid",
    createdAt: 1700000000000, readyAt: 1700000010000, buildingAt: 1700000001000,
    meta: { githubCommitRef: "main" },
  };
  const checks = state === "empty" ? [] : [{
    id: "c1", name: "tests", status: started ? state : "completed",
    conclusion: started ? null : state, blocking: true, createdAt: 1700000000000,
    completedAt: started ? null : 1700000008000, rerequestable: false, detailsUrl: null,
  }];
  if (pilot) return replay([
    { path: "/v13/deployments/d1", result: deployment },
    { path: "/v1/deployments/d1/checks", result: { checks, complete: true } },
  ]);
  return replay([
    { path: "/v6/deployments", query: { projectId: "p1", target: "production", limit: "5" },
      result: { deployments: [deployment] } },
    { path: "/v13/deployments/d1", result: deployment },
    { path: "/v1/deployments/d1/checks", result: { checks } },
    ...(["running", "failed"].includes(state)
      ? [{ path: "/v1/deployments/d1/checks/c1", result: null }] : []),
    { path: "/v4/aliases/demo.invalid", result: { deploymentId: "d0", alias: "demo.invalid" } },
    { path: "/v2/deployments/d1/aliases", result: { aliases: [] } },
  ]);
}

it.each(cases)("legacy promotion / %s", async (state, legacy, required) => {
  const source = sourceFor(state, false);
  const ctx = { provider: source } as unknown as Parameters<typeof checkGatedPromotionHandler>[1];
  const { content } = await checkGatedPromotionHandler({
    project_id: "p1", deployment_id: "d1", mode: "pre_promotion", branch: "main", alias: "demo.invalid",
  }, ctx);
  const observed = content.match(/^Verdict: (\w+)$/m)?.[1] ?? "missing";
  record("promotion/" + state, observed, legacy, required, source.verify());
});

it.each(cases)("candidate promotion / %s", async (state, _legacy, required) => {
  const source = sourceFor(state, true);
  const result = await inspectChecks(source, {
    projectId: "p1", deploymentId: "d1", branch: "main", required: ["tests"],
  }, new AbortController().signal);
  expect(result.verdict).toBe(required);
  expect(source.verify()).toBe(2);
});

const policy = { projectId: "p1", deploymentId: "d1", branch: "main", required: ["tests"] };
const target = {
  id: "d1", projectId: "p1", target: "production", state: "READY", meta: { githubCommitRef: "main" },
};
const positive = { id: "c1", name: "tests", status: "completed", conclusion: "succeeded", blocking: true };

it.each([
  { projectId: "other" }, { id: "other" }, { meta: { githubCommitRef: "other" } }, { target: "preview" },
])("refuses mismatched deployment context %j", async patch => {
  const source = replay([{ path: "/v13/deployments/d1", result: { ...target, ...patch } }]);
  expect(await inspectChecks(source, policy, new AbortController().signal))
    .toEqual({ verdict: "UNKNOWN", reason: "identity_mismatch" });
  expect(source.verify()).toBe(1);
});

it.each([
  [{ checks: [positive], complete: false }, "UNKNOWN"],
  [{ checks: [positive] }, "UNKNOWN"],
  [{ checks: [positive, positive], complete: true }, "UNKNOWN"],
  [{ checks: [positive, { ...positive, id: "c2" }], complete: true }, "UNKNOWN"],
  [{ checks: [positive, { ...positive, id: "c2", name: "lint", conclusion: "failed" }], complete: true }, "BLOCK"],
  [{ checks: [positive, { ...positive, id: "c2", name: "lint", blocking: null }], complete: true }, "UNKNOWN"],
] as const)("never infers success from partial or ambiguous checks %j", async (result, verdict) => {
  const source = replay([
    { path: "/v13/deployments/d1", result: target }, { path: "/v1/deployments/d1/checks", result },
  ]);
  expect(await inspectChecks(source, policy, new AbortController().signal)).toMatchObject({ verdict });
  expect(source.verify()).toBe(2);
});

const branch = { projectId: "p1", branch: "main", required: ["tests"], alias: "shop.invalid" };
const latest = { ...target, createdAt: 20 };
const lookup = { path: "/v6/deployments", query: { projectId: "p1", target: "production", limit: "100" } };
it.each([
  [{ complete: false, deployments: [latest] }, "incomplete_selection"],
  [{ complete: true, deployments: [latest, { ...latest, id: "d2" }] }, "ambiguous_branch"],
  [{ complete: true, deployments: [latest, latest] }, "incomplete_selection"],
  [{ complete: true, deployments: [{ ...latest, projectId: "other" }] }, "branch_not_found"],
] as const)("rejects ambiguous branch selection %j", async (result, reason) => {
  const source = replay([{ ...lookup, result }]);
  expect(await inspectChecks(source, branch, new AbortController().signal)).toEqual({ verdict: "UNKNOWN", reason });
  expect(source.verify()).toBe(1);
});
it.each([
  [{ projectId: "p1", deploymentId: "d1", alias: "shop.invalid" }, "selected", "PASS"],
  [{ projectId: "p1", deploymentId: "d0", alias: "shop.invalid" }, "other", "PASS"],
  [{ projectId: "p2", deploymentId: "d1", alias: "shop.invalid" }, "identity_mismatch", "UNKNOWN"],
  [null, "malformed", "UNKNOWN"],
] as const)("keeps the serving alias distinct from check verdict %j", async (result, routing, verdict) => {
  const source = replay([
    { ...lookup, result: { complete: true, deployments: [
      { ...latest, id: "d0", createdAt: 10 }, latest,
      { ...latest, id: "d2", createdAt: 30, meta: { githubCommitRef: "preview" } },
    ] } },
    { path: "/v13/deployments/d1", result: target },
    { path: "/v1/deployments/d1/checks", result: { complete: true, checks: [positive] } },
    { path: "/v4/aliases/shop.invalid", result },
  ]);
  expect(await inspectChecks(source, branch, new AbortController().signal))
    .toMatchObject({ verdict, routing, deploymentId: "d1" });
  expect(source.verify()).toBe(4);
});

it("bounds detail reads, reports stale checks and withholds unrelated fields", async () => {
  const checks = ["tests", "a", "b", "c"].map(name => ({
    ...positive, id: name, name, conclusion: "failed",
  }));
  const source = replay([
    { path: "/v13/deployments/d1", result: target },
    { path: "/v1/deployments/d1/checks", result: { complete: true, checks } },
    ...checks.slice(1).map(check => ({ path: "/v1/deployments/d1/checks/" + check.id, result: {
      ...check, deploymentId: check.name === "a" ? "other" : "d1", completedAt: 12,
      conclusion: check.name === "b" ? "succeeded" : "failed", privateText: "do not copy",
    } })),
  ]);
  const result = await inspectChecks(source, policy, new AbortController().signal, true);
  expect(result).toMatchObject({ verdict: "BLOCK", omittedDetails: 1, details: [
    { name: "a", state: "identity_mismatch" }, { name: "b", state: "changed" },
    { name: "c", state: "matched", conclusion: "failed", completedAt: 12 },
  ] });
  expect(JSON.stringify(result)).not.toContain("do not copy");
  expect(source.verify()).toBe(5);
});
