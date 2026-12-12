// A single page of attempts created in an open interval. READY does not imply traffic.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const limit = 40;
const hour = 3_600_000;
const timestamp = z.int().positive().max(8_640_000_000_000_000);
const teamId = z.string().regex(/^team_[A-Za-z0-9_-]{1,100}$/);
const projectId = z.string().regex(/^prj_[A-Za-z0-9_-]{1,100}$/);
export const policy = z.strictObject({ teamId, projectId, untilMs: timestamp.min(24 * hour + 1) });
export const request = z.strictObject({ lookbackHours: z.int().min(1).max(24) });

const states = ["ERROR", "READY", "CANCELED", "BLOCKED", "BUILDING", "INITIALIZING", "QUEUED", "DELETED"] as const;
const row = z.strictObject({
  id: z.string().regex(/^dpl_[A-Za-z0-9_-]{1,100}$/),
  ownerId: teamId, projectId, target: z.literal("production"), createdAt: timestamp, readyState: z.enum(states),
});
// Check the redundant identities and state before dropping provider-only fields.
const wireRow = z.object({
  ...row.shape, uid: row.shape.id, team: z.object({ id: teamId }),
  created: timestamp, state: row.shape.readyState.optional(),
}).refine(r => r.uid === r.id && r.team.id === r.ownerId && r.created === r.createdAt &&
  (r.state === undefined || r.state === r.readyState)).transform(r => row.strip().parse(r));

const pagination = z.strictObject({
  count: z.int().min(0).max(limit), next: timestamp.nullable(), prev: timestamp.nullable(),
});
const wirePage = z.object({ deployments: z.array(wireRow).max(limit), pagination: pagination.strip() });
const page = z.strictObject({ deployments: z.array(row).max(limit), pagination });
const scope = z.strictObject({ ...policy.shape, ...request.shape });
const evidence = z.strictObject({
  scope,
  history: z.union([
    z.strictObject({ state: z.literal("observed"), value: page }),
    z.strictObject({ state: z.enum(["timeout", "not_found", "access_denied", "rate_limited",
      "unavailable", "malformed", "scope_mismatch"]) }),
  ]),
});

function validate(s: z.output<typeof scope>, p: z.output<typeof page>) {
  const { deployments, pagination: { count, next, prev } } = p;
  const inside = (ms: number) => ms > s.untilMs - s.lookbackHours * hour && ms < s.untilMs;
  if (deployments.some(r => r.ownerId !== s.teamId || r.projectId !== s.projectId || !inside(r.createdAt))) {
    return "scope_mismatch";
  }
  if (count !== deployments.length || new Set(deployments.map(d => d.id)).size !== count ||
      (next !== null && !inside(next)) || (prev !== null && !inside(prev))) return "malformed";
  return null;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const s = { ...policy.parse(host), ...request.parse(args) };
  const history = await observe(reader, signal, wirePage, "/v7/deployments", {
    teamId: s.teamId, projectId: s.projectId, target: "production", limit: String(limit),
    since: String(s.untilMs - s.lookbackHours * hour), until: String(s.untilMs),
  });
  const issue = history.state === "observed" && validate(s, history.value);
  return evidence.parse({ scope: s, history: issue ? { state: issue } : history });
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const h = policy.safeParse(host), a = request.safeParse(args), e = evidence.safeParse(raw);
  if (!h.success || !a.success || !e.success) return null;
  const { scope: s, history } = e.data;
  if (s.teamId !== h.data.teamId || s.projectId !== h.data.projectId ||
      s.untilMs !== h.data.untilMs || s.lookbackHours !== a.data.lookbackHours) return null;
  if (history.state !== "observed") return { answer: "UNKNOWN/" + history.state, reason: history.state };
  if (validate(s, history.value)) return null;

  const { deployments, pagination: { count, next, prev } } = history.value;
  const coverage = next === null && prev === null ? "COMPLETE" : "PARTIAL";
  const counts = { ERROR: 0, READY: 0, CANCELED: 0, BLOCKED: 0, BUILDING: 0, INITIALIZING: 0, QUEUED: 0, DELETED: 0 };
  for (const d of deployments) counts[d.readyState]++;
  const statuses = states.filter(k => counts[k]).map(k => k + "=" + counts[k]).join(", ");
  return {
    answer: coverage + "/" + (statuses || "EMPTY"), coverage, count, counts,
    failedIds: deployments.filter(d => d.readyState === "ERROR").map(d => d.id).sort(),
    comparable: counts.ERROR + counts.READY,
  };
}
