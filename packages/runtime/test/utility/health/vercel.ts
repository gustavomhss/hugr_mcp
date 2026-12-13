import { type Read, ReadFailure } from "../replay.js";

// https://vercel.com/docs/rest-api/checks-v2/list-check-runs-for-a-deployment
// https://openapi.vercel.sh/ (GET /v2/deployments/{deploymentId}/check-runs)
// Simulate two unpaged lists (100 runs each). Compare only selected stable check IDs.
// The host labels deployments. Neither routing, freshness nor promotion is assessed.
const args = { canaryId: "dpl_next", baselineId: "dpl_prev" };
export const host = {
  teamId: "team_store", projectId: "prj_store", ...args, checkIds: ["cart", "stock", "pay"],
};
const query = { teamId: "team_store" };
const pair = (canary: unknown, baseline: unknown): Read[] => [
  { path: "/v2/deployments/dpl_next/check-runs", query, result: canary },
  { path: "/v2/deployments/dpl_prev/check-runs", query, result: baseline },
];
const run = (deploymentId: string, checkId: string, conclusion = "succeeded") => ({
  deploymentId, id: deploymentId + "_" + checkId, checkId, ownerId: "team_store", projectId: "prj_store",
  status: "completed", conclusion, name: "private-fixture", output: { message: "private-fixture" },
});
const next = (id: string, outcome?: string) => run("dpl_next", id, outcome);
const prev = (id: string, outcome?: string) => run("dpl_prev", id, outcome);
const baseline = { runs: [prev("pay"), prev("cart"), prev("stock", "failed")] };
const passing = { runs: [next("pay"), next("cart"), next("stock"), next("optional", "failed")] };

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "canary-check-transitions", args, reads: pair({
    runs: [next("stock"), next("pay", "failed"), next("cart"), next("optional", "failed")],
  }, baseline), expected: "CANARY passed=2 failed=1 gaps=0 / PAIRED 3/3 pass-to-fail=1 fail-to-pass=1" },
  { name: "selected-passes", args, reads: pair(passing, baseline),
    expected: "CANARY passed=3 failed=0 gaps=0 / PAIRED 3/3 pass-to-fail=0 fail-to-pass=1" },
  { name: "failure-with-coverage-gaps", args, reads: pair({
    runs: [next("pay", "failed"), { ...next("cart"), status: "running", conclusion: undefined }],
  }, baseline), expected: "CANARY passed=0 failed=1 gaps=2 / PAIRED 1/3 pass-to-fail=1 fail-to-pass=0" },
  { name: "no-checks", args, reads: pair({ runs: [] }, baseline),
    expected: "CANARY passed=0 failed=0 gaps=3 / PAIRED 0/3 pass-to-fail=0 fail-to-pass=0" },
  { name: "other-project", args, reads: pair({ runs: [{ ...next("cart"), projectId: "prj_other" }] }, baseline),
    expected: "UNKNOWN/canary:scope_mismatch" },
  { name: "baseline-timeout", args, reads: pair({ runs: [next("stock", "failed")] }, new ReadFailure("timeout")),
    expected: "CANARY passed=0 failed=1 gaps=2 / UNKNOWN/baseline:timeout" },
];
