import { type Read, ReadFailure } from "../replay.js";

// https://vercel.com/docs/rest-api/deployments/list-deployments
// https://openapi.vercel.sh/ (GET /v7/deployments, numeric buildingAt and ready)
// One production READY page (31 max) in a host-approved creation window.
// Compare one selected deployment to earlier completion seconds on this page.
// Workload equivalence is assumed. Build-to-ready intervals cannot measure cache use.
export const host = {
  teamId: "team_shop", projectId: "prj_web", sinceMs: 1700000000000, untilMs: 1700003600000, currentId: "dpl_now",
};
const args = { currentId: "dpl_now", thresholdPercent: 150 };
const query = {
  teamId: "team_shop", projectId: "prj_web", since: "1700000000000", until: "1700003600000",
  target: "production", state: "READY", limit: "31",
};
const build = (id: string, minute: number, ms: number) => {
  const createdAt = 1700000000000 + minute * 60000;
  return {
    id, uid: id, ownerId: "team_shop", team: { id: "team_shop" }, projectId: "prj_web",
    target: "production", readyState: "READY", created: createdAt, createdAt,
    buildingAt: createdAt + 1000, ready: createdAt + 1000 + ms,
  };
};
const current = build("dpl_now", 40, 19000);
const earlier = [build("dpl_c", 30, 12000), build("dpl_b", 20, 21000), build("dpl_a", 10, 9000)];
const page = (deployments: object[], next: number | null = null): Read[] => [{
  path: "/v7/deployments", query, result: { deployments, pagination: { count: deployments.length, next, prev: null } },
}];

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "build-to-ready-median", args, reads: page([
    build("dpl_later", 50, 1000), { ...current, name: "private-fixture" }, ...earlier,
  ]), expected: "build-to-ready page | current=19000ms earlier=3/4 median=12000ms >150%=yes | cache unknown" },
  { name: "exact-threshold-on-partial-page", args,
    reads: page([build("dpl_now", 40, 18000), ...earlier], 1700000600000),
    expected: "build-to-ready partial page | current=18000ms earlier=3/3 median=12000ms >150%=no | cache unknown" },
  { name: "insufficient-baseline", args, reads: page([current, ...earlier.slice(0, 2)]),
    expected: "build-to-ready page | current=19000ms earlier=2/2 median=unknown >150%=unknown | cache unknown" },
  { name: "missing-selected-build", args, reads: page(earlier),
    expected: "build-to-ready page | unknown/current_missing | cache unknown" },
  { name: "wrong-project", args, reads: page([{ ...current, projectId: "prj_other" }, ...earlier]),
    expected: "unknown/scope_mismatch | cache unknown" },
  { name: "timing-timeout", args, reads: [{ path: "/v7/deployments", query, result: new ReadFailure("timeout") }],
    expected: "unknown/timeout | cache unknown" },
];
