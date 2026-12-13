import { type Read, ReadFailure } from "../replay.js";

// https://vercel.com/docs/rest-api/deployments/list-deployments
// https://openapi.vercel.sh/ (GET /v7/deployments, numeric timestamps and Pagination)
// Simulate one team/project page, at most 40 production attempts in the open interval.
// Either cursor limits coverage. Only ERROR counts as failed. No causation or serving status.
export const host = { teamId: "team_store", projectId: "prj_store", untilMs: 1767225600000 };
const args = { lookbackHours: 1 };
const query = {
  teamId: "team_store", projectId: "prj_store", target: "production",
  since: "1767222000000", until: "1767225600000", limit: "40",
};
const script = (result: unknown): Read[] => [{ path: "/v7/deployments", query, result }];
const attempt = (id: string, readyState: string, created: number) => ({
  id, uid: id, readyState, created, createdAt: created, ownerId: "team_store",
  team: { id: "team_store" }, projectId: "prj_store", target: "production", meta: { message: "private-fixture" },
});
const ready = attempt("dpl_recent", "READY", 1767225500000);
const failed = attempt("dpl_previous", "ERROR", 1767225400000);
const page = (deployments: object[], next: number | null = null) =>
  script({ deployments, pagination: { count: deployments.length, prev: null, next } });

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "mixed-production-outcomes", args,
    reads: page([ready, failed, attempt("dpl_older", "ERROR", 1767225300000),
      attempt("dpl_first", "CANCELED", 1767225200000)]),
    expected: "COMPLETE/ERROR=2, READY=1, CANCELED=1" },
  { name: "older-page-unread", args, reads: page([ready, failed], 1767225399999),
    expected: "PARTIAL/ERROR=1, READY=1" },
  { name: "no-comparable-outcomes", args,
    reads: page([attempt("dpl_a", "BUILDING", 1767225500000), attempt("dpl_b", "BLOCKED", 1767225300000)]),
    expected: "COMPLETE/BLOCKED=1, BUILDING=1" },
  { name: "empty-window", args, reads: page([]), expected: "COMPLETE/EMPTY" },
  { name: "other-project", args, reads: page([ready, { ...failed, projectId: "prj_other" }]),
    expected: "UNKNOWN/scope_mismatch" },
  { name: "timeout", args, reads: script(new ReadFailure("timeout")), expected: "UNKNOWN/timeout" },
];
