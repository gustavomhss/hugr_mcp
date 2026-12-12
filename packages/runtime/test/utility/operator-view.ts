// A client can display this small view without interpreting model text. Results
// come only from the scoped in-memory pilots, never an arbitrary remote server.
import { isDeepStrictEqual } from "node:util";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { reviewHealth, type healthPolicy } from "@hugr/sentry/release-rest-pilot";
import { reviewRuns, type runPolicy } from "@hugr/vercel/checks-rest-pilot";
import { decideChecks, reviewBundle, selection } from "@hugr/vercel/checks-read-pilot";

type Grouping = { name: "inspect_grouping"; args: { serviceName: string } };
type Deployment = {
  name: "inspect_checks" | "read_deployment_bundle";
  args: { deploymentId: string; alias: string };
  policy: { projectId: string; branch: string; required: string[] };
};
type Runs = {
  name: "inspect_deployment_runs" | "read_deployment_runs";
  args: { deploymentId: string };
  policy: z.output<typeof runPolicy>;
};
type Health = {
  name: "compare_release_health" | "read_release_health";
  args: { version: string; baseline: string };
  policy: z.output<typeof healthPolicy>;
};
type Request = Grouping | Deployment | Runs | Health;
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
// Unresolved lookups have no grouping window. A typed explanation is still
// useful, provided the collector did not also claim a conclusive answer.
const observedFailure = z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed"]);
const incomplete = z.union([observedFailure, z.enum(["pagination_mismatch", "duplicate", "coverage_unknown", "page_limit"])]);
const settingIds = z.array(id).max(400).refine(ids => new Set(ids).size === ids.length);
const unresolved = z.discriminatedUnion("state", [
  z.strictObject({ state: z.enum(["service_ambiguous", "no_exact_service", "service_mismatch", "outside_scope"]) }),
  z.strictObject({ state: z.literal("strategy_only"), serviceId: id, settingId: id,
    strategy: z.enum(["intelligent", "content_based", "content_based_intelligent"]) }),
  z.strictObject({ state: z.literal("service_unavailable"), reason: observedFailure }),
  z.strictObject({ state: z.literal("service_incomplete"), reason: incomplete }),
  z.strictObject({ state: z.literal("reference_mismatch"), serviceId: id }),
  z.strictObject({ state: z.literal("detail_mismatch"), serviceId: id, settingId: id }),
  z.strictObject({ state: z.literal("list_incomplete"), serviceId: id, settingIds, reason: incomplete }),
  z.strictObject({ state: z.literal("multiple_settings"), serviceId: id, settingIds: settingIds.refine(ids => ids.length >= 2) }),
]);
const grouping = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("configured"), serviceId: id, settingId: id, strategy: z.literal("time"),
    windowSeconds: z.number().int().positive().safe() }),
  z.strictObject({ state: z.literal("until_resolved"), serviceId: id, settingId: id, strategy: z.literal("time") }),
  z.strictObject({ state: z.literal("absent"), serviceId: id }),
  z.strictObject({ state: z.literal("list_unavailable"), serviceId: id, reason: observedFailure }),
  z.strictObject({ state: z.literal("detail_unavailable"), serviceId: id, settingId: id, reason: observedFailure }),
]);
const names = z.array(z.string().min(1).max(256)).max(132);
const checks = z.strictObject({
  deploymentId: z.string(), complete: z.boolean(), ambiguous: z.boolean(),
  passed: names, blocked: names, missing: names, routing: z.enum(["selected", "other", "timeout",
    "unavailable", "access_denied", "rate_limited", "not_found", "malformed", "identity_mismatch"]),
  verdict: z.enum(["PASS", "BLOCK", "UNKNOWN"]),
});

function project(request: Request, report: NonNullable<CallToolResult["structuredContent"]>) {
  if (request.name === "compare_release_health" || request.name === "read_release_health") {
    const view = reviewHealth(request.policy, request.args, report.evidence);
    if (!view || report.answer !== (request.name === "compare_release_health" ? view.answer : null)) return null;
    return view;
  }
  if (request.name === "inspect_deployment_runs" || request.name === "read_deployment_runs") {
    const view = reviewRuns(request.policy, request.args, report.evidence);
    if (!view || report.answer !== (request.name === "inspect_deployment_runs" ? view.answer : null)) return null;
    return view;
  }
  if (request.name === "read_deployment_bundle") {
    if (report.answer !== null) return null;
    return reviewBundle({ ...request.policy, ...request.args }, report.evidence);
  }
  if (request.name === "inspect_grouping") {
    if (report.answer === null) {
      const issue = unresolved.safeParse(report.evidence);
      if (!issue.success) return null;
      const { state } = issue.data;
      return { answer: state, stages: { grouping: state },
        ...("strategy" in issue.data ? { strategy: issue.data.strategy } : {}),
        ...("reason" in issue.data ? { reason: issue.data.reason } : {}) };
    }
    const parsed = grouping.safeParse(report.evidence);
    if (!parsed.success) return null;
    const e = parsed.data;
    const answer = e.state === "configured" ? "time:" + e.windowSeconds : e.state;
    return answer === report.answer ? { answer, stages: { grouping: e.state },
      ...("reason" in e ? { reason: e.reason } : {}) } : null;
  }
  const parsed = checks.safeParse(report.evidence);
  const scope = selection.safeParse({ ...request.policy, ...request.args });
  if (!parsed.success || !scope.success || parsed.data.deploymentId !== scope.data.deploymentId) return null;
  const e = parsed.data;
  const all = [...e.passed, ...e.missing, ...e.blocked];
  if (new Set(all).size !== all.length || scope.data.required.some(name => !all.includes(name))) return null;
  const unavailable = e.routing !== "selected" && e.routing !== "other";
  const verdict = decideChecks(e, unavailable);
  const answer = verdict + "/" + (unavailable ? "unavailable" : e.routing);
  if (verdict !== e.verdict || report.answer !== (unavailable ? null : answer)) return null;
  return { answer, stages: { alias: e.routing }, assessment: {
    complete: e.complete, ambiguous: e.ambiguous, passed: e.passed, missing: e.missing, blocked: e.blocked,
  } };
}

// Bind each view to one intended invocation. Never combine reads across calls.
// An argument error may be corrected before a successful call. A later failed
// refresh or two different observations must not leave an old conclusion visible.
export function operatorView(expected: Request) {
  const request = structuredClone(expected);
  let accepted: ReturnType<typeof project> = null;
  let previous: unknown;
  let withheld = false;
  function capture(result: CallToolResult, name: string, args: unknown) {
    if (name !== request.name || withheld) return;
    if (result.isError && !accepted) return;
    const report = result.structuredContent;
    if (result.isError || !report || !isDeepStrictEqual(args, request.args) ||
        (accepted && !isDeepStrictEqual(previous, report))) {
      withheld = true;
      return;
    }
    accepted = project(request, report);
    if (!accepted) withheld = true;
    else previous = structuredClone(report);
  }
  return {
    capture,
    current: () => withheld || !accepted ? { answer: null, status: "withheld" as const }
      : { ...structuredClone(accepted), status: "supported" as const },
  };
}
