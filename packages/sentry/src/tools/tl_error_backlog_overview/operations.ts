// A single page of unresolved issues, across categories, ordered by last seen.
// The scoped reader exposes no Link header. Even a short page cannot prove a total.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { selection } from "../tl_release_regression_analysis/collect.js";

const id = z.string().regex(/^[1-9][0-9]{0,24}$/);
const limit = 40;
export const policy = z.strictObject({
  organization: selection.shape.organization, projectId: id,
  end: z.iso.datetime({ precision: 0 }).refine(t => Date.parse(t) >= 30 * 86_400_000),
});
export const request = z.strictObject({ lookbackDays: z.int().min(1).max(30) });
const priority = z.enum(["high", "medium", "low"]);
const providerPage = z.array(z.object({
  id, project: z.object({ id }), status: z.string().min(1).max(32),
  lastSeen: z.iso.datetime({ offset: true }).max(40).refine(t => Number.isFinite(Date.parse(t))),
  priority: priority.nullish(), assignedTo: z.object({ type: z.enum(["user", "team"]), id }).nullish(),
})).max(limit);
const row = z.strictObject({
  id, projectId: id, status: z.literal("unresolved"), lastSeenMs: z.int(),
  priority: priority.nullable(), assigned: z.boolean().nullable(),
});
const evidence = z.strictObject({
  scope: policy, request,
  result: z.union([
    z.strictObject({ state: z.literal("observed"), rows: z.array(row).max(limit) }),
    z.strictObject({ state: z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited",
      "malformed", "scope_mismatch", "window_mismatch", "duplicate"]) }),
  ]),
});
type Evidence = z.output<typeof evidence>;
function window(scope: Evidence["scope"], args: Evidence["request"]) {
  const end = Date.parse(scope.end);
  return { start: end - args.lookbackDays * 86_400_000, end };
}

function invalidPage(scope: Evidence["scope"], args: Evidence["request"], rows: z.output<typeof row>[]) {
  const { start, end } = window(scope, args);
  if (rows.some(r => r.projectId !== scope.projectId)) return "scope_mismatch";
  if (rows.some(r => r.lastSeenMs < start || r.lastSeenMs >= end)) return "window_mismatch";
  if (new Set(rows.map(r => r.id)).size !== rows.length) return "duplicate";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<Evidence> {
  const scope = policy.parse(host), input = request.parse(args);
  const binding = { scope, request: input };
  const page = await observe(reader, signal, providerPage, "/api/0/organizations/" + scope.organization + "/issues/", {
    project: scope.projectId, query: "is:unresolved", sort: "date", limit: String(limit),
    start: new Date(window(scope, input).start).toISOString(), end: scope.end, collapse: "stats",
  });
  if (page.state !== "observed") return { ...binding, result: page };
  const rows: z.output<typeof row>[] = [];
  for (const issue of page.value) {
    if (issue.status !== "unresolved") return { ...binding, result: { state: "scope_mismatch" } };
    rows.push({
      id: issue.id, projectId: issue.project.id, status: issue.status, lastSeenMs: Date.parse(issue.lastSeen),
      priority: issue.priority ?? null, assigned: issue.assignedTo === undefined ? null : issue.assignedTo !== null,
    });
  }
  const problem = invalidPage(scope, input, rows);
  return { ...binding, result: problem ? { state: problem } : { state: "observed", rows } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, request: input, result } = e.data;
  if (p.data.organization !== scope.organization || p.data.projectId !== scope.projectId ||
      p.data.end !== scope.end || q.data.lookbackDays !== input.lookbackDays) return null;
  if (result.state !== "observed") return { answer: "unavailable:" + result.state, reason: result.state };
  const { rows } = result;
  if (invalidPage(scope, input, rows)) return null;
  const high = rows.filter(r => r.priority === "high").length;
  const unassigned = rows.filter(r => r.assigned === false).length;
  const unknownPriority = rows.filter(r => r.priority === null).length;
  const unknownAssignment = rows.filter(r => r.assigned === null).length;
  const answer = rows.length === 0 ? "empty_page:total_unknown" :
    `at_least:${rows.length} high:${high} unassigned:${unassigned} priority_unknown:${unknownPriority} assignment_unknown:${unknownAssignment}`;
  return { answer, total: null, observed: rows.length, high, unassigned, unknownPriority, unknownAssignment };
}
